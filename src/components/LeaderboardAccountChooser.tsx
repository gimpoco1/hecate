import { useLayoutEffect, useRef, useState } from "react";
import { t } from "../i18n";
import type { LeaderboardBrowserAccount, LeaderboardBrowserChoice } from "../leaderboardBrowserAuth";
import { ChevronIcon, HecateMark, XIcon } from "./Icons";

type Props = {
  account: LeaderboardBrowserAccount;
  onChoose: (choice: LeaderboardBrowserChoice) => void;
};

export function LeaderboardAccountChooser({ account, onChoose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [pending, setPending] = useState(false);
  const initials = (account.name || account.email).split(/\s+/).slice(0, 2)
    .map(part => Array.from(part)[0]).join("").toLocaleUpperCase();

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => { dialog?.close(); };
  }, []);

  function choose(choice: LeaderboardBrowserChoice): void {
    setPending(true);
    onChoose(choice);
  }

  return (
    <dialog
      ref={dialogRef}
      className="leaderboard-auth-card leaderboard-auth-card--chooser"
      aria-labelledby="leaderboard-handoff-title"
      aria-busy={pending}
      onCancel={event => {
        event.preventDefault();
        if (!pending) choose("dismiss");
      }}
    >
      <button type="button" className="leaderboard-auth-card__close" aria-label={t("Close")} data-testid="close-leaderboard-account" disabled={pending} onClick={() => choose("dismiss")}>
        <XIcon size={20} />
      </button>
      <header className="leaderboard-auth-card__header">
        <span className="leaderboard-auth-card__mark" aria-hidden="true"><HecateMark size={30} /></span>
        <h1 id="leaderboard-handoff-title">{t("Continue to the leaderboard")}</h1>
      </header>
      <button
        type="button"
        className="leaderboard-auth-card__account"
        data-testid="confirm-leaderboard-account"
        disabled={pending}
        onClick={() => choose("app-account")}
      >
        <span className="leaderboard-auth-card__avatar" aria-hidden="true">
          {initials}
          {account.avatarUrl && (
            <img src={account.avatarUrl} alt="" referrerPolicy="no-referrer" onError={event => {
              event.currentTarget.hidden = true;
            }} />
          )}
        </span>
        <span className="leaderboard-auth-card__identity">
          <span className="leaderboard-auth-card__account-label">{t("Account from the app")}</span>
          {account.name && <strong dir="auto">{account.name}</strong>}
          <span dir="auto">{account.email}</span>
        </span>
        <span aria-hidden="true"><ChevronIcon size={20} /></span>
      </button>
      <div className="leaderboard-auth-card__actions">
        <button type="button" className="leaderboard-auth-card__another" data-testid="another-leaderboard-account" disabled={pending} onClick={() => choose("another-account")}>
          {t("Sign in to another account")}
        </button>
        <button type="button" className="leaderboard-link-button" data-testid="decline-leaderboard-account" disabled={pending} onClick={() => choose("guest")}>
          {t("Continue as a guest")}
        </button>
      </div>
    </dialog>
  );
}
