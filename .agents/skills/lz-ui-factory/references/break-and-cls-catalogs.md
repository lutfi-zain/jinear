# Stress-Testing and Layout Shift (CLS) Catalogs

Two complementary catalogs for finding what breaks under real data and slow connections:
- **Part 1 (Worst-Case Data Stress Testing):** feed realistic adversarial data through the normal data boundary behind a dev-only 5-state toggle (`?data=worst`), then report what breaks.
- **Part 2 (Layout Shift / CLS Hunting):** measure every route on a cold cache and throttled network at phone (`390px`) and desktop (`1440px`) widths, trace each jump to its upstream cause, fix at the shared component, and verify with before/after video (`scripts/shifts.cjs`).

---

## Part 1: Worst-Case UI Stress Testing

### Operating Rules
1. **Plausible or schema-backed, never random.** Never use `"aaaaaaaaaa"` or 5,000-char gibberish. Use realistic names/emails or exact limits from Zod/Yup/Valibot, DB migrations, or API contracts (if no limit exists, record "no limit found" as a Fragile finding).
2. **Change the data, not the component.** Inject worst-case values through the fixture, mock, props, or API stub.
3. **One dataset, many failures.** Spread different edge cases across rows 1-N (row 1 long name, row 2 long email, row 3 one-letter name, etc.), plus separate **Empty**, **One** (pluralization), and **Huge** (`1,000+` unpaginated rows) states.
4. **Dev-only 5-state toggle (`?data=worst`).** Wire a plain, bottom-center segmented control (**Demo / Worst case / Empty / One / 1,000 rows**) persisted in URL query params (`?data=worst`) so reloads keep the selection. Switch in `0ms` with no content animation.
5. **Report before fixing.** List all breaks first; apply fixes only when asked (`fix all`, `fix 1, 3`, or `+ fix`), then retest **all** states including Demo.

Test at: the component's **real container width**, **`320px`**, **widest** supported layout, **200% browser zoom**, **dark mode**, and **`dir="rtl"`**.

### 77 Worst-Case Payloads Across 9 Categories

*(Use `example.com`, `example.org`, or `.test` domains so fixtures never hit real inboxes or sites.)*

#### 1. People and Names (16 payloads)
| Value | Breaks |
| --- | --- |
| `Aleksandra Wiśniewska-Kowalczyk` | Long, hyphenated, diacritics; wraps to 2 lines; hyphen is a break point |
| `Christopher Alexander Montgomery III` | Long with suffix; naive first+last initials yield `CI` |
| `Konstantin Oberhauser-Wettstein` | Long and compound; overflows single-line rows |
| `Jo` | Two letters; leaves name column mostly empty |
| `J` | One letter; single-char initials, tiny click target if name is the link |
| `Ólafur Darri Ólafsson` | Leading accented capital; uppercase/sort logic, initials `ÓÓ` |
| `Đặng Thị Ngọc Hân` | Stacked Vietnamese diacritics; clipped by tight `line-height` + `overflow: hidden` |
| `王秀英` | CJK, no spaces; first+last word initials logic finds 1 word; breaks anywhere |
| `نور الهدى عبد الرحمن` | RTL; punctuation and icons land on wrong side without `dir="auto"` |
| `Seán O'Brien-Ó Súilleabháin` | Apostrophe and accents; escaping, initials, search |
| `María José de la Cruz y Fernández` | Lowercase particles; initials `Md` or `MF`, last-name sorting |
| `dana` | All lowercase; initials must still uppercase |
| `🦊 Fox` | Emoji first; `.charAt(0)` returns half a surrogate pair |
| `👩🏽‍💻 Priya` | ZWJ emoji sequence (`.length` 7+); slicing breaks glyph |
| `  Sam   Lee ` | Leading/trailing/repeated spaces; empty-word initials, odd gaps |
| *(missing)* | No name, email only; UI must fall back cleanly |

