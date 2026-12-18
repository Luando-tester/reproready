# ReproReady

Turn "it's broken" into a developer-ready bug report. An open agentic website
for the Open Agentic Web Challenge, built by a manual QA engineer.

Paste a vague complaint. ReproReady asks for what's missing, scores the report
0–100, suggests severity/priority, checks for duplicates on a sample board, and
exports a clean GitHub Markdown issue — only after you confirm. Scoring is
deterministic and runs in the browser with no key; the assistant uses the
visitor's own LLM key (BYOK via Otari/OpenRouter or another CORS provider).

## Agents

- `repro_ready_assistant` (front, intake interviewer) — asks for missing
  details, updates the visible report, exports after confirmation.
- `triage_analyst` — completeness score, missing details, severity, duplicates.
- `repro_writer` — final wording check before export.

Actions: `get_report_state` (read), `score_report` (read, shared with every
other agent site through the bridge), `add_evidence` (write),
`export_issue` (irreversible, browser confirmation required).

Network URL: `<site origin>/repro_ready` (manifest at `/agent-manifest.json`).
Other agent sites calling this network get the shared `score_report` read.

## Run locally

```shell
node skills/agentify-website/scripts/serve_site.mjs . --port 8080
# from the cognizant-ai-labs/agentic-web repository root, or any static server
# that sends Access-Control-Allow-Origin: * on the public JSON files
```

Then open http://127.0.0.1:8080/, expand **AI model settings**, and add your
own provider key. Your messages and this page's data go to the LLM provider you
choose. Afterwards, delete the saved setup and close the tab.

## Build and test

```shell
node <agentic-web>/skills/agentify-website/scripts/build_network.mjs repro_ready.hocon --manifest agent-manifest.json --check
node --test "tests/*.test.mjs"
node <agentic-web>/conformance/check_site.mjs <live URL>/
```

## Files

- `index.html`, `styles.css`, `script.js` — the page and manual UI
- `repro.js` — deterministic scoring/triage/writing core + page state
- `site-actions.js` — agent actions wrapping the page operations
- `repro_ready.hocon` → `repro_ready.network.json` — agent network (built)
- `agent-manifest.json`, `links.json`, `agent-mcp.json`, `.well-known/` — discovery
- `runtime/` — browser runtime copied unchanged from the agentify-website skill
- `site.js`, `assistant.css` — assistant mount and confirmation dialog
- `bridge/` — action bridge sharing `score_report` with other agent sites
- `tests/` — Node tests (core, actions, bridge, network validity)
- `vercel.json` — CORS headers for public files + sandbox CSP

Static hosting only (Vercel Hobby). No server code, no keys in published files.
