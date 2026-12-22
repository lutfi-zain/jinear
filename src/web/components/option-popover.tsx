import { type ReactNode, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

export type OptionPopoverItem<T extends string = string> = {
  value: T;
  label: string;
  hint?: string;
  icon?: ReactNode;
  disabled?: boolean;
};

export type OptionPopoverProps<T extends string = string> = {
  id?: string;
  value: T;
  options: readonly OptionPopoverItem<T>[];
  onChange: (value: T) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  searchable?: boolean;
  disabled?: boolean;
  size?: "xs" | "sm" | "md";
  align?: "left" | "right";
  menuWidth?: number;
  ariaLabel?: string;
  ariaInvalid?: boolean;
  testId?: string;
  className?: string;
  trigger?: (state: { open: boolean; toggle: () => void; selected?: OptionPopoverItem<T> }) => ReactNode;
};

type PopupPos = {
  top: number;
  left: number;
  width: number;
  openUp: boolean;
};

function computePopupPos(
  triggerEl: HTMLElement | null,
  preferredWidth: number,
  align: "left" | "right",
  estimatedHeight = 260,
): PopupPos {
  if (!triggerEl || typeof window === "undefined") {
    return { top: 0, left: 0, width: preferredWidth, openUp: false };
  }
  const rect = triggerEl.getBoundingClientRect();
  const width = Math.min(Math.max(preferredWidth, rect.width), Math.max(180, window.innerWidth - 16));
  const spaceBelow = window.innerHeight - rect.bottom - 8;
  const spaceAbove = rect.top - 8;
  const openUp = spaceBelow < Math.min(estimatedHeight, 220) && spaceAbove > spaceBelow;
  const top = openUp ? Math.max(8, rect.top - 4) : Math.min(window.innerHeight - 8, rect.bottom + 4);
  const rawLeft = align === "right" ? rect.right - width : rect.left;
  const left = Math.max(8, Math.min(rawLeft, window.innerWidth - width - 8));
  return { top, left, width, openUp };
}

export function OptionPopover<T extends string = string>({
  id,
  value,
  options,
  onChange,
  placeholder = "Select...",
  searchPlaceholder = "Search...",
  emptyText = "No results",
  searchable,
  disabled = false,
  size = "sm",
  align = "left",
  menuWidth = 224,
  ariaLabel,
  ariaInvalid,
  testId,
  className = "",
  trigger,
}: OptionPopoverProps<T>) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlightIdx, setHighlightIdx] = useState(0);
  const [pos, setPos] = useState<PopupPos>({ top: 0, left: 0, width: menuWidth, openUp: false });

  const rootRef = useRef<HTMLDivElement>(null);
  const triggerWrapRef = useRef<HTMLDivElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();

  const showSearch = searchable ?? options.length >= 6;
  const selected = useMemo(() => options.find((o) => o.value === value), [options, value]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.hint && o.hint.toLowerCase().includes(q)),
    );
  }, [options, query]);

  const closeAndFocus = () => {
    setOpen(false);
    setQuery("");
    const focusable = triggerWrapRef.current?.querySelector<HTMLElement>("button, [tabindex]");
    focusable?.focus();
  };

  useLayoutEffect(() => {
    if (!open) return;
    setPos(computePopupPos(triggerWrapRef.current, menuWidth, align, showSearch ? 280 : 220));
  }, [open, menuWidth, align, showSearch]);

  useEffect(() => {
    if (!open) return;
    const selectedIdx = filtered.findIndex((o) => o.value === value);
    setHighlightIdx(selectedIdx >= 0 ? selectedIdx : 0);
    if (showSearch) {
      requestAnimationFrame(() => searchRef.current?.focus());
    }
  }, [open, showSearch]);

  useEffect(() => {
    setHighlightIdx(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (rootRef.current?.contains(target) || popupRef.current?.contains(target)) return;
      setOpen(false);
      setQuery("");
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeAndFocus();
        return;
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setHighlightIdx((i) => Math.min(Math.max(filtered.length - 1, 0), i + 1));
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setHighlightIdx((i) => Math.max(0, i - 1));
        return;
      }
      if (e.key === "Enter") {
        const picked = filtered[highlightIdx];
        if (picked && !picked.disabled) {
          e.preventDefault();
          onChange(picked.value);
          closeAndFocus();
        }
        return;
      }
      if (
        !query &&
        /^[1-9]$/.test(e.key) &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        document.activeElement !== searchRef.current
      ) {
        const picked = filtered[Number(e.key) - 1];
        if (picked && !picked.disabled) {
          e.preventDefault();
          e.stopPropagation();
          onChange(picked.value);
          closeAndFocus();
        }
      }
    };
    const onReposition = () => {
      setPos(computePopupPos(triggerWrapRef.current, menuWidth, align, showSearch ? 280 : 220));
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("scroll", onReposition, true);
    window.addEventListener("resize", onReposition);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("scroll", onReposition, true);
      window.removeEventListener("resize", onReposition);
    };
  }, [open, filtered, highlightIdx, query, onChange, menuWidth, align, showSearch]);

  const toggle = () => {
    if (disabled) return;
    setOpen((prev) => {
      if (prev) setQuery("");
      return !prev;
    });
  };

  const sizeClass =
    size === "xs"
      ? "agile:h-7 agile:px-2.5 agile:text-xs"
      : size === "md"
        ? "agile:h-9 agile:px-3 agile:text-sm"
        : "agile:h-8 agile:px-2.5 agile:text-xs";

  return (
    <div ref={rootRef} className={`agile:relative agile:inline-block ${className}`}>
      <div ref={triggerWrapRef} className="agile:w-full">
        {trigger ? (
          trigger({ open, toggle, selected })
        ) : (
          <button
            id={id}
            type="button"
            role="combobox"
            aria-label={ariaLabel}
            aria-expanded={open}
            aria-controls={listboxId}
            aria-haspopup="listbox"
            aria-invalid={ariaInvalid}
            disabled={disabled}
            data-testid={testId}
            onClick={toggle}
            className={`agile:flex agile:w-full agile:cursor-pointer agile:items-center agile:justify-between agile:gap-2 agile:rounded-md agile:border agile:border-input agile:bg-background agile:text-left agile:font-medium agile:text-foreground agile:transition-colors agile:hover:bg-accent/50 agile:focus-visible:outline-none agile:focus-visible:ring-1 agile:focus-visible:ring-ring agile:disabled:cursor-not-allowed agile:disabled:opacity-50 ${sizeClass}`}
          >
            <span className="agile:flex agile:min-w-0 agile:items-center agile:gap-1.5">
              {selected?.icon && <span className="agile:shrink-0">{selected.icon}</span>}
              <span className={`agile:truncate ${selected ? "" : "agile:text-muted-foreground"}`}>
                {selected ? selected.label : placeholder}
              </span>
            </span>
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              className={`agile:shrink-0 agile:text-muted-foreground agile:transition-transform ${open ? "agile:rotate-180" : ""}`}
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
        )}
      </div>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popupRef}
            style={{
              position: "fixed",
              left: `${pos.left}px`,
              width: `${pos.width}px`,
              ...(pos.openUp
                ? { bottom: `${Math.max(8, window.innerHeight - pos.top)}px` }
                : { top: `${pos.top}px` }),
            }}
            data-testid={testId ? `${testId}-menu` : undefined}
            className="agile:z-[120] agile:overflow-hidden agile:rounded-lg agile:border agile:border-border agile:bg-popover agile:text-popover-foreground agile:shadow-md"
          >
            {showSearch && (
              <div className="agile:flex agile:h-9 agile:items-center agile:border-b agile:border-border/80 agile:px-2.5">
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  className="agile:mr-2 agile:shrink-0 agile:text-muted-foreground"
                >
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
                <input
                  ref={searchRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={searchPlaceholder}
                  aria-label={searchPlaceholder}
                  className="agile:h-full agile:w-full agile:bg-transparent agile:text-xs agile:text-foreground agile:outline-none agile:placeholder:text-muted-foreground"
                />
              </div>
            )}

            <div
              id={listboxId}
              role="listbox"
              className="agile:max-h-64 agile:overflow-y-auto agile:p-1"
            >
              {filtered.length === 0 ? (
                <div className="agile:px-2.5 agile:py-4 agile:text-center agile:text-xs agile:text-muted-foreground">
                  {emptyText}
                </div>
              ) : (
                filtered.map((opt, idx) => {
                  const isSelected = opt.value === value;
                  const isHighlighted = idx === highlightIdx;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      disabled={opt.disabled}
                      onMouseEnter={() => setHighlightIdx(idx)}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (opt.disabled) return;
                        onChange(opt.value);
                        closeAndFocus();
                      }}
                      className={`agile:flex agile:min-h-[32px] agile:w-full agile:cursor-pointer agile:items-center agile:justify-between agile:gap-2 agile:rounded-md agile:px-2 agile:py-1 agile:text-left agile:text-xs agile:transition-colors agile:disabled:cursor-not-allowed agile:disabled:opacity-45 ${
                        isHighlighted
                          ? "agile:bg-accent agile:text-accent-foreground"
                          : "agile:hover:bg-accent/60"
                      }`}
                    >
                      <span className="agile:flex agile:min-w-0 agile:items-center agile:gap-2">
                        {opt.icon && <span className="agile:shrink-0">{opt.icon}</span>}
                        <span className="agile:truncate">{opt.label}</span>
                      </span>
                      <span className="agile:flex agile:shrink-0 agile:items-center agile:gap-1.5">
                        {opt.hint && (
                          <span className="agile:font-mono agile:text-[10px] agile:text-muted-foreground">
                            {opt.hint}
                          </span>
                        )}
                        {isSelected ? (
                          <svg
                            width="13"
                            height="13"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.25"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                            className="agile:shrink-0 agile:text-foreground"
                          >
                            <path d="M20 6 9 17l-5-5" />
                          </svg>
                        ) : !query && idx < 9 && showSearch ? (
                          <span className="agile:w-3 agile:text-right agile:font-mono agile:text-[10px] agile:text-muted-foreground/60">
                            {idx + 1}
                          </span>
                        ) : null}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          triggerWrapRef.current?.closest("dialog") ?? document.body,
        )}
    </div>
  );
}
