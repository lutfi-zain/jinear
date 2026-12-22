import { Badge, Label } from "@kaneo/plugin-sdk/ui";
import { useMemo, useRef, useState } from "react";
import {
  getAqlCompletions,
  parseAql,
  type AqlCompletionContext,
  type AqlCompletionItem,
} from "../../shared/aql.js";
import type { SavedViewConfig } from "../../shared/schemas.js";

export type AqlEditorProps = {
  value: string;
  onChange: (nextText: string, parsedConfig?: SavedViewConfig) => void;
  context: AqlCompletionContext;
  projectIdBySlug?: Record<string, string>;
};

export function AqlEditor({ value, onChange, context, projectIdBySlug }: AqlEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [cursorPos, setCursorPos] = useState(value.length);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);

  const parseResult = useMemo(
    () => parseAql(value, projectIdBySlug),
    [value, projectIdBySlug],
  );

  const completions = useMemo(
    () => (showSuggestions ? getAqlCompletions(value, cursorPos, context) : []),
    [showSuggestions, value, cursorPos, context],
  );

  const applyCompletion = (item: AqlCompletionItem) => {
    const before = value.slice(0, cursorPos);
    const after = value.slice(cursorPos);
    const tokenMatch = /([A-Za-z0-9_"-]*)$/.exec(before);
    const replaceStart = cursorPos - (tokenMatch?.[1]?.length ?? 0);
    const next = `${value.slice(0, replaceStart)}${item.insertText}${after}`;
    const nextCursor = replaceStart + item.insertText.length;

    const parsed = parseAql(next, projectIdBySlug);
    onChange(next, parsed.ok ? parsed.config : undefined);
    setCursorPos(nextCursor);
    setActiveIdx(0);
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(nextCursor, nextCursor);
      }
    });
  };

  return (
    <div className="agile:relative agile:space-y-1.5 agile:text-xs" data-testid="aql-editor">
      <div className="agile:flex agile:items-center agile:justify-between agile:gap-2">
        <Label htmlFor="aql-query-input">AQL Query (with Autocomplete)</Label>
        {parseResult.ok ? (
          <Badge variant="outline" size="sm">
            Valid AQL
          </Badge>
        ) : (
          <Badge variant="destructive" size="sm">
            Syntax error
          </Badge>
        )}
      </div>

      <textarea
        ref={textareaRef}
        id="aql-query-input"
        rows={6}
        value={value}
        spellCheck={false}
        placeholder={'FROM worklogs\nSELECT logged, timeoff, capacity_delta\nGROUP BY assignee\nCOLS label\nWINDOW this_month\nHAVING logged > 0\nORDER BY logged DESC\nLIMIT 10'}
        onFocus={(e) => {
          setCursorPos(e.currentTarget.selectionStart ?? value.length);
          setShowSuggestions(true);
        }}
        onBlur={() => {
          setTimeout(() => setShowSuggestions(false), 150);
        }}
        onClick={(e) => {
          setCursorPos(e.currentTarget.selectionStart ?? value.length);
          setShowSuggestions(true);
        }}
        onChange={(e) => {
          const next = e.target.value;
          const pos = e.target.selectionStart ?? next.length;
          setCursorPos(pos);
          setShowSuggestions(true);
          setActiveIdx(0);
          const parsed = parseAql(next, projectIdBySlug);
          onChange(next, parsed.ok ? parsed.config : undefined);
        }}
        onKeyDown={(e) => {
          if (!showSuggestions || completions.length === 0) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActiveIdx((i) => (i + 1) % completions.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActiveIdx((i) => (i - 1 + completions.length) % completions.length);
          } else if (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey && completions[activeIdx])) {
            e.preventDefault();
            const picked = completions[activeIdx];
            if (picked) applyCompletion(picked);
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            setShowSuggestions(false);
          }
        }}
        className="agile:w-full agile:rounded-md agile:border agile:border-border agile:bg-background agile:p-2.5 agile:font-mono agile:text-[11px] agile:leading-relaxed agile:focus-visible:outline-none agile:focus-visible:ring-1 agile:focus-visible:ring-ring"
      />

      {!parseResult.ok && (
        <p role="alert" className="agile:text-[11px] agile:text-destructive">
          {parseResult.error}
        </p>
      )}

      {showSuggestions && completions.length > 0 && (
        <div
          role="listbox"
          data-testid="aql-autocomplete-list"
          className="agile:absolute agile:left-0 agile:right-0 agile:z-40 agile:max-h-48 agile:overflow-y-auto agile:rounded-md agile:border agile:border-border agile:bg-background agile:p-1 agile:shadow-lg"
        >
          {completions.map((item, idx) => (
            <button
              key={`${item.kind}:${item.label}`}
              type="button"
              role="option"
              aria-selected={idx === activeIdx}
              onMouseDown={(e) => {
                e.preventDefault();
                applyCompletion(item);
              }}
              className={`agile:flex agile:w-full agile:cursor-pointer agile:items-center agile:justify-between agile:gap-2 agile:rounded agile:px-2 agile:py-1.5 agile:text-left agile:text-[11px] ${
                idx === activeIdx ? "agile:bg-accent agile:font-medium" : "agile:hover:bg-muted/50"
              }`}
            >
              <div className="agile:flex agile:items-center agile:gap-2">
                <span className="agile:font-mono">{item.label}</span>
                <span className="agile:rounded agile:bg-muted agile:px-1 agile:text-[9px] agile:uppercase agile:text-muted-foreground">
                  {item.kind}
                </span>
              </div>
              <span className="agile:truncate agile:text-[10px] agile:text-muted-foreground">
                {item.detail}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