#### 2. Emails, URLs, Identifiers (9 payloads)
| Value | Breaks |
| --- | --- |
| `bartholomew.fitzgerald@northwind-industries-holdings.example.com` | Unbreakable string; pushes siblings off row without `overflow-wrap: anywhere` |
| `a@b.test` | Shortest realistic email; layouts assuming long emails look empty |
| `first.last+billing-notifications@example.com` | Plus-addressing; validation rejecting `+`, truncation hiding meaningful part |
| `ops@sub.department.region.example.test` | Many subdomains; domain-extraction logic |
| `https://example.com/workspaces/acme/projects/q3-launch/docs/9f8e7d6c5b4a?tab=comments&filter=unresolved` | Long URL; overflow, end-truncation hides differing query/path |
| `9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f` | UUID; monospace width, middle-truncation candidate |
| `Q3 Board Deck - FINAL (revised) v12 [approved by legal].pdf` | File name; end-truncation hides version and extension; brackets/dashes |
| `IMG_20250914_183022_HDR_portrait_edited_edited.HEIC` | Camera filename; unbreakable, uppercase extension |
| `@a` / `@thisisaverylongusernamethatisallowed` | Handle extremes |

#### 3. Labels, Titles, and Copy from Data (10 payloads)
| Value | Breaks |
| --- | --- |
| `Senior Product Design Engineer, Platform Infrastructure` | Long job title; wraps to 3 lines in secondary slot |
| `Invitation expired 12 days ago` | Long status badge; wraps or squeezes name column |
| `Benachrichtigungseinstellungen` | German compound (30 chars, no spaces); unbreakable label overflow |
| `Paramètres de confidentialité et de sécurité` | French expansion (~30% longer in translation) |
| 12 tags: `design`, `frontend`, `q3`, `urgent`, `needs-review`, ... | Tag wall; needs `+8` overflow pill |
| Tag named `customer-feedback-from-enterprise-onboarding` | Single tag wider than container |
| `Untitled` / `""` / `"   "` | Missing title; collapsed heading, zero-height row |
| `<script>alert(1)</script>` / `&amp;` / `**bold**` | Escaping; must render as literal text |
| `Line one\nLine two` | Newline in single-line field; doubles row height or drops silently |
| 2,000-character pasted description | Clamps, "show more", textarea growth |

#### 4. Numbers and Money (11 payloads)
| Value | Breaks |
| --- | --- |
| `0` | Zero states ("0 members", empty bar, division by zero in %) |
| `1` | Plurals ("1 members", "1 days ago") |
| `1284` | Missing thousands separator (`1,284`) |
| `1000000` | Count badge width; use compact `1M` where precision isn't needed |
| `12345678.9` as currency | `$12,345,678.90`; overflows totals columns |
| `-42.5` | Negative sign, red color logic, accounting parentheses |
| `0.1 + 0.2` | `0.30000000000000004` rendered raw |
| `142%` / `-3%` | Progress bars and meters past bounds |
| `null` / `undefined` / `NaN` | Rendered literally |
| `1.284` (`de-DE`) vs `1,284` (`en-US`) | Locale formatting; hardcoded separators fail |
| Live-updating value (`99` -> `100`) | Width jump and jitter without `tabular-nums` |

#### 5. Collections (6 payloads)
| Value | Breaks |
| --- | --- |
| `0` items | Empty state existence and design |
| `1` item | Broken single-card grids; "1 of 1" |
| Exact page size, and `pageSize + 1` | Off-by-one in "Showing 40 of 40", empty page 2 |
| `1,000+` items, unpaginated | Scroll performance, render time, memory; "Showing 40 of 1,284" |
| One item `10x` taller than siblings | Masonry/grid rows stretching to tallest item |
| Items with identical names | Lists where name is the only visible differentiator |

#### 6. Time (6 payloads)
| Value | Breaks |
| --- | --- |
| Now | "0 seconds ago" instead of "just now" |
| `12 days ago`, `11 months ago`, `3 years ago` | Relative thresholds (switch to absolute date after 7 days) |
| Future date | "in 3 days" vs "-3 days ago" |
| `1970-01-01` | Epoch-zero timestamp shown as real date |
| `2025-12-31T23:30:00-08:00` | Different calendar day in UTC vs user timezone |
| Very long duration (`1,284 hours`) | Duration formatting never rolling up to days |

*(Use `Intl.RelativeTimeFormat` and `Intl.DateTimeFormat`.)*

