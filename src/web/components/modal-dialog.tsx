import { Button } from "@kaneo/plugin-sdk/ui";
import { useEffect, useId, useRef, type ReactNode } from "react";

export type ModalDialogProps = {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  closeLabel?: string;
  size?: "md" | "2xl";
  dismissible?: boolean;
  dataTestId?: string;
  className?: string;
  children: ReactNode;
};

function isOutsideDialogRect(event: PointerEvent, dialog: HTMLDialogElement): boolean {
  const rect = dialog.getBoundingClientRect();
  return (
    event.clientX < rect.left ||
    event.clientX > rect.right ||
    event.clientY < rect.top ||
    event.clientY > rect.bottom
  );
}

/**
 * Accessible native modal dialog wrapper.
 * Opens via `showModal()` so the browser provides top-layer rendering, focus
 * trapping, background `inert`, Escape handling, and focus restoration on close.
 * Falls back gracefully in environments without `showModal()` (such as jsdom)
 * and without `closedBy` (such as Safari).
 */
export function ModalDialog({
  open,
  onClose,
  title,
  subtitle,
  closeLabel = "Close",
  size = "md",
  dismissible = true,
  dataTestId,
  className = "",
  children,
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const openRef = useRef(open);
  const onCloseRef = useRef(onClose);
  const openerRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);
  const titleId = useId();
  const subtitleId = useId();

  openRef.current = open;
  onCloseRef.current = onClose;

  const restoreOpenerFocus = () => {
    const opener = openerRef.current;
    openerRef.current = null;
    if (!opener) return;
    const focusFn = () => {
      if (opener.isConnected && document.activeElement !== opener) {
        opener.focus();
      }
    };
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(focusFn);
    } else {
      focusFn();
    }
  };

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!wasOpenRef.current && typeof document !== "undefined") {
        openerRef.current =
          document.activeElement instanceof HTMLElement ? document.activeElement : null;
      }
      wasOpenRef.current = true;
      if (typeof dialog.showModal === "function") {
        if (!dialog.open) dialog.showModal();
      } else {
        dialog.setAttribute("open", "");
      }
      const preferred = dialog.querySelector<HTMLElement>("[data-autofocus]");
      if (preferred && !preferred.hasAttribute("disabled")) {
        preferred.focus();
      }
    } else {
      if (dialog.open || dialog.hasAttribute("open")) {
        if (typeof dialog.close === "function") {
          dialog.close();
        } else {
          dialog.removeAttribute("open");
        }
      }
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        restoreOpenerFocus();
      }
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    return () => {
      if (dialog && (dialog.open || dialog.hasAttribute("open"))) {
        if (typeof dialog.close === "function") {
          dialog.close();
        } else {
          dialog.removeAttribute("open");
        }
      }
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        restoreOpenerFocus();
      }
    };
  }, []);

  // Fallback light-dismiss for browsers without native `closedby` (e.g. Safari).
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dismissible || !dialog) return;
    if (typeof HTMLDialogElement !== "undefined" && "closedBy" in HTMLDialogElement.prototype) {
      return;
    }

    let pressedOutside = false;
    const onPointerDown = (event: PointerEvent) => {
      pressedOutside = event.target === dialog && isOutsideDialogRect(event, dialog);
    };
    const onPointerUp = (event: PointerEvent) => {
      if (pressedOutside && event.target === dialog && isOutsideDialogRect(event, dialog)) {
        onCloseRef.current();
      }
      pressedOutside = false;
    };

    dialog.addEventListener("pointerdown", onPointerDown);
    dialog.addEventListener("pointerup", onPointerUp);
    return () => {
      dialog.removeEventListener("pointerdown", onPointerDown);
      dialog.removeEventListener("pointerup", onPointerUp);
    };
  }, [open, dismissible]);

  const widthClass = size === "2xl" ? "agile:max-w-2xl" : "agile:max-w-md";
  const closedByProps = {
    closedby: dismissible ? "any" : "closerequest",
  } as Record<string, unknown>;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={subtitle ? subtitleId : undefined}
      data-testid={dataTestId}
      {...closedByProps}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (dismissible) onCloseRef.current();
      }}
      onClose={() => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        dialog.returnValue = "";
        // Ignore stale queued close events from React StrictMode cleanup/remount
        // or from programmatic close/unmount when React already closed the modal.
        if (!openRef.current || dialog.open || !dialog.isConnected) return;
        onCloseRef.current();
      }}
      className={`agile-dialog agile:w-[calc(100%-2rem)] ${widthClass} agile:overflow-y-auto agile:rounded-lg agile:border agile:border-border agile:bg-card agile:p-5 agile:text-card-foreground agile:shadow-lg ${className}`}
    >
      {open ? (
        <div className="agile:space-y-3">
          <div className="agile:flex agile:items-start agile:justify-between agile:gap-2">
            <div className="agile:min-w-0 agile:space-y-0.5">
              <h1
                id={titleId}
                className="agile:text-sm agile:font-semibold agile:text-balance"
              >
                {title}
              </h1>
              {subtitle ? (
                <p id={subtitleId} className="agile:text-xs agile:text-muted-foreground">
                  {subtitle}
                </p>
              ) : null}
            </div>
            <Button type="button" size="xs" variant="ghost" onClick={onClose}>
              {closeLabel}
            </Button>
          </div>
          {children}
        </div>
      ) : null}
    </dialog>
  );
}
