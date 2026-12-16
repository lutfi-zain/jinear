# Evidence behind the workflow

Use this note to audit or refresh the method, not as a prerequisite for each run. These are public reading links, not runtime dependencies. The [skills.sh all-time list](https://skills.sh/) and `npx skills find` results below are rounded install counts observed 2026-12-12, not unique users, measured success rates or a claim of global rank in a specialty. Popularity screened candidates; scope and primary sources decided what to use. For example, a candidate hiring interview guide does not teach customer discovery.

| Skill | Installs | Where it changes the work |
|---|---:|---|
| [agent-browser](https://skills.sh/vercel-labs/agent-browser/agent-browser) | 2.0M | Drive rendered paths, renew element references after navigation, isolate sessions. |
| [grill-me](https://skills.sh/mattpocock/skills/grill-me) | 1.7M | Resolve dependency questions from the repo; ask the owner about decisions, not facts in code. Don't suggest answers to research participants. |
| [prototype](https://skills.sh/mattpocock/skills/prototype) | 1.2M | Choose the uncertainty first. Keep behavior experiments isolated from production. |
| [frontend-design](https://skills.sh/anthropics/skills/frontend-design) | 1.2M | Let domain content drive the visual direction. |
| [web-design-guidelines](https://skills.sh/vercel-labs/agent-skills/web-design-guidelines) | 972.4K | Tie interface findings to a precise location and a repair. |
| [figma-use](https://skills.sh/figma/mcp-server-guide/figma-use) | 11.1K | Use the actual file context and tool schema; inspect before writing. |
| [research-synthesis](https://skills.sh/anthropics/knowledge-work-plugins/research-synthesis) | 4.8K | Turn observations into traceable design changes and unanswered questions. |
| [discovery-process](https://skills.sh/deanpeters/product-manager-skills/discovery-process) | 3.6K | Frame a problem, gather evidence, run a test and revisit the decision. |

For new gaps use [find-skills](https://skills.sh/vercel-labs/skills/find-skills): check the leaderboard, then `npx skills find "product discovery"`, `"user interview"`, `"ux research"` or `"figma"`. Check the exact skill text, owner, repository activity and stars, permissions, license and audits. Prefer a relevant maintained specialist over a popular unrelated hit. If asked for installation options supply the canonical link, count and `npx skills add <owner/repo> --skill <skill>`; installation is separate from research.

## Primary checks

- [GOV.UK: interviews](https://www.gov.uk/service-manual/user-research/using-in-depth-interviews) supports consent, a consistent discussion guide, neutral follow-ups and concrete past events.
- [GOV.UK: usability testing](https://www.gov.uk/service-manual/user-research/using-moderated-usability-testing) separates realistic task goals from instructions that give away the UI. [Making prototypes](https://www.gov.uk/service-manual/design/making-prototypes) covers fidelity, safe sharing and the production boundary.
- [WCAG 2.2](https://www.w3.org/TR/WCAG22/) is the accessibility reference. Distinguish normative criteria from stricter team preferences. [Modern Web Guidance](https://github.com/GoogleChrome/modern-web-guidance) provides feature-specific implementation and compatibility checks.
- [Figma MCP tool catalog](https://developers.figma.com/docs/figma-mcp-server/tools-and-prompts/) distinguishes read, write and remote-only features. [Doop connection guide](https://doop.design/docs/get-started) describes the shared workspace. For FigCraft use the installed binary's `--version`, `mcp --help`, `run --help` and `commands --json`; runtime support outranks examples.