#### 7. Images and Media (6 payloads)
| Value | Breaks |
| --- | --- |
| Avatar URL returning 404 | Broken-image icon instead of initials fallback |
| Missing avatar | Fallback initials, color, and size parity |
| `4000x200` panorama | Distortion without `object-fit: cover` |
| `200x4000` tall image | Distortion or blown-out card height |
| Transparent PNG / dark logo in dark mode | Invisible on background |
| Slow-loading image | Layout shift without `width`/`height` or `aspect-ratio` |

#### 8. States (6 payloads)
| Value | Breaks |
| --- | --- |
| Loading | Skeletons mismatched to final layout, shifting spinners |
| API error | Missing error state or raw JS error (`TypeError: Cannot read...`) |
| Partial data | Mixed present/absent optional fields causing misaligned rows |
| Every enum status at once | `active`, `invited`, `expired`, `suspended` badge width variance |
| No permission | Disabled actions altering row layout |
| Current user in list | "You" badge, self-destructive actions shown on self |

#### 9. Environment (7 conditions)
| Condition | Breaks |
| --- | --- |
| Container at `320px` | All overflows simultaneously |
| Narrow sidebar (`280px` column) | Full-width component reused in narrow slot |
| `2560px` wide | Uncapped line length, stranded content |
| Browser zoom `200%` / large text | Fixed heights clipping enlarged text |
| Dark mode | Hardcoded colors, invisible borders/logos |
| `dir="rtl"` | Mirrored icons, chevrons, padding, trailing action order |
| Touch device | Hover-only `...` actions unreachable |

### 19-Row Failure Signature -> Cause -> Fix Table

| What you see | Cause | Fix |
| --- | --- | --- |
| Avatar/icon squished into oval or pill | Flex child shrinking | `flex-shrink: 0` on avatar, icon, and fixed-size boxes |
| Text overflows box instead of wrapping/truncating | Flex/grid child has `min-width: auto` | `min-width: 0` on text column (`minmax(0, 1fr)` in grid) |
| Email/URL runs past edge | No break opportunities | `overflow-wrap: anywhere` on that element |
| Trailing action (`...` menu/button) clipped/pushed off | Middle content took all space | `min-width: 0` on middle, `flex-shrink: 0` on action |
| Badge wraps onto two lines | Badge allowed to shrink | `white-space: nowrap; flex-shrink: 0` on badge |
| Avatar centered against 3-line name looks adrift | `align-items: center` on variable-height rows | `align-items: flex-start` once text can wrap |
| Last row cut off mid-glyph at hard edge | Fixed height with no scroll cue/fade | Visible scrollbar or fade mask |
| Long word breaks mid-word in heading | `word-break: break-all` | `overflow-wrap: anywhere` (breaks only when forced) |
| Wrong initials (`"CI"` for `... III`, replacement char for emoji) | Naive `.split(' ')[0][0]` | `Intl.Segmenter` graphemes, skip suffixes (`Jr, Sr, II, III`), fallback icon |
| Orphaned `-` or blank line for missing role | Placeholder rendered for absent optional field | Omit line or reserve height intentionally |
| `"1 members"`, `"0 member"` | Hardcoded plural | `Intl.PluralRules` or separate per-count strings |
| Numbers jitter / columns misalign | Proportional figures | `font-variant-numeric: tabular-nums` |
| `1284`, `1,284.000000001`, `NaN`, `undefined` | Raw number rendered | `Intl.NumberFormat` with user locale + null guard |
| Translated button label overflows | Fixed `width` on button | Content-driven width with `min-width` |
| Vietnamese/Thai diacritics clipped top/bottom | Tight `line-height` + `overflow: hidden` | Looser `line-height` or remove clipping |
| Broken-image icon in avatar | Missing `onError` fallback | Fallback to initials; `object-fit: cover` |
| Truncated text with no way to read full value | `text-overflow: ellipsis` alone | `title` or tooltip + full value in detail view |
| Scrolling 1,000 rows stutters | Every row mounted in DOM | Virtualize or paginate |
| Raw `<b>`, `&amp;`, or `**text**` rendered | Wrong escaping layer | Escape once at render; never `dangerouslySetInnerHTML` user data |

