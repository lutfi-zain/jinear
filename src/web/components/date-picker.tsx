import { Button } from "@kaneo/plugin-sdk/ui";
import { usePreferences } from "@kaneo/plugin-sdk/web";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  addDaysUtc,
  addMonthsUtc,
  isValidCalendarDate,
  startOfMonthUtc,
  startOfWeekUtc,
  todayLocal,
} from "../../shared/dates.js";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const WEEKDAY_LABELS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"] as const;

function formatReadableDate(iso: string): string {
  if (!isValidCalendarDate(iso)) return "";
  const [y, m, d] = iso.split("-").map(Number);
  return `${MONTH_SHORT[(m ?? 1) - 1]} ${d}, ${y}`;
}

function formatCompactDate(iso: string): string {
  if (!isValidCalendarDate(iso)) return "";
  const [, m, d] = iso.split("-").map(Number);
  return `${MONTH_SHORT[(m ?? 1) - 1]} ${d}`;
}

function buildMonthCells(monthStart: string, weekStartsOn: 0 | 1 | 2 | 3 | 4 | 5 | 6) {
  const firstGridDay = startOfWeekUtc(monthStart, weekStartsOn);
  const currentMonth = monthStart.slice(0, 7);
  return Array.from({ length: 42 }, (_, idx) => {
    const iso = addDaysUtc(firstGridDay, idx);
    return {
      iso,
      day: Number(iso.slice(8, 10)),
      inMonth: iso.slice(0, 7) === currentMonth,
    };
  });
}

type PopupPos = {
  top: number;
  left: number;
  openUp: boolean;
};

function computeCalendarPos(
  triggerEl: HTMLElement | null,
  align: "left" | "right",
  width = 272,
  height = 336,
): PopupPos {
  if (!triggerEl || typeof window === "undefined") {
    return { top: 0, left: 0, openUp: false };
  }
  const rect = triggerEl.getBoundingClientRect();
  const spaceBelow = window.innerHeight - rect.bottom - 8;
  const spaceAbove = rect.top - 8;
  const openUp = spaceBelow < height && spaceAbove > spaceBelow;
  const top = openUp ? Math.max(8, rect.top - 4) : Math.min(window.innerHeight - 8, rect.bottom + 4);
  const rawLeft = align === "right" ? rect.right - width : rect.left;
  const left = Math.max(8, Math.min(rawLeft, window.innerWidth - width - 8));
  return { top, left, openUp };
}

function CalendarIcon() {
  return (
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
      className="agile:shrink-0 agile:text-muted-foreground"
    >
      <path d="M8 2v4" />
      <path d="M16 2v4" />
      <rect width="18" height="18" x="3" y="4" rx="2" />
      <path d="M3 10h18" />
    </svg>
  );
}

