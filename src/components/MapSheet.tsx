import { SheetDialog } from "./SheetDialog";
import { useId, type ReactNode } from "react";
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
  return (
    <SheetDialog className="map-sheet" labelledBy={heading} onDismiss={onDismiss}>
      <div className="coverage-sheet">
        <button type="button" className="coverage-sheet__close" data-swipe-back data-testid="map-sheet-close" aria-label={t("Close")} onClick={onDismiss}>
          <XIcon size={19} />
        </button>
        <h2 id={heading}>{title}</h2>
        {children}
      </div>
    </SheetDialog>
  );
}