### 5-Rule Truncate / Wrap / Clamp Matrix
1. **Wrap:** identifying text (`name`, detail `title`). Two lines is fine; four means the column is too narrow.
2. **Truncate at end:** secondary metadata (`role`, `description`, message preview). Always pair with `title`/tooltip/expand.
3. **Truncate in middle:** strings differing at the *end* (filenames `Q3-report...v12-final.pdf`, emails sharing a long domain, paths, UUIDs).
4. **Clamp (`line-clamp-2`):** multi-line card previews (`display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden`) so card heights stay uniform.
5. **Never truncate:** numbers, amounts, dates, or comparable figures.

### Broken / Ugly / Fragile Report Format
1. **Part 1 - What broke:** Table `Severity | Field | Worst-case value | What happens | Fix` sorted worst-first:
   - **Broken:** content unreadable, action unreachable, wrong data shown.
   - **Ugly:** readable but visibly wrong (squished avatar, wrapped badge).
   - **Fragile:** fine now, one step from breaking (no schema limit, no fallback).
   Include `file:line` in Fix column.
2. **Part 2 - Decisions for you:** Ambiguous choices (truncate vs wrap, empty role display, paginate vs virtualize) with recommendation.
3. **Part 3 - What held up:** Worst cases already handled, plus toggle URL/path, states, and prompt `"Say fix all or fix 1, 3"`.

---

## Part 2: Layout Shift (CLS) Catalog

Use `shifts.cjs` (`node shifts.cjs run shifts.config.cjs before`, `after`, `compare`, `login`) on **Slow 4G + cache disabled** at **mobile (`390x844`, 4x CPU)** and **desktop (`1440x900`)**. Trace every shift upstream to what changed size above or beside it, fix in the shared component, and prove with side-by-side video.

### 59 Layout Shift Causes Across 12 Categories

#### 1. Fonts (5 rows)
| You see | Cause | Fix |
| --- | --- | --- |
| Whole page shifts a few px early; text reflows | `font-display: swap` over mismatched fallback | Matched fallback `@font-face` (`size-adjust`, `ascent-override`, `descent-override`, `line-gap-override`) or `next/font` |
| Headings shift, body doesn't | Display font loads later or isn't preloaded | `<link rel="preload" as="font" type="font/woff2" crossorigin>` + matched fallback |
| Text appears late, then pushes content | `font-display: block` invisible period | Matched fallback with `swap`, or `font-display: optional` |
| Bold/italic jumps separately from regular | Only regular preloaded; others synthesized then swapped | Variable font or preload all above-fold weights |
| Icons render as letters/squares then pop in | Icon font | Inline SVGs with `width` and `height` |

```css
@font-face {
  font-family: "Inter Fallback";
  src: local("Arial");
  size-adjust: 107%; /* generate from real font file; never guess */
  ascent-override: 90%;
  descent-override: 22%;
  line-gap-override: 0%;
}
body { font-family: Inter, "Inter Fallback", system-ui, sans-serif; }
```

#### 2. Images, Video, and Embeds (8 rows)
| You see | Cause | Fix |
| --- | --- | --- |
| Content below image jumps when image loads | `<img>` missing `width` and `height` | Intrinsic `width`/`height` + `height: auto; max-width: 100%` |
| User-uploaded/CMS image jumps | Dimensions unknown at render | Store width/height at upload; render on `<img>` |
| Avatar slot `0x0` -> `32x32` | Size only on loaded `<img>`, not wrapper | Size the avatar wrapper; fallback matches box |
| `next/image` with `fill` collapses | Parent lacks size | Explicit size or `aspect-ratio` on parent |
| Video or iframe pops from `300x150` | Default replaced-element size (`300x150`) | `aspect-ratio: 16 / 9; width: 100%` on element/wrapper |
| Tweet/map embed grows in steps | Script injects unknown height | Wrapper with `min-height` matching typical height |
| Inline SVG shows huge (`300x150`/full) then shrinks | Missing `width`/`height` before CSS arrives | `width` and `height` attributes on every inline SVG |
| Carousel height changes per slide | Variable slide heights | Fix carousel height to tallest slide or `aspect-ratio` |

