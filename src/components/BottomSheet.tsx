import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { adjacentDetent, isInSystemGestureZone, releaseDetent, type Detent, type SheetHeights } from "../journeyUi";
import { selectionHaptic } from "../haptics";
import { t, useAppTranslation } from "../i18n";

type Props = {
  detent: Detent;
  onChange: (position: Detent) => void;
  controls: RefObject<HTMLElement | null>;
  native: boolean;
  className: string;
  header: ReactNode;
  children: ReactNode;
};

type Drag = {
  y: number;
  lastY: number;
  time: number;
  velocity: number;
  height: number;
  moved: boolean;
  scroll: HTMLElement | null;
};

/** A persistent map sheet. Only settled positions enter React state. */
export function BottomSheet({ detent, onChange, controls, native, className, header, children }: Props) {
  useAppTranslation();
  const sheet = useRef<HTMLElement>(null);
  const suppressClick = useRef(false);
  const expanded = detent !== "collapsed";
  const change = (next: Detent): void => {
    if (next !== detent) {
      selectionHaptic();
      onChange(next);
    }
  };

  useLayoutEffect(() => {
    const card = sheet.current!;
    const actions = controls.current!;
    let heights: SheetHeights;
    let drag: Drag | null = null;
    let columnHeight: number;
    const position = (height: number): void => {
      card.style.setProperty("--sheet-offset", (heights.full - height) + "px");
      actions.style.setProperty("--sheet-lift", (heights.collapsed - height) + "px");
      const available = window.innerHeight - height;
      actions.toggleAttribute("data-sheet-row", available < columnHeight + 112);
      actions.toggleAttribute("data-obscured", available < 170);
    };
    const measure = (): void => {
      columnHeight = Array.from(actions.querySelectorAll("button")).reduce((sum, button) => sum + button.clientHeight + 8, 0) - 8;
      const collapsed = parseFloat(getComputedStyle(card).minHeight);
      const full = card.offsetHeight;
      const half = Math.max(collapsed, Math.min(full - 48, Math.max(collapsed + 72, window.innerHeight * 0.56)));
      heights = { collapsed, half, full };
      if (!drag) position(heights[detent]);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(card);
    observer.observe(actions);
    if (!expanded) card.querySelector("[data-sheet-scroll]")?.scrollTo(0, 0);

    const begin = (target: EventTarget | null, y: number, time: number): void => {
      suppressClick.current = false;
      if (!(target instanceof Element) || (native && isInSystemGestureZone(window.innerHeight, y))) return;
      if (target.closest("button:not([data-sheet-handle]), input, a, select, textarea")) return;
      const scroll = target.closest<HTMLElement>("[data-sheet-scroll]");
      if (scroll && scroll.scrollTop > 0) return;
      drag = { y, lastY: y, time, velocity: 0, height: window.innerHeight - card.getBoundingClientRect().top, moved: false, scroll };
    };
    const move = (event: Event, y: number, time: number): void => {
      if (!drag || (!drag.moved && Math.abs(y - drag.y) < 5)) return;
      if (!drag.moved && drag.scroll && (drag.scroll.scrollTop > 0 || y < drag.y)) {
        drag = null;
        return;
      }
      if (!event.cancelable) return;
      event.preventDefault();
      if (!drag.moved) {
        card.classList.add("journey-card--dragging");
        actions.setAttribute("data-dragging", "");
        drag.moved = true;
      }
      const elapsed = time - drag.time;
      if (elapsed > 0) drag.velocity = (drag.lastY - y) / elapsed;
      drag.lastY = y;
      drag.time = time;
      const height = drag.height + drag.y - y;
      position(height > heights.full ? heights.full + (height - heights.full) * 0.16 :
        height < heights.collapsed ? heights.collapsed + (height - heights.collapsed) * 0.16 : height);
    };
    const settle = (next: Detent): void => {
      if (drag?.moved) {
        suppressClick.current = true;
        card.classList.remove("journey-card--dragging");
        actions.removeAttribute("data-dragging");
        position(heights[next]);
        change(next);
      }
      drag = null;
    };
    const release = (time: number): void => {
      if (drag) settle(releaseDetent(heights, detent, drag.height + drag.y - drag.lastY, time - drag.time > 90 ? 0 : drag.velocity));
    };
    const cancel = (): void => settle(detent);
    const touchStart = (event: TouchEvent): void => {
      if (event.touches.length === 1) begin(event.target, event.touches[0].clientY, event.timeStamp);
      else cancel();
    };
    const touchMove = (event: TouchEvent): void => move(event, event.touches[0].clientY, event.timeStamp);
    const touchEnd = (event: TouchEvent): void => release(event.timeStamp);
    const pointerDown = (event: PointerEvent): void => {
      if (event.pointerType === "touch" || event.button !== 0) return;
      begin(event.target, event.clientY, event.timeStamp);
      if (drag && event.target instanceof Element) event.target.setPointerCapture(event.pointerId);
    };
    const pointerMove = (event: PointerEvent): void => {
      if (event.pointerType !== "touch") move(event, event.clientY, event.timeStamp);
    };
    const pointerUp = (event: PointerEvent): void => {
      if (event.pointerType !== "touch") release(event.timeStamp);
    };
    const click = (event: MouseEvent): void => {
      if (suppressClick.current && event.detail) {
        event.preventDefault();
        event.stopPropagation();
      }
      suppressClick.current = false;
    };
    const controller = new AbortController();
    const { signal } = controller;
    card.addEventListener("cancel", () => change(adjacentDetent(detent, -1)), { signal });
    card.addEventListener("touchstart", touchStart, { signal, passive: true });
    card.addEventListener("touchmove", touchMove, { signal, passive: false });
    card.addEventListener("touchend", touchEnd, { signal });
    card.addEventListener("touchcancel", cancel, { signal });
    card.addEventListener("pointerdown", pointerDown, { signal });
    card.addEventListener("pointermove", pointerMove, { signal });
    card.addEventListener("pointerup", pointerUp, { signal });
    card.addEventListener("pointercancel", event => { if (event.pointerType !== "touch") cancel(); }, { signal });
    card.addEventListener("click", click, { capture: true, signal });
    return () => {
      controller.abort();
      observer.disconnect();
      actions.removeAttribute("data-obscured");
      actions.removeAttribute("data-sheet-row");
      actions.removeAttribute("data-dragging");
      actions.style.removeProperty("--sheet-lift");
      card.classList.remove("journey-card--dragging");
    };
  }, [detent, native, controls, onChange, className]);

  return <section ref={sheet} className={className} data-testid="journey-drawer" data-detent={detent} data-expanded={expanded}>
    <div className="journey-card__header">
      <button type="button" className="journey-card__handle" data-sheet-handle data-testid="journey-expand"
        aria-label={detent === "full" ? t("Collapse journey stats") : expanded ? t("Expand fully") : t("Expand journey stats")}
        aria-expanded={expanded}
        onKeyDown={event => {
          if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
          event.preventDefault();
          change(adjacentDetent(detent, event.key === "ArrowUp" ? 1 : -1));
        }}
        onClick={() => change(detent === "full" ? "collapsed" : adjacentDetent(detent, 1))}>
        <span />
      </button>
      {header}
    </div>
    {children}
  </section>;
}
