import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { PayloadTooLargeError, readJson } from "../_shared/http.ts";

const browserOrigin = "https://hecate-explore.vercel.app";
const appOrigins = new Set(["capacitor://localhost", "https://localhost"]);
const codePattern = /^[0-9a-f]{64}$/;
const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function environment(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing server configuration: ${name}`);
  return value;
}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return hex(new Uint8Array(digest));
}

function transferableEmail(user: User): string | null {
  if (!user.email || !user.email_confirmed_at || user.is_anonymous ||
      user.factors?.some(factor => factor.status === "verified")) return null;
  return user.email;
}

async function issueHandoff(request: Request, auth: SupabaseClient, service: SupabaseClient, headers: Headers): Promise<Response> {
  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) {
    return Response.json({ error: "Sign in to Hecate before opening your ranking." }, { status: 401, headers });
  }
  const accessToken = authorization.slice(7);
  const { data: { user }, error: userError } = await auth.auth.getUser(accessToken);
  if (userError || !user) {
    return Response.json({ error: "Your Hecate session has expired. Sign in again." }, { status: 401, headers });
  }
  if (!transferableEmail(user)) {
    return Response.json({ error: "Sign in directly in the browser to use this account." }, { status: 403, headers });
  }
  const { data: claimData, error: claimError } = await auth.auth.getClaims(accessToken);
  const sessionId = claimData?.claims.session_id;
  if (claimError || claimData?.claims.sub !== user.id || typeof sessionId !== "string" || !uuidPattern.test(sessionId)) {
    return Response.json({ error: "Your Hecate session could not be verified. Sign in again." }, { status: 401, headers });
  }

  const code = hex(crypto.getRandomValues(new Uint8Array(32)));
  const { data: issued, error } = await service.rpc("issue_leaderboard_browser_handoff", {
    p_user_id: user.id, p_session_id: sessionId, p_code_hash: await sha256Hex(code),
  });
  if (error) {
    console.error("Could not issue leaderboard browser handoff", { code: error.code });
    return Response.json({ error: "The sign-in handoff is unavailable. Try again." }, { status: 502, headers });
  }
  if (issued !== true) {
    return Response.json({ error: "Could not start another browser sign-in. Wait a few seconds and try again." }, { status: 409, headers });
  }
  return Response.json({ code }, { headers });
}

function invalidHandoff(headers: Headers): Response {
  return Response.json({ error: "This browser sign-in code has expired or was used already." }, { status: 401, headers });
}

function unavailableHandoff(operation: string, code: string, headers: Headers): Response {
  console.error("Leaderboard browser handoff failed", { operation, code });
  return Response.json({ error: "The sign-in handoff is unavailable. Try again from Hecate." }, { status: 502, headers });
}

async function previewHandoff(hash: string, service: SupabaseClient, headers: Headers): Promise<Response> {
  const { data: userId, error } = await service.rpc("preview_leaderboard_browser_handoff", { p_code_hash: hash });
  if (error) return unavailableHandoff("preview", error.code, headers);
  if (typeof userId !== "string" || !uuidPattern.test(userId)) return invalidHandoff(headers);

  const { data: { user }, error: userError } = await service.auth.admin.getUserById(userId);
  const email = user && transferableEmail(user);
  if (userError || !email) {
    return Response.json({ error: "Sign in directly in the browser to use this account." }, { status: 403, headers });
  }
  const metadataName = user.user_metadata.full_name || user.user_metadata.name;
  const name = typeof metadataName === "string" ? metadataName.trim().slice(0, 100) || null : null;
  const photo = user.user_metadata.avatar_url || user.user_metadata.picture;
  const avatarUrl = typeof photo === "string" && photo.length <= 2048 &&
      photo.startsWith("https://lh3.googleusercontent.com/") ? photo : null;
  return Response.json({ userId, email, name, avatarUrl }, { headers });
}

async function redeemHandoff(
  hash: string,
  expectedUserId: string,
  expectedEmail: string,
  service: SupabaseClient,
  headers: Headers,
): Promise<Response> {
  const { data: userId, error } = await service.rpc("consume_leaderboard_browser_handoff", { p_code_hash: hash });
  if (error) return unavailableHandoff("consume", error.code, headers);
  if (userId !== expectedUserId) return invalidHandoff(headers);

  const { data: { user }, error: userError } = await service.auth.admin.getUserById(expectedUserId);
  const email = user && transferableEmail(user);
  if (userError || email !== expectedEmail) {
    return Response.json({ error: "The Hecate account changed. Open the leaderboard again from Hecate." }, { status: 403, headers });
  }

  const { data: signInState, error: stateError } = await service.rpc(
    "get_leaderboard_browser_sign_in_state", { p_user_id: expectedUserId },
  );
  if (stateError) return unavailableHandoff("check pending sign-in", stateError.code, headers);
  if (signInState === "blocked") {
    return Response.json({ error: "There is a pending authentication link for this account." }, { status: 409, headers });
  }
  if (signInState !== "ready") {
    return unavailableHandoff("check pending sign-in", "invalid_state", headers);
  }

  const { data: link, error: linkError } = await service.auth.admin.generateLink({ type: "magiclink", email });
  if (linkError || link.user.id !== expectedUserId) {
    return unavailableHandoff("generate sign-in link", linkError?.code ?? "unexpected_user", headers);
  }
  const tokenHash = link.properties.hashed_token;
  const { data: remembered, error: rememberError } = await service.rpc("remember_leaderboard_browser_sign_in", {
    p_user_id: expectedUserId, p_token_fingerprint: await sha256Hex(tokenHash),
  });
  if (rememberError || remembered !== true) {
    return unavailableHandoff("remember sign-in link", rememberError?.code ?? "link_changed", headers);
  }
  return Response.json({ tokenHash }, { headers });
}

async function handleBrowserHandoff(request: Request, service: SupabaseClient, headers: Headers): Promise<Response> {
  let body: unknown;
  try {
    body = await readJson(request, 1024);
  } catch (error) {
    if (!(error instanceof TypeError || error instanceof SyntaxError || error instanceof PayloadTooLargeError)) throw error;
    return Response.json({ error: "Invalid browser sign-in request." }, { status: error instanceof PayloadTooLargeError ? 413 : 400, headers });
  }
  if (body === null || typeof body !== "object" || !("code" in body) ||
      typeof body.code !== "string" || !codePattern.test(body.code)) {
    return Response.json({ error: "Invalid browser sign-in code." }, { status: 400, headers });
  }
  if (request.method === "PATCH") return await previewHandoff(await sha256Hex(body.code), service, headers);
  if (!("userId" in body) || typeof body.userId !== "string" || !uuidPattern.test(body.userId) ||
      !("email" in body) || typeof body.email !== "string" || !body.email || body.email.length > 254) {
    return Response.json({ error: "Confirm the Hecate account before signing in." }, { status: 400, headers });
  }
  return await redeemHandoff(await sha256Hex(body.code), body.userId, body.email, service, headers);
}

Deno.serve(async (request: Request): Promise<Response> => {
  const headers = new Headers({ Vary: "Origin", "Cache-Control": "no-store" });
  const origin = request.headers.get("origin");
  const method = request.method === "OPTIONS" ? request.headers.get("access-control-request-method") : request.method;
  if (method !== "POST" && method !== "PATCH" && method !== "PUT") {
    return Response.json({ error: "POST, PATCH or PUT required." }, { status: 405, headers });
  }
  if (!origin || (method === "POST" ? !appOrigins.has(origin) : origin !== browserOrigin)) {
    return Response.json({ error: "Origin is not allowed." }, { status: 403, headers });
  }
  headers.set("Access-Control-Allow-Origin", origin);
  headers.set("Access-Control-Allow-Methods", method);
  headers.set("Access-Control-Allow-Headers", "authorization, apikey, x-client-info, content-type");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });

  try {
    const url = environment("SUPABASE_URL");
    const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
    const auth = createClient(url, environment("SUPABASE_ANON_KEY"), options);
    const service = createClient(url, environment("SUPABASE_SERVICE_ROLE_KEY"), options);
    return method === "POST" ? await issueHandoff(request, auth, service, headers) :
      await handleBrowserHandoff(request, service, headers);
  } catch (error) {
    console.error("Leaderboard browser sign-in failed", { type: error instanceof Error ? error.name : "Unknown" });
    return Response.json({ error: "Browser sign-in is unavailable. Try again from Hecate." }, { status: 502, headers });
  }
});
