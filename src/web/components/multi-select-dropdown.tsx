import { Button } from "@kaneo/plugin-sdk/ui";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

export type MultiSelectOption<T extends string = string> = {
  value: T;
  label: string;
  meta?: string;
};

export type MultiSelectDropdownProps<T extends string = string> = {
  label: string;
  options: readonly MultiSelectOption<T>[];
  selected: readonly T[];
  onChange: (next: T[]) => void;
  /** Keep selected items in click order and render 1/2/3 order badges. */
  showOrderBadge?: boolean;
  /** Preserve option declaration order when false (default true). */
  preserveOptionOrder?: boolean;
  showCount?: boolean;
  emptyHint?: string;
  resetLabel?: string;
  align?: "left" | "right";
  testId?: string;
  className?: string;
};

type PopupPos = {
  top: number;
  left: number;
  width: number;
  openUp: boolean;
};

function computeMenuPos(triggerEl: HTMLElement | null, align: "left" | "right", minWidth = 220): PopupPos {
  if (!triggerEl || typeof window === "undefined") {
    return { top: 0, left: 0, width: minWidth, openUp: false };
  }
  const rect = triggerEl.getBoundingClientRect();
  const width = Math.min(Math.max(minWidth, rect.width), Math.max(180, window.innerWidth - 16));
  const spaceBelow = window.innerHeight - rect.bottom - 8;
  const spaceAbove = rect.top - 8;
  const openUp = spaceBelow < 240 && spaceAbove > spaceBelow;
  const top = openUp ? Math.max(8, rect.top - 4) : Math.min(window.innerHeight - 8, rect.bottom + 4);
  const rawLeft = align === "right" ? rect.right - width : rect.left;
  const left = Math.max(8, Math.min(rawLeft, window.innerWidth - width - 8));
  return { top, left, width, openUp };
}

