import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { t, useAppTranslation } from "../i18n";
import { XIcon } from "./Icons";

type Props = {
  title: string;
  onDismiss: () => void;
  children: ReactNode;
};

export function MapSheet({ title, onDismiss, children }: Props) {
  useAppTranslation();
  const heading = useId();
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      className="map-sheet"
      ref={ref}
      aria-labelledby={heading}
      onCancel={onDismiss}
      onClick={event => {
        if (event.target === event.currentTarget) onDismiss();
      }}
    >
      <div className="coverage-sheet">
        <button type="button" className="coverage-sheet__close" data-testid="map-sheet-close" aria-label={t("Close")} onClick={onDismiss}>
          <XIcon size={19} />
        </button>
        <h2 id={heading}>{title}</h2>
        {children}
      </div>
    </dialog>
  );
}