function MonthCalendarGrid({
  monthStart,
  weekStartsOn,
  today,
  selectedSingle,
  rangeFrom,
  rangeTo,
  onPrevMonth,
  onNextMonth,
  onPickDay,
}: {
  monthStart: string;
  weekStartsOn: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  today: string;
  selectedSingle?: string;
  rangeFrom?: string;
  rangeTo?: string;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onPickDay: (iso: string) => void;
}) {
  const [yearNum, monthNum] = monthStart.split("-").map(Number);
  const cells = useMemo(() => buildMonthCells(monthStart, weekStartsOn), [monthStart, weekStartsOn]);
  const orderedWeekdays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => WEEKDAY_LABELS[(weekStartsOn + i) % 7]!),
    [weekStartsOn],
  );

  return (
    <div>
      <div className="agile:mb-2 agile:flex agile:items-center agile:justify-between agile:px-0.5">
        <span className="agile:text-[13px] agile:font-medium agile:text-foreground">
          {MONTH_NAMES[(monthNum ?? 1) - 1]} {yearNum}
        </span>
        <div className="agile:flex agile:items-center agile:gap-0.5">
          <button
            type="button"
            aria-label="Previous month"
            onClick={onPrevMonth}
            className="agile:flex agile:h-6 agile:w-6 agile:cursor-pointer agile:items-center agile:justify-center agile:rounded-md agile:text-muted-foreground agile:transition-colors agile:hover:bg-accent agile:hover:text-foreground"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m15 18-6-6 6-6" />
            </svg>
          </button>
          <button
            type="button"
            aria-label="Next month"
            onClick={onNextMonth}
            className="agile:flex agile:h-6 agile:w-6 agile:cursor-pointer agile:items-center agile:justify-center agile:rounded-md agile:text-muted-foreground agile:transition-colors agile:hover:bg-accent agile:hover:text-foreground"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m9 18 6-6-6-6" />
            </svg>
          </button>
        </div>
      </div>

      <div className="agile:grid agile:grid-cols-7 agile:gap-y-0.5 agile:text-center">
        {orderedWeekdays.map((wd) => (
          <div
            key={wd}
            className="agile:flex agile:h-6 agile:items-center agile:justify-center agile:text-[11px] agile:text-muted-foreground/75"
          >
            {wd}
          </div>
        ))}
        {cells.map((cell) => {
          const isToday = cell.iso === today;
          const isSingleSelected = Boolean(selectedSingle && cell.iso === selectedSingle);
          const isRangeStart = Boolean(rangeFrom && cell.iso === rangeFrom);
          const isRangeEnd = Boolean(rangeTo && cell.iso === rangeTo);
          const inRangeMiddle = Boolean(
            rangeFrom && rangeTo && cell.iso > rangeFrom && cell.iso < rangeTo,
          );
          const isEndpoint = isSingleSelected || isRangeStart || isRangeEnd;

          return (
            <div
              key={cell.iso}
              className={`agile:flex agile:items-center agile:justify-center agile:py-0.5 ${
                inRangeMiddle ? "agile:bg-accent" : ""
              } ${isRangeStart && rangeTo && rangeTo !== rangeFrom ? "agile:rounded-l-md agile:bg-accent" : ""} ${
                isRangeEnd && rangeFrom && rangeTo !== rangeFrom ? "agile:rounded-r-md agile:bg-accent" : ""
              }`}
            >
              <button
                type="button"
                aria-label={cell.iso}
                aria-pressed={isEndpoint}
                onClick={() => onPickDay(cell.iso)}
                className={`agile:flex agile:h-7 agile:w-7 agile:cursor-pointer agile:items-center agile:justify-center agile:rounded-md agile:font-mono agile:text-[12px] agile:tabular-nums agile:transition-colors agile:focus-visible:outline-none agile:focus-visible:ring-1 agile:focus-visible:ring-ring ${
                  isEndpoint
                    ? "agile:bg-foreground agile:font-medium agile:text-background"
                    : cell.inMonth
                      ? "agile:text-foreground agile:hover:bg-accent"
                      : "agile:text-muted-foreground/45 agile:hover:bg-accent/60"
                } ${isToday && !isEndpoint ? "agile:ring-1 agile:ring-inset agile:ring-foreground/30" : ""}`}
              >
                {cell.day}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export type DatePickerProps = {
  id?: string;
  value: string;
  onChange: (iso: string) => void;
  placeholder?: string;
  disabled?: boolean;
  clearable?: boolean;
  size?: "xs" | "sm" | "md";
  align?: "left" | "right";
  ariaLabel?: string;
  ariaInvalid?: boolean;
  testId?: string;
  className?: string;
};

export function DatePicker({
  id,
  value,
  onChange,
  placeholder = "Pick date",
  disabled = false,
  clearable = true,
  size = "md",
  align = "left",
  ariaLabel,
  ariaInvalid,
  testId,
  className = "",
}: DatePickerProps) {
  const prefs = usePreferences();
  const weekStartsOn = (prefs.weekStartsOn as 0 | 1 | 2 | 3 | 4 | 5 | 6) ?? 1;
  const today = todayLocal();

  const [open, setOpen] = useState(false);
  const [viewMonth, setViewMonth] = useState(() =>
    startOfMonthUtc(isValidCalendarDate(value) ? value : today),
  );
  const [pos, setPos] = useState<PopupPos>({ top: 0, left: 0, openUp: false });

  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!open) return;
    setViewMonth(startOfMonthUtc(isValidCalendarDate(value) ? value : today));
    setPos(computeCalendarPos(triggerRef.current, align, 272, 340));
  }, [open, align, value, today]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (rootRef.current?.contains(target) || popupRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const onReposition = () => setPos(computeCalendarPos(triggerRef.current, align, 272, 340));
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

  const sizeClass =
    size === "xs"
      ? "agile:h-7 agile:px-2 agile:text-xs"
      : size === "sm"
        ? "agile:h-8 agile:px-2.5 agile:text-xs"
        : "agile:h-9 agile:px-3 agile:text-sm";

  const quickDates = [
    { label: "Today", iso: today },
    { label: "Tomorrow", iso: addDaysUtc(today, 1) },
    { label: "+1 wk", iso: addDaysUtc(today, 7) },
  ];

  return (
    <div ref={rootRef} className={`agile:relative agile:w-full ${className}`}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-invalid={ariaInvalid}
        data-testid={testId}
        onClick={() => !disabled && setOpen((v) => !v)}
        className={`agile:flex agile:w-full agile:cursor-pointer agile:items-center agile:justify-between agile:gap-2 agile:rounded-md agile:border agile:border-input agile:bg-background agile:text-left agile:text-foreground agile:transition-colors agile:hover:bg-accent/50 agile:focus-visible:outline-none agile:focus-visible:ring-1 agile:focus-visible:ring-ring agile:disabled:cursor-not-allowed agile:disabled:opacity-50 ${sizeClass}`}
      >
        <span className="agile:flex agile:min-w-0 agile:items-center agile:gap-1.5">
          <CalendarIcon />
          <span
            className={`agile:truncate agile:font-mono agile:text-[12px] agile:tabular-nums ${
              isValidCalendarDate(value) ? "" : "agile:font-sans agile:text-muted-foreground"
            }`}
          >
            {isValidCalendarDate(value) ? formatReadableDate(value) : placeholder}
          </span>
        </span>
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popupRef}
            role="dialog"
            aria-label="Choose date"
            style={{
              position: "fixed",
              left: `${pos.left}px`,
              width: "272px",
              ...(pos.openUp
                ? { bottom: `${Math.max(8, window.innerHeight - pos.top)}px` }
                : { top: `${pos.top}px` }),
            }}
            className="agile:z-[120] agile:rounded-xl agile:border agile:border-border agile:bg-popover agile:p-3 agile:text-popover-foreground agile:shadow-md"
          >
            <div className="agile:mb-2.5 agile:flex agile:flex-wrap agile:items-center agile:gap-1 agile:border-b agile:border-border/60 agile:pb-2">
              {quickDates.map((qd) => (
                <button
                  key={qd.label}
                  type="button"
                  onClick={() => {
                    onChange(qd.iso);
                    setOpen(false);
                    triggerRef.current?.focus();
                  }}
                  className={`agile:cursor-pointer agile:rounded-sm agile:border agile:px-1.5 agile:py-0.5 agile:text-[11px] agile:transition-colors ${
                    value === qd.iso
                      ? "agile:border-foreground/40 agile:bg-accent agile:font-medium"
                      : "agile:border-border/70 agile:text-muted-foreground agile:hover:bg-accent/60 agile:hover:text-foreground"
                  }`}
                >
                  {qd.label}
                </button>
              ))}
              {clearable && value && (
                <button
                  type="button"
                  onClick={() => {
                    onChange("");
                    setOpen(false);
                    triggerRef.current?.focus();
                  }}
                  className="agile:ml-auto agile:cursor-pointer agile:text-[11px] agile:text-muted-foreground agile:hover:text-foreground"
                >
                  Clear
                </button>
              )}
            </div>

            <MonthCalendarGrid
              monthStart={viewMonth}
              weekStartsOn={weekStartsOn}
              today={today}
              selectedSingle={isValidCalendarDate(value) ? value : undefined}
              onPrevMonth={() => setViewMonth((m) => addMonthsUtc(m, -1))}
              onNextMonth={() => setViewMonth((m) => addMonthsUtc(m, 1))}
              onPickDay={(iso) => {
                onChange(iso);
                setOpen(false);
                triggerRef.current?.focus();
              }}
            />
          </div>,
          triggerRef.current?.closest("dialog") ?? document.body,
        )}
    </div>
  );
}

export type DateRangePickerProps = {
  from: string;
  to: string;
  onChange: (range: { from: string; to: string }) => void;
  onClear?: () => void;
  placeholder?: string;
  clearLabel?: string;
  align?: "left" | "right";
  testId?: string;
  popoverTestId?: string;
  active?: boolean;
};

export function DateRangePicker({
  from,
  to,
  onChange,
  onClear,
  placeholder = "Date Range",
  clearLabel = "Clear",
  align = "left",
  testId,
  popoverTestId,
  active,
}: DateRangePickerProps) {
  const prefs = usePreferences();
  const weekStartsOn = (prefs.weekStartsOn as 0 | 1 | 2 | 3 | 4 | 5 | 6) ?? 1;
  const today = todayLocal();

  const [open, setOpen] = useState(false);
  const [draftFrom, setDraftFrom] = useState(from);
  const [draftTo, setDraftTo] = useState(to);
  const [viewMonth, setViewMonth] = useState(() =>
    startOfMonthUtc(isValidCalendarDate(from) ? from : today),
  );
  const [pos, setPos] = useState<PopupPos>({ top: 0, left: 0, openUp: false });

  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);

  const hasRange = isValidCalendarDate(from) && isValidCalendarDate(to) && from <= to;
  const isActive = active ?? hasRange;

  useLayoutEffect(() => {
    if (!open) return;
    setDraftFrom(from);
    setDraftTo(to);
    setViewMonth(startOfMonthUtc(isValidCalendarDate(from) ? from : today));
    setPos(computeCalendarPos(triggerRef.current, align, 276, 390));
  }, [open, align, from, to, today]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (rootRef.current?.contains(target) || popupRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const onReposition = () => setPos(computeCalendarPos(triggerRef.current, align, 276, 390));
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

  const pickDay = (iso: string) => {
    if (!draftFrom || (draftFrom && draftTo)) {
      setDraftFrom(iso);
      setDraftTo("");
      return;
    }
    const next = iso < draftFrom ? { from: iso, to: draftFrom } : { from: draftFrom, to: iso };
    setDraftFrom(next.from);
    setDraftTo(next.to);
    onChange(next);
  };

  const applyQuick = (nextFrom: string, nextTo: string) => {
    setDraftFrom(nextFrom);
    setDraftTo(nextTo);
    onChange({ from: nextFrom, to: nextTo });
    setOpen(false);
    triggerRef.current?.focus();
  };

  const weekStart = startOfWeekUtc(today, weekStartsOn);
  const monthStart = startOfMonthUtc(today);
  const monthEnd = addDaysUtc(addMonthsUtc(monthStart, 1), -1);

  return (
    <div ref={rootRef} className="agile:relative agile:inline-block">
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        data-testid={testId}
        onClick={() => setOpen((v) => !v)}
        className={`agile:inline-flex agile:h-7 agile:cursor-pointer agile:items-center agile:gap-1.5 agile:whitespace-nowrap agile:rounded-md agile:border agile:px-2.5 agile:text-xs agile:font-medium agile:transition-colors agile:min-h-[44px] agile:sm:min-h-[28px] agile:focus-visible:outline-none agile:focus-visible:ring-1 agile:focus-visible:ring-ring ${
          isActive
            ? "agile:border-border agile:bg-accent agile:text-accent-foreground"
            : "agile:border-input agile:bg-background agile:text-foreground agile:hover:bg-accent/50"
        }`}
      >
        <CalendarIcon />
        <span className={hasRange ? "agile:font-mono agile:text-[11px] agile:tabular-nums" : ""}>
          {hasRange ? `${formatCompactDate(from)} – ${formatCompactDate(to)}` : placeholder}
        </span>
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popupRef}
            role="dialog"
            aria-label={placeholder}
            data-testid={popoverTestId}
            style={{
              position: "fixed",
              left: `${pos.left}px`,
              width: "276px",
              ...(pos.openUp
                ? { bottom: `${Math.max(8, window.innerHeight - pos.top)}px` }
                : { top: `${pos.top}px` }),
            }}
            className="agile:z-[120] agile:space-y-2.5 agile:rounded-xl agile:border agile:border-border agile:bg-popover agile:p-3 agile:text-popover-foreground agile:shadow-md"
          >
            <div className="agile:flex agile:flex-wrap agile:items-center agile:gap-1 agile:border-b agile:border-border/60 agile:pb-2">
              <button
                type="button"
                onClick={() => applyQuick(weekStart, addDaysUtc(weekStart, 6))}
                className="agile:cursor-pointer agile:rounded-sm agile:border agile:border-border/70 agile:px-1.5 agile:py-0.5 agile:text-[11px] agile:text-muted-foreground agile:hover:bg-accent/60 agile:hover:text-foreground"
              >
                This week
              </button>
              <button
                type="button"
                onClick={() => applyQuick(monthStart, monthEnd)}
                className="agile:cursor-pointer agile:rounded-sm agile:border agile:border-border/70 agile:px-1.5 agile:py-0.5 agile:text-[11px] agile:text-muted-foreground agile:hover:bg-accent/60 agile:hover:text-foreground"
              >
                This month
              </button>
              <button
                type="button"
                onClick={() => applyQuick(today, addDaysUtc(today, 29))}
                className="agile:cursor-pointer agile:rounded-sm agile:border agile:border-border/70 agile:px-1.5 agile:py-0.5 agile:text-[11px] agile:text-muted-foreground agile:hover:bg-accent/60 agile:hover:text-foreground"
              >
                Next 30d
              </button>
            </div>

            <MonthCalendarGrid
              monthStart={viewMonth}
              weekStartsOn={weekStartsOn}
              today={today}
              rangeFrom={isValidCalendarDate(draftFrom) ? draftFrom : undefined}
              rangeTo={isValidCalendarDate(draftTo) ? draftTo : undefined}
              onPrevMonth={() => setViewMonth((m) => addMonthsUtc(m, -1))}
              onNextMonth={() => setViewMonth((m) => addMonthsUtc(m, 1))}
              onPickDay={pickDay}
            />

            <div className="agile:space-y-2 agile:border-t agile:border-border/60 agile:pt-2 agile:text-[11px]">
              <div className="agile:truncate agile:font-mono agile:tabular-nums agile:text-muted-foreground">
                {draftFrom && draftTo
                  ? `${draftFrom} → ${draftTo}`
                  : draftFrom
                    ? `${draftFrom} → pick end date`
                    : "Select start and end date"}
              </div>
              <div className="agile:flex agile:items-center agile:justify-between agile:gap-1">
                <div>
                  {onClear && (
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      onClick={() => {
                        onClear();
                        setDraftFrom("");
                        setDraftTo("");
                        setOpen(false);
                        triggerRef.current?.focus();
                      }}
                    >
                      {clearLabel}
                    </Button>
                  )}
                </div>
                <Button
                  type="button"
                  size="xs"
                  onClick={() => {
                    setOpen(false);
                    triggerRef.current?.focus();
                  }}
                >
                  Done
                </Button>
              </div>
            </div>
          </div>,
          triggerRef.current?.closest("dialog") ?? document.body,
        )}
    </div>
  );
}