#### 3. Async Data (7 rows)
| You see | Cause | Fix |
| --- | --- | --- |
| Conditional block ("3 pending invites", warning) pushes page | Rendered only after data confirms existence | Reserve space, move to end/overlay, or SSR |
| Small spinner expands into tall list | Loading state smaller than content | Sized skeleton matching content |
| Filtering/sorting/paginating collapses list to spinner | Data cleared during refetch | `placeholderData: keepPreviousData` (TanStack Query) / `keepPreviousData` (SWR) |
| `<Suspense fallback={null}>` pops content in | Unsized fallback | Fallback sized to content |
| `React.lazy`/`dynamic()` pushes content | Lazy chunk without sized placeholder | Sized `loading` fallback, or don't lazy-load above the fold |
| Table columns reflow on data/sort | Auto table layout | `table-layout: fixed` + explicit column widths + `tabular-nums` |
| Header count ("Members (12)") shifts siblings | Count rendered only after load | Reserve width or place where growth pushes nothing |

#### 4. Skeletons (4 rows)
| You see | Cause | Fix |
| --- | --- | --- |
| Rows grow slightly when real text replaces skeleton | Bar sized to `font-size` instead of `line-height` | Put skeleton bar inside a box of full `line-height` |
| List grows/shrinks on load | Fixed 3-row skeleton for 10 (or 1) rows | Match skeleton count to page size or last count |
| Spacing changes on load | Skeleton padding/margin/gap differs | Render real component in loading mode (`<Row loading />`) |
| Card heights change on load | Skeleton omits optional lines (description, tags) | Include typical optional lines |

#### 5. Text and Numbers (6 rows)
| You see | Cause | Fix |
| --- | --- | --- |
| Neighbors jitter as numbers update | Proportional digits | `font-variant-numeric: tabular-nums` |
| `9` -> `10` or `9m` -> `10m` pushes neighbors | String length increases | `min-width` in `ch` for realistic max, or right-align |
| Button resizes on label swap (`Save` -> `Saving...`) | Width comes from active label | Stack all labels in `inline-grid` (`grid-area: 1 / 1`, inactive `visibility: hidden`) |
| Button resizes when spinner replaces label | Spinner narrower than text | Keep text `visibility: hidden` and overlay spinner |
| Text shifts when bolded on hover/selection | Bold glyph width is wider | Reserve bold width via `.tab::after { content: attr(data-text); font-weight: 600; visibility: hidden; display: block; height: 0; overflow: hidden; }` |
| Line reflows when variable font weight animates | Weight changes advance width | Reserve bold width or animate non-width property |

```css
/* Widest-label button */
.button-labels { display: inline-grid; }
.button-labels > * { grid-area: 1 / 1; }
.button-labels > [data-hidden] { visibility: hidden; }
```

#### 6. Interaction States (6 rows)
| You see | Cause | Fix |
| --- | --- | --- |
| Card/tab nudges 1-2px on hover/focus/select | Border added only in active state | Transparent border in all states, or `box-shadow`/`outline` |
| Submit button drops when validation error appears | Error inserted into flow below input | Reserve 1 line under input or place summary above form |
| `"Saved"`/`"Copied"` inline label pushes button | Inserted into flow | Reserve space or use tooltip/toast |
| Toast pushes page content | Rendered in document flow | Always fixed-position overlay |
| Row rearranges on auto-expand preview | Unexpected inline expansion | Reserve space or use overlay |
| Content moves 1s after click | Late async result inserted | Show pending state at final size immediately |

#### 7. Overlays and Scrollbars (4 rows)
*(Test with OS scrollbars always visible; overlay scrollbars hide this on macOS.)*

| You see | Cause | Fix |
| --- | --- | --- |
| Page shifts left ~15px when data makes page scroll | Scrollbar appears | `scrollbar-gutter: stable` on `html` |
| Page shifts right when dialog/menu opens | `overflow: hidden` removes scrollbar | `scrollbar-gutter: stable` on `html`, or compensate `padding-right` (including fixed headers) |
| Cookie/announcement bar slides in at top | Inserted in flow after load | SSR from first paint, or fixed bottom overlay |
| `"New version"` bar pushes content mid-session | Inserted in flow | Fixed overlay or toast |

#### 8. Viewport Units on Mobile (3 rows)
| You see | Cause | Fix |
| --- | --- | --- |
| Full-height sections resize mid-scroll | `dvh` tracks collapsing browser toolbar | `svh` for layout heights; `dvh` only for full-screen overlays |
| Bottom of `100vh` hero hides behind toolbar | `vh` equals large viewport | `svh` |
| Content shifts sideways by scrollbar width | `100vw` includes scrollbar | `width: 100%` |

