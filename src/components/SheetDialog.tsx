import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { dialogBackButton } from "../edgeSwipeBack";
import { ArrowLeftIcon, XIcon } from "./Icons";

type Props = {
  className: string;
  labelledBy: string;
  onDismiss: () => void;
  children: ReactNode;
  style?: CSSProperties;
  "data-testid"?: string;
  describedBy?: string;
};

/** Let the browser own focus containment, restoration and the modal stack. */
export function SheetDialog({ className, labelledBy, describedBy, onDismiss, children, style, "data-testid": testId }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return <dialog ref={ref} className={className} data-sheet-dialog style={style} data-testid={testId}
    role="dialog" aria-modal="true" aria-labelledby={labelledBy} aria-describedby={describedBy}
    onCancel={event => {
      event.stopPropagation();
      event.preventDefault();
      const back = dialogBackButton(event.currentTarget);
      if (back) back.click();
      else onDismiss();
    }}
    onClick={event => {
      event.stopPropagation();
      if (event.target === event.currentTarget) onDismiss();
    }}>
    {children}
  </dialog>;
}

type HeaderProps = {
  disabled?: boolean;
  id: string;
  title: string;
  eyebrow: string;
  backLabel: string;
  closeLabel: string;
  onBack: () => void;
  onClose: () => void;
  testId: string;
};

export function SheetHeader({ disabled, id, title, eyebrow, backLabel, closeLabel, onBack, onClose, testId }: HeaderProps) {
  return <>
    <button type="button" disabled={disabled} className="icon-button walking-stats-back" data-swipe-back data-testid={testId + "-back"}
      aria-label={backLabel} onClick={onBack}><ArrowLeftIcon /></button>
    <button type="button" disabled={disabled} className="icon-button sheet__close" data-testid={testId + "-close"}
      aria-label={closeLabel} onClick={onClose}><XIcon /></button>
    <div className="eyebrow">{eyebrow}</div>
    <h2 id={id}>{title}</h2>
  </>;
}