export function MultiSelectDropdown<T extends string = string>({
  label,
  options,
  selected,
  onChange,
  showOrderBadge = false,
  preserveOptionOrder = true,
  showCount = true,
  emptyHint,
  resetLabel = "Clear",
  align = "left",
  testId,
  className = "",
}: MultiSelectDropdownProps<T>) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [pos, setPos] = useState<PopupPos>({ top: 0, left: 0, width: 220, openUp: false });
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const menuId = useId();

  const showSearch = options.length > 5;
  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.meta && o.meta.toLowerCase().includes(q)),
    );
  }, [options, query]);

  useLayoutEffect(() => {
    if (!open) return;
    setPos(computeMenuPos(rootRef.current, align, 224));
  }, [open, align]);

  useEffect(() => {
    if (!open || !showSearch) return;
    requestAnimationFrame(() => searchRef.current?.focus());
  }, [open, showSearch]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (rootRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
      setQuery("");
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        setQuery("");
        rootRef.current
          ?.querySelector<HTMLButtonElement>('[data-ms-trigger="true"]')
          ?.focus();
      }
    };
    const onReposition = () => setPos(computeMenuPos(rootRef.current, align, 224));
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
  }, [open, align]);

  const toggle = (value: T) => {
    if (selected.includes(value)) {
      onChange(selected.filter((v) => v !== value));
      return;
    }
    if (showOrderBadge || !preserveOptionOrder) {
      onChange([...selected, value]);
      return;
    }
    const nextSet = new Set<T>([...selected, value]);
    onChange(options.map((o) => o.value).filter((v) => nextSet.has(v)));
  };

  const count = selected.length;
  const triggerText = showCount && count > 0 ? `${label} (${count})` : label;

  return (
    <div ref={rootRef} className={`agile:relative agile:inline-block ${className}`}>
      <Button
        type="button"
        size="xs"
        variant={count > 0 ? "secondary" : "outline"}
        aria-expanded={open}
        aria-controls={menuId}
        data-ms-trigger="true"
        data-testid={testId}
        onClick={() =>
          setOpen((v) => {
            if (v) setQuery("");
            return !v;
          })
        }
        className="agile:h-7 agile:gap-1 agile:whitespace-nowrap agile:px-2.5 agile:text-xs agile:font-medium agile:min-h-[44px] agile:sm:min-h-[28px]"
      >
        <span>{triggerText}</span>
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
          className={`agile:shrink-0 agile:opacity-70 agile:transition-transform ${open ? "agile:rotate-180" : ""}`}
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </Button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            id={menuId}
            role="group"
            aria-label={label}
            data-testid={testId ? `${testId}-menu` : undefined}
            style={{
              position: "fixed",
              left: `${pos.left}px`,
              width: `${pos.width}px`,
              ...(pos.openUp
                ? { bottom: `${Math.max(8, window.innerHeight - pos.top)}px` }
                : { top: `${pos.top}px` }),
            }}
            className="agile:z-[120] agile:overflow-hidden agile:rounded-lg agile:border agile:border-border agile:bg-popover agile:text-xs agile:text-popover-foreground agile:shadow-md"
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
                  placeholder={`Filter ${label.toLowerCase()}...`}
                  aria-label={`Filter ${label}`}
                  className="agile:h-full agile:w-full agile:bg-transparent agile:text-xs agile:text-foreground agile:outline-none agile:placeholder:text-muted-foreground"
                />
              </div>
            )}

            {filteredOptions.length === 0 ? (
              <div className="agile:px-2.5 agile:py-4 agile:text-center agile:text-muted-foreground">
                No matching options
              </div>
            ) : (
              <div className="agile:max-h-60 agile:space-y-0.5 agile:overflow-y-auto agile:p-1">
                {filteredOptions.map((opt) => {
                  const orderIdx = selected.indexOf(opt.value);
                  const checked = orderIdx >= 0;
                  return (
                    <label
                      key={opt.value}
                      className={`agile:flex agile:min-h-[32px] agile:cursor-pointer agile:items-center agile:justify-between agile:gap-2 agile:rounded-md agile:px-2 agile:py-1 agile:transition-colors ${
                        checked
                          ? "agile:bg-accent/70 agile:text-accent-foreground"
                          : "agile:hover:bg-accent/50"
                      }`}
                    >
                      <span className="agile:flex agile:min-w-0 agile:items-center agile:gap-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggle(opt.value)}
                          className="agile:sr-only"
                        />
                        <span
                          aria-hidden="true"
                          className={`agile:flex agile:h-4 agile:w-4 agile:shrink-0 agile:items-center agile:justify-center agile:rounded-sm agile:border agile:transition-colors ${
                            checked
                              ? "agile:border-foreground agile:bg-foreground agile:text-background"
                              : "agile:border-input agile:bg-background"
                          }`}
                        >
                          {checked && (
                            <svg
                              width="11"
                              height="11"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="3"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <path d="M20 6 9 17l-5-5" />
                            </svg>
                          )}
                        </span>
                        <span className="agile:truncate">{opt.label}</span>
                      </span>
                      <span className="agile:flex agile:shrink-0 agile:items-center agile:gap-1">
                        {opt.meta && (
                          <span className="agile:font-mono agile:text-[10px] agile:text-muted-foreground">
                            {opt.meta}
                          </span>
                        )}
                        {showOrderBadge && checked && (
                          <span className="agile:inline-flex agile:h-4 agile:w-4 agile:items-center agile:justify-center agile:rounded-sm agile:bg-foreground/15 agile:font-mono agile:text-[10px] agile:font-medium agile:tabular-nums">
                            {orderIdx + 1}
                          </span>
                        )}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}

            {(emptyHint && count === 0) || count > 0 ? (
              <div className="agile:flex agile:items-center agile:justify-between agile:gap-2 agile:border-t agile:border-border/60 agile:px-2.5 agile:py-1.5">
                <span className="agile:text-[10px] agile:text-muted-foreground">
                  {count === 0 ? emptyHint : `${count} selected`}
                </span>
                {count > 0 && (
                  <button
                    type="button"
                    onClick={() => onChange([])}
                    className="agile:cursor-pointer agile:text-[10px] agile:font-medium agile:text-muted-foreground agile:hover:text-foreground"
                  >
                    {resetLabel}
                  </button>
                )}
              </div>
            ) : null}
          </div>,
          rootRef.current?.closest("dialog") ?? document.body,
        )}
    </div>
  );
}
