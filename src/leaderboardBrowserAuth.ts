import { FunctionsHttpError } from "@supabase/supabase-js";
import { t } from "./i18n";
import { isLeaderboardPath, LEADERBOARD_HANDOFF_PATH } from "./routes";
import { supabase } from "./storage";

const codePattern = /^[0-9a-f]{64}$/;
const LEADERBOARD_HANDOFF_FRAGMENT = "#browser-sign-in?";

export type LeaderboardBrowserAccount = {
  email: string;
  name: string | null;
  avatarUrl: string | null;
};

export type LeaderboardBrowserChoice = "app-account" | "another-account" | "guest" | "dismiss";
export type ChooseLeaderboardBrowserAccount = (account: LeaderboardBrowserAccount) => Promise<LeaderboardBrowserChoice>;

export function isLeaderboardBrowserHandoff(location: Location): boolean {
  return location.pathname === LEADERBOARD_HANDOFF_PATH ||
    (isLeaderboardPath(location.pathname) && location.hash.startsWith(LEADERBOARD_HANDOFF_FRAGMENT));
}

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
  return `${destination.origin}${LEADERBOARD_HANDOFF_PATH}${destination.search}${LEADERBOARD_HANDOFF_FRAGMENT}${fragment}`;
}

export async function completeLeaderboardBrowserSignIn(chooseAccount: ChooseLeaderboardBrowserAccount): Promise<void> {
  const { hash, search } = window.location;
  const fragment = new URLSearchParams(hash.startsWith(LEADERBOARD_HANDOFF_FRAGMENT)
    ? hash.slice(LEADERBOARD_HANDOFF_FRAGMENT.length) : "");
  const code = fragment.get("code");
  const city = fragment.get("city");
  const restoredHash = city && /^(?:[\w.!~*'()-]|%[0-9a-f]{2})+$/i.test(city) ? `#${city}` : "";
  const join = new URLSearchParams(search).get("join") === "1" ? "?join=1" : "";
  window.history.replaceState(window.history.state, "", "/leaderboard" + join + restoredHash);

  if (!supabase || !code || !codePattern.test(code)) {
    throw new Error(t("This leaderboard sign-in link is invalid. Open the leaderboard again from Hecate."));
  }
  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  const { data: account, error: previewError } = await supabase.functions.invoke<{
    userId: string;
    email: string;
    name?: string | null;
    avatarUrl?: string | null;
  }>("leaderboard-browser-auth", {
    method: "PATCH",
    body: { code },
  });
  const signInFailed = t("Could not sign in to the leaderboard. Open it again from Hecate.");
  if (previewError || !account || typeof account.userId !== "string" ||
      typeof account.email !== "string" || !account.email || account.email.length > 254) {
    throw new Error(signInFailed, { cause: previewError });
  }
  if (session?.user.id === account.userId) return;
  const choice = await chooseAccount({
    email: account.email,
    name: typeof account.name === "string" ? account.name.trim().slice(0, 100) || null : null,
    avatarUrl: typeof account.avatarUrl === "string" && account.avatarUrl.startsWith("https://lh3.googleusercontent.com/")
      ? account.avatarUrl : null,
  });
  if (choice !== "app-account") {
    if (choice !== "dismiss") {
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) throw new Error(t("Could not sign out in this browser. Try again."), { cause: error });
    }
    const nextQuery = choice === "another-account" ? "?join=1" : "";
    window.history.replaceState(window.history.state, "", "/leaderboard" + nextQuery + restoredHash);
    return;
  }

  const { data, error } = await supabase.functions.invoke<{ tokenHash: string }>("leaderboard-browser-auth", {
    method: "PUT",
    body: { code, userId: account.userId, email: account.email },
  });
  if (error instanceof FunctionsHttpError && error.context.status === 409) {
    throw new Error(t("You have an active sign-in or password reset link. Use that link or sign in directly in the browser."));
  }
  if (error || !data) {
    throw new Error(signInFailed, { cause: error });
  }
  if (typeof data.tokenHash !== "string" || !data.tokenHash || data.tokenHash.length > 256) {
    throw new TypeError(signInFailed);
  }

  const { data: signedIn, error: signInError } = await supabase.auth.verifyOtp({
    type: "email", token_hash: data.tokenHash,
  });
  if (signInError || signedIn.session?.user.id !== account.userId) {
    throw new Error(signInFailed, { cause: signInError });
  }
}