#### 9. Server Rendering and Hydration (7 rows)
| You see | Cause | Fix |
| --- | --- | --- |
| Header swaps `"Sign in"` -> avatar | Auth read only on client | Read session on server, or render signed-in-sized placeholder |
| Sidebar renders open then collapses | State stored in `localStorage` | Store in cookie and read on server |
| Theme icon/logo/layout swaps after load | Theme resolved on client | Blocking inline `<head>` script setting `data-theme` before paint |
| Mobile layout renders then desktop | `useMediaQuery` server default mismatch | CSS media queries for layout; JS media queries for behavior only |
| Component renders nothing then pops in | `if (!mounted) return null` | Render server-safe placeholder at exact same size |
| Dates/numbers change length after hydration | Server/client locale or timezone mismatch | Pass locale/timezone to server or fixed-width placeholder |
| Unstyled content flashes then reflows | Late CSS chunk / runtime CSS-in-JS | Critical CSS in `<head>`; SSR style extraction |

#### 10. Scroll Position (4 rows)
| You see | Cause | Fix |
| --- | --- | --- |
| Reading position jumps when items load above viewport | Inserted above viewport (Safari lacks `overflow-anchor`) | Don't auto-insert above reader; show `"3 new posts"` pill |
| Loading older chat messages jumps view | Prepended without compensating scroll | Measure `scrollHeight` before prepend; add delta to `scrollTop` after |
| `#section` anchor lands in wrong place | Above content loaded late, or sticky header | Reserve above space + `scroll-margin-top` |
| Back navigation restores wrong scroll | List not loaded yet on restore | Restore after data ready or cache list |

#### 11. Third-Party Content (3 rows)
| You see | Cause | Fix |
| --- | --- | --- |
| Ad slot collapses/expands | Unknown size until filled | `min-height` for most common ad size; never collapse empty slot |
| Chat/consent/feedback widget pushes content | Injected into flow | Fixed-position overlay |
| Embedded iframe shifts internally | Cross-origin iframe internals | Watch video; reserve iframe size externally |

#### 12. Animation (2 rows)
| You see | Cause | Fix |
| --- | --- | --- |
| Neighbors move during animation | Animating `height`/`width`/`top`/`margin`/`padding` | `transform` and `opacity` (unless accordion expansion is intentional) |
| Sticky header shrinks on scroll, shifting content | Header in-flow height changes | Keep in-flow height constant; scale contents via `transform` |

### 4 Layout Instability API Blind Spots
The Layout Instability API **does not report**:
1. Movement done with `transform` (by design).
2. Shifts inside cross-origin iframes.
3. An element growing without moving any sibling (e.g., at the bottom of the page).
4. Shifts entirely outside the viewport.

Always watch the recorded video (especially for in-place text width jitter, which moves nothing beside it).

### 7-Item Post-Interaction Checklist
Check manually after load-time shifts are clean:
1. Submit a form with validation errors: does error text push the submit button down?
2. Click every label-swapping button (`Save` -> `Saving...`, `Copy` -> `Copied!`): does it resize?
3. Let counters, timers, prices, and relative timestamps update: does surrounding text move?
4. Hover every link and tab: does anything gain weight, border, or size?
5. Open every dialog and menu: does the background page jump when the scrollbar disappears?
6. Scroll to the bottom of every infinite list and wait: does reading content move?
7. Leave the app open past a toast, version banner, or cookie notice.

### Mis-Tap / Jump / Jitter Report Format
1. **Part 1 - What moved:** Table `# | Severity | Where | What moved | Cause | Fix | Before / after` sorted worst-first:
   - **Mis-tap:** interactive element moves while tappable.
   - **Jump:** visible content moves without user action.
   - **Jitter:** small/repeated movement (number width, 1px hover border).
   Cite `file:line` for every fix.
2. **Part 2 - What changed and why:** Short paragraph per fix + trade-off.
3. **Part 3 - What couldn't be fixed here:** External embeds/ads/unpredictable payloads + mitigation, closing with before/after CLS per page and video paths.
