import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { useEffect } from "react";

const DIALOG_SELECTOR = 'dialog, [role="dialog"]';
const EDGE_WIDTH = 24;
const SWIPE_DISTANCE = 72;
const DIRECTION_THRESHOLD = 12;

type BackSwipe = {
  identifier: number;
  x: number;
  y: number;
  button: HTMLButtonElement;
};

/** Inner steps and inline confirmations take precedence over dismissing the screen. */
export function dialogBackButton(dialog: Element): HTMLButtonElement | undefined {
  return Array.from(dialog.querySelectorAll<HTMLButtonElement>("button[data-swipe-back]"))
    .filter(button => button.closest(DIALOG_SELECTOR) === dialog).at(-1);
}

function backFromMap(): boolean {
  const button = document.querySelector<HTMLButtonElement>("[data-map-back]");
  if (button) {
    button.click();
    return true;
  }
  const drawer = document.querySelector<HTMLElement>('[data-detent][data-expanded="true"]');
  if (!drawer) return false;
  drawer.dispatchEvent(new Event("cancel"));
  return true;
}

function handleAndroidBack(canGoBack: boolean): void {
  const picker = Array.from(document.querySelectorAll<HTMLElement>("[popover]")).find(element => element.getClientRects().length > 0);
  if (picker) {
    picker.hidePopover();
    return;
  }
  const dialog = document.activeElement?.closest("dialog[open]") ?? Array.from(document.querySelectorAll("dialog[open]")).at(-1);
  if (dialog) {
    dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
    return;
  }
  if (backFromMap()) return;
  if (canGoBack) window.history.back();
  else void App.minimizeApp();
}

/** Route left-edge touch swipes through the current dialog's existing back action. */
export function useEdgeSwipeBack(): void {
  useEffect(() => {
    let swipe: BackSwipe | null = null;

    const cancel = (): void => { swipe = null; };
    const start = (event: TouchEvent): void => {
      cancel();
      if (event.touches.length !== 1 || !(event.target instanceof Element)) return;
      const touch = event.touches[0];
      if (touch.clientX < 0 || touch.clientX > EDGE_WIDTH) return;
      const dialog = event.target.closest(DIALOG_SELECTOR) ??
        event.target.closest(".sheet-backdrop")?.querySelector(DIALOG_SELECTOR);
      if (!dialog || dialog.closest("[inert]")) return;
      const button = dialogBackButton(dialog);
      if (!button || button.disabled) return;
      swipe = { identifier: touch.identifier, x: touch.clientX, y: touch.clientY, button };
    };
    const move = (event: TouchEvent): void => {
      if (!swipe) return;
      if (event.touches.length !== 1) { cancel(); return; }
      const touch = event.touches[0];
      const dx = touch.clientX - swipe.x;
      const dy = Math.abs(touch.clientY - swipe.y);
      if (touch.identifier !== swipe.identifier || dx < -DIRECTION_THRESHOLD ||
        (dy > DIRECTION_THRESHOLD && dy >= dx)) {
        cancel();
        return;
      }
      if (dx > DIRECTION_THRESHOLD && dx > dy * 1.5 && event.cancelable) event.preventDefault();
    };
    const end = (event: TouchEvent): void => {
      const completed = swipe;
      cancel();
      if (!completed || event.touches.length !== 0) return;
      const touch = Array.from(event.changedTouches).find(item => item.identifier === completed.identifier);
      if (!touch) return;
      const dx = touch.clientX - completed.x;
      const dy = Math.abs(touch.clientY - completed.y);
      if (dx < SWIPE_DISTANCE || dx <= dy * 1.5 || !completed.button.isConnected ||
        completed.button.disabled || completed.button.closest("[inert]")) return;
      if (event.cancelable) event.preventDefault();
      completed.button.click();
    };

    const keyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Escape" || event.defaultPrevented || document.querySelector("dialog[open]")) return;
      if (backFromMap()) event.preventDefault();
    };
    const listener = Capacitor.getPlatform() === "android"
      ? App.addListener("backButton", ({ canGoBack }) => handleAndroidBack(canGoBack)) : null;
    document.addEventListener("keydown", keyDown);
    document.addEventListener("touchstart", start, { capture: true, passive: true });
    document.addEventListener("touchmove", move, { capture: true, passive: false });
    document.addEventListener("touchend", end, { capture: true, passive: false });
    document.addEventListener("touchcancel", cancel, { capture: true, passive: true });
    return () => {
      void listener?.then(handle => handle.remove());
      document.removeEventListener("keydown", keyDown);
      document.removeEventListener("touchstart", start, true);
      document.removeEventListener("touchmove", move, true);
      document.removeEventListener("touchend", end, true);
      document.removeEventListener("touchcancel", cancel, true);
    };
  }, []);
}
