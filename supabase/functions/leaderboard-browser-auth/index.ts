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

async function codeHash(code: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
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
    p_user_id: user.id, p_session_id: sessionId, p_code_hash: await codeHash(code),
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

async function redeemHandoff(request: Request, service: SupabaseClient, headers: Headers): Promise<Response> {
  let body: unknown;
  try {
    body = await readJson(request, 300);
  } catch (error) {
    if (!(error instanceof TypeError || error instanceof SyntaxError || error instanceof PayloadTooLargeError)) throw error;
    return Response.json({ error: "Invalid browser sign-in request." }, { status: error instanceof PayloadTooLargeError ? 413 : 400, headers });
  }
  if (body === null || typeof body !== "object" || !("code" in body) ||
      typeof body.code !== "string" || !codePattern.test(body.code)) {
    return Response.json({ error: "Invalid browser sign-in code." }, { status: 400, headers });
  }
  const { data: userId, error: consumeError } = await service.rpc("consume_leaderboard_browser_handoff", {
    p_code_hash: await codeHash(body.code),
  });
  if (consumeError) {
    console.error("Could not consume leaderboard browser handoff", { code: consumeError.code });
    return Response.json({ error: "The sign-in handoff is unavailable. Try again from Hecate." }, { status: 502, headers });
  }
  if (typeof userId !== "string" || !uuidPattern.test(userId)) {
    return Response.json({ error: "This browser sign-in code has expired or was used already." }, { status: 401, headers });
  }

  // The browser's claim only suppresses issuance. It never grants access.
  if ("signedInUserId" in body && body.signedInUserId === userId) {
    return Response.json({ userId, tokenHash: null }, { headers });
  }

  const { data: { user }, error: userError } = await service.auth.admin.getUserById(userId);
  const email = user && transferableEmail(user);
  if (userError || !email) {
    return Response.json({ error: "Sign in directly in the browser to use this account." }, { status: 403, headers });
  }
  const { data: link, error: linkError } = await service.auth.admin.generateLink({ type: "magiclink", email });
  if (linkError || link.user.id !== userId) {
    console.error("Could not generate leaderboard browser sign-in", { code: linkError?.code });
    return Response.json({ error: "Could not start browser sign-in. Try again from Hecate." }, { status: 502, headers });
  }
  return Response.json({ userId, tokenHash: link.properties.hashed_token }, { headers });
}

Deno.serve(async (request: Request): Promise<Response> => {
  const headers = new Headers({ Vary: "Origin", "Cache-Control": "no-store" });
  const origin = request.headers.get("origin");
  const method = request.method === "OPTIONS" ? request.headers.get("access-control-request-method") : request.method;
  if (method !== "POST" && method !== "PUT") {
    return Response.json({ error: "POST or PUT required." }, { status: 405, headers });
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
      await redeemHandoff(request, service, headers);
  } catch (error) {
    console.error("Leaderboard browser sign-in failed", { type: error instanceof Error ? error.name : "Unknown" });
    return Response.json({ error: "Browser sign-in is unavailable. Try again from Hecate." }, { status: 502, headers });
  }
});
