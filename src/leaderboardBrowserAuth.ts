import { t } from "./i18n";
import { supabase } from "./storage";

const codePattern = /^[0-9a-f]{64}$/;
export const LEADERBOARD_HANDOFF_FRAGMENT = "#browser-sign-in?";

export async function nativeLeaderboardBrowserUrl(destination: URL): Promise<string> {
  if (!supabase) return destination.href;
  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  if (!session) return destination.href;

  const { data, error } = await supabase.functions.invoke<{ code: string }>("leaderboard-browser-auth", {
    method: "POST",
    headers: { Authorization: `Bearer ${session.access_token}` },
  });
  if (error) throw error;
  if (!data || typeof data.code !== "string" || !codePattern.test(data.code)) {
    throw new TypeError(t("Hecate received an invalid browser sign-in link."));
  }

  const originalCity = destination.hash.slice(1);
  const fragment = new URLSearchParams({ code: data.code });
  if (originalCity) fragment.set("city", originalCity);
  return `${destination.origin}${destination.pathname}${destination.search}${LEADERBOARD_HANDOFF_FRAGMENT}${fragment}`;
}

export async function completeLeaderboardBrowserSignIn(): Promise<void> {
  const { hash, pathname, search } = window.location;
  const fragment = new URLSearchParams(hash.slice(LEADERBOARD_HANDOFF_FRAGMENT.length));
  const code = fragment.get("code");
  const city = fragment.get("city");
  const restoredHash = city && /^(?:[\w.!~*'()-]|%[0-9a-f]{2})+$/i.test(city) ? `#${city}` : "";
  window.history.replaceState(window.history.state, "", pathname + search + restoredHash);

  if (!supabase || !code || !codePattern.test(code)) {
    throw new Error(t("This leaderboard sign-in link is invalid. Open the leaderboard again from Hecate."));
  }
  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  const { data, error } = await supabase.functions.invoke<{ userId: string; tokenHash: string | null }>("leaderboard-browser-auth", {
    method: "PUT",
    body: { code, signedInUserId: session?.user.id ?? null },
  });
  const signInFailed = t("Could not sign in to the leaderboard. Open it again from Hecate.");
  if (error || !data || typeof data.userId !== "string") {
    throw new Error(signInFailed, { cause: error });
  }
  if (session?.user.id === data.userId) return;
  if (typeof data.tokenHash !== "string" || !data.tokenHash || data.tokenHash.length > 256) {
    throw new TypeError(signInFailed);
  }
  if (session && !window.confirm(t("Switch the browser to the Hecate account from the app?"))) return;

  const { data: signedIn, error: signInError } = await supabase.auth.verifyOtp({
    type: "email", token_hash: data.tokenHash,
  });
  if (signInError || signedIn.session?.user.id !== data.userId) {
    throw new Error(signInFailed, { cause: signInError });
  }
}
