# SplitTrip — Open Agentic Group Trip Planner

**Live site:** https://juicy0923.github.io/splittrip/
**Second HTTPS origin (Cloudflare Pages):** https://splittrip-open-agentic.pages.dev/ — the same v3 files, uploaded directly (project `splittrip-open-agentic`); verified live as the cross-origin peer of AgentLens (`https://juicy0923.github.io/agentlens/` → `quote_plan`, see [Live cross-origin caller](#live-cross-origin-caller-verified-2026-12-19))
**Repository:** https://github.com/juicy0923/splittrip
**Submission for:** Open Agentic Web Challenge ($13,000) — Stage 1 / MVP Profile 0.2 & 0.3

SplitTrip is a static, dependency-free website for planning group trips. It compares routes and stays for
three built-in trip scenarios, splits shared costs against every traveler's own budget, explains time
and money conflicts, suggests conflict-free alternatives, and **locks a session itinerary summary only after
the visitor explicitly confirms**. Each traveler's personal budget is a **hard constraint**: if anyone is
over budget, the top status banner names the overage, the lock button is disabled and
`website_finalize_trip` refuses to lock. Visitors can type their own budget cap per traveler and the
verdict re-checks instantly, copy or share the per-person result as text or a restoring link, and another
agent site can call the **read-only `quote_plan` bridge action** for the same numbers.

What makes it *agentic*: the site publishes an agent network (`agent-manifest.json` →
`splittrip.network.json`) and runs it entirely in the visitor's browser with the open Agentic Web
browser runtime. The four-agent network calls the site's own grounded tools, and the one irreversible
action goes through a human-in-the-loop confirmation dialog. The visitor brings their own LLM provider
API key (BYOK); no server, no build step, no third-party scripts.

> **Sample dataset only.** Timetables, fares and room rates in `js/splittrip-data.js` are a small,
> curated illustrative dataset for planning practice. SplitTrip does not sell tickets or rooms, does not
> show live inventory, and never books, pays for, cancels or changes anything. Locks and drafts live only
> in page memory and vanish on reload.

---

## Try it

Open https://juicy0923.github.io/splittrip/ (or the Cloudflare Pages copy at https://splittrip-open-agentic.pages.dev/) in a modern browser (or serve it locally as shown below).

1. **Pick a scenario** — one click loads travelers and budgets, route, departure window, hard deadline
   and stay dates:
   - **Seoul → Gangneung Weekend** — 2 travelers, Friday-night departure, Saturday 09:30 deadline.
   - **Tokyo vs Osaka · 3-Day Group Split** — 3 travelers with mixed budgets (¥28,000 / ¥35,000 / ¥45,000).
   - **Gwangju → Seoul → Wonju · Training Commute** — 1 traveler, two legs, strict 09:50 arrival,
     pre-trip night near the first station.
2. **Compare routes and choose a stay** — every option shows its flags: departure window, connection
   time (15 min transfer, +20 min for a station change), deadline margin, stay city and check-in hours.
3. **Split costs & reach consensus** — choose *equal* or *proportional to each traveler's budget*
   (`budget_weighted`) splitting for the shared stay; the table shows each traveler's transit, stay share,
   total, budget and what is left or over. If any traveler is over their personal budget, the top banner
   shows the exact overage (for example `A is ¥1,237 over budget`) — never “Ready to lock” — the lock
   button is disabled, and two computed alternatives appear right under the banner:
   **`Switch stays · Save ¥14,400`** (keep the equal split, move to a cheaper stay) and
   **`Keep the hotel · Change the split`** (keep the stay, split in proportion to budgets; shows each
   traveler's new amount and change, e.g. `A pays ¥25,889 (−¥3,348) · C pays ¥33,003 (+¥3,767)`).
   Clicking either applies it and clears the conflict.
4. **Lock itinerary for this session** — opens a confirmation dialog with the routes, stay, split,
   per-person totals and total. Nothing locks unless you press **Lock this summary**. The page captures
   `scenarioId`, `expectedVersion` and the displayed total before the dialog opens; `finalize_trip`
   re-checks all three and every budget first. If the draft, scenario or total changed while the dialog
   was open, the lock is refused, the latest quote is re-displayed and you are asked to confirm again —
   the amount you approved is always the amount saved. A locked **session itinerary summary** cannot be
   changed on that page and lasts only until reload. **Export .ics** downloads a calendar file;
   **Copy summary** copies text.
5. **Your budget caps & sharing** — under the split table, type each traveler's personal budget cap in the
   inline **Your budget caps** control; the banner, split table, alternatives and lock rule re-check
   instantly (the same caps are used by `website_get_trip_state` / `website_quote_plan` and
   `finalize_trip`). **Reset to sample budgets** puts them back. **Copy result** copies the selected
   plan, per-person shares and budget fit as text; **Share summary** shares (or copies) that text plus a
   link (`?scenario=…&transit=…&stay=…&split=…&budgets=…#planner`) that restores the exact plan and caps.
   The screen always keeps **Sample fares & stay rates (illustrative only)** visible.
6. **Interactive Offline Demo** (right rail) — a clearly separated, scripted walkthrough that needs **no
   key, no model and no network**. It uses the same page functions the assistant calls as tools.
7. **Ask SplitTrip** (right rail) — the real agent network. Expand **⚙ AI model settings**, paste your own
   API key and select **Save and start**. The default is hosted Otari (`https://api.otari.ai/api/v1`,
   model `alibaba/qwen3.8-flash`); pick another provider in the panel or enter any OpenAI-compatible
   HTTPS endpoint and model. Try:
   - “For the Seoul to Gangneung weekend, which train or bus leaves after 17:00 and still beats the Saturday 09:30 deadline?”
   - “For the Tokyo vs Osaka trip, which stay fits three travelers on mixed budgets?”
   - “On the Tokyo vs Osaka trip with Nozomi 205 and Namba River Hotel on the equal split, who is over budget, and what are the two alternatives?”
   - “Apply the conflict-free plan for the Gwangju commute and lock its session itinerary summary.”

Your key stays in this browser and is sent **only** to the model provider you choose. On `localhost`,
`127.0.0.1` and `[::1]` the runtime also keeps a copy in a cookie that other local sites can read, so use
a key with a low spending limit. Afterwards select **Delete setup** under *Advanced settings* and close
the tab.

## Run locally

```shell
# from a checkout of https://github.com/cognizant-ai-labs/agentic-web
node skills/agentify-website/scripts/serve_site.mjs /path/to/splittrip --port 8080
# open http://127.0.0.1:8080/
```

`serve_site.mjs` sends `Access-Control-Allow-Origin: *` on the public agent files
(`agent-manifest.json`, `splittrip.network.json`, `links.json`, `agent-mcp.json`, `.well-known/*`) and
the sandbox-worker CSP. GitHub Pages sends `Access-Control-Allow-Origin: *` on its own, so the live site
works there without a server. For other static hosts, `_headers` (Netlify/Cloudflare Pages format) is
included with the same headers. **Cloudflare Pages** (deployed at https://splittrip-open-agentic.pages.dev/)
answers every probed path with `access-control-allow-origin: *` (manifest, network, links, bridge files and
page), so the cross-origin reads and the bridge frame work there too. Cloudflare Pages' pretty URLs redirect
`/index.html` → `/` and `/bridge/action-bridge.html` → `/bridge/action-bridge` with a 308 on the same origin;
the bridge page resolves its relative `../runtime/action-bridge.js`, `./agent-manifest.json` and
`./bridge-actions.js` after that redirect and answered the live cross-origin `quote_plan` call (verified below).

## Agent network

`agent-manifest.json` publishes network **`splittrip`** (front man `trip_coordinator`). The public
network URL is `https://juicy0923.github.io/splittrip/splittrip`.

| Agent | Role | Tools | Grounded capability |
| --- | --- | --- | --- |
| `trip_coordinator` | Front man: reads page state, collects the visitor's needs, delegates | `website_get_trip_state`, `route_agent`, `stay_agent`, `consensus_agent` | `website_get_trip_state` (read) |
| `route_agent` | Compares routes, fares, departure windows, deadline flags | `website_get_transit_options` | `website_get_transit_options` (read) |
| `stay_agent` | Compares stays, rooms needed, totals, per-person cost, check-in rules | `website_get_stay_options` | `website_get_stay_options` (read) |
| `consensus_agent` | Prices plans, splits costs against budgets, suggests fixes, applies a plan, locks the summary | `website_quote_plan`, `website_select_plan`, `website_finalize_trip` | `website_quote_plan` (read), `website_select_plan` (write), `website_finalize_trip` (**irreversible**) |

Every model call carries only the calling agent's instructions; the runtime enforces per-agent
`website_*` tool lists (toolbox agents are in `splittrip.network.json`). No private context (`sly_data`)
is passed between agents: deny by default.

### Budget as a hard constraint

`js/planner.js` treats each traveler's personal budget as a hard constraint: anyone over budget gets an
`over_budget` issue with severity `conflict` (not a soft warning), so `evaluation.conflicts` includes it and
`canLock` is false. `js/app.js` derives one verdict (`PlannerPage.verdict`) from that evaluation and uses it
for the top status banner, the lock button and the `finalize_trip` check; `website_quote_plan` returns the same
`overBudget`, `overBudgetTravelers`, `conflicts` and `canLock` values. When over budget,
`Planner.buildAlternatives` computes up to two fixes:

- `switch_stay` — same routes and split strategy, cheapest stay that clears every budget (label shows the
  computed saving, e.g. `Switch stays · Save ¥14,400`);
- `change_split` — same routes and stay, the other split strategy when it clears every budget (detail shows
  each traveler's new total and change, e.g. `A pays ¥25,889 (−¥3,348) · C pays ¥33,003 (+¥3,767)`).

`website_finalize_trip` also re-checks `expectedVersion` and the budget, and refuses with the reason and the
alternatives if the plan is stale, conflicted or over budget. The page's own lock button also passes the
captured `scenarioId` and displayed total (`expectedTotal`) from its confirmation dialog, so an approval for
one plan can never lock another.

### Custom budget caps & sharing

- **Your budget caps** — `#budget-customizer` renders an inline number input per traveler (for example
  ¥28,000 / ¥35,000 / ¥45,000 for Tokyo vs Osaka). Typing a new cap calls `App.page.applyBudgets()`,
  bumps the page version, and instantly re-runs `Planner.evaluatePlan` / `buildAlternatives` / `verdict`
  with the visitor's caps (`Planner.travelersWithBudgets`). The banner, split table, lock button,
  `#lock-status`, the budget status line and the agent tools (`website_get_trip_state` reports the caps,
  `website_quote_plan`, `select_plan` and `finalize_trip` use them) all share those caps. Caps are per
  scenario; **Reset to sample budgets** clears them; a locked scenario keeps the caps it locked with and
  refuses changes. Invalid values (negative, non-numeric, unknown traveler) are refused and change nothing.
- **Copy result** (`#copy-result`) writes `Planner.shareText(...)` to the clipboard: the selected plan
  (route + stay + split), total, each traveler's total against their budget cap with left/over, the budget
  check result, alternatives when over budget, and `Sample fares & stay rates (illustrative only)`.
- **Share summary** (`#share-summary`) uses `navigator.share({title, text, url})` when available and
  otherwise copies the text plus the restoring link. The link encodes `scenario`, `transit` (option ids
  joined with `+`), `stay`, `split` and, when custom caps are set, `budgets` (comma-separated, traveler
  order). On load `App.page.applyUrlState()` validates every part and falls back to the clean default for
  anything invalid.
- **Sample note** — `Sample fares & stay rates (illustrative only)` appears in the hero chip, the
  scenario picker, the footer and every shared result (`SplitTripData.SAMPLE_NOTE`).

### Site actions (`site-actions.js` → `js/app.js`)

| Action | Effect | What it does |
| --- | --- | --- |
| `get_trip_state` | `read` | Fresh copy of page state: scenarios, budgets, version, active draft with compact quote, locked summaries, what the site cannot do. |
| `get_transit_options` | `read` | Per leg: every option with times, fare per person, notes and departure-window / deadline flags. |
| `get_stay_options` | `read` | Every stay with nights, rooms needed, total, per-person cost, check-in hours, self check-in, distance and perks. |
| `quote_plan` | `read` | Full plan evaluation: connections, deadline, stay city/check-in fit, cost split vs. budgets (using the visitor's custom caps when set), conflicts (an over-budget traveler is a conflict), `overBudget`, `canLock`, the two concrete budget alternatives (`switch_stay`, `change_split`), up to 3 other conflict-free suggestions, page version. |
| `select_plan` | `write` | Applies a plan to the page draft (same as clicking the radios), increments the version, returns the new quote with `overBudget`, `canLock` and `alternatives`. Undoable on the page; refuses a locked scenario. |
| `finalize_trip` | `irreversible` | Locks the active scenario's session itinerary summary with a reference (`ST-XXXXXX`). Requires `expectedVersion` to match the page version and a conflict-free plan with every traveler within budget (optionally `scenarioId` must match too); it re-checks all of them before locking. The browser shows a confirmation dialog first; declining changes nothing. |

The rules live in one place — `js/planner.js` — and both the page's own controls and the
`website_*` tools call the same `App.page` methods.

### Read-only cross-site quote bridge (`quote_plan`)

SplitTrip's action bridge shares **one read-only action with other agent sites**: `quote_plan`.
Nothing else is exposed — `select_plan`, `finalize_trip`, `get_trip_state`, the current tab's draft,
its locks and any payment are **never** reachable through the bridge.

**Files**

- `bridge/action-bridge.html` — the frame another agent site loads (served by `runtime/action-bridge.js`).
- `bridge/agent-manifest.json` — names the `splittrip` network and loads `./bridge-actions.js`.
- `bridge/bridge-actions.js` — registers exactly one `quote_plan` definition (`effect: "read"`,
  `availability: "bridge"`, `callerOrigins`). It imports only the pure `js/planner.js` and
  `js/splittrip-data.js` — never `js/app.js`, `site-actions.js` or `site.js`. The bridge frame therefore
  loads none of the page code (verified: 0 page requests during a bridge session).
- `agent-manifest.json` → `actions.bridge: "./bridge/action-bridge.html"`,
  `actions.bridgeTools: ["quote_plan"]`; `actions.agentTools` stays the six page tools.

**Caller origins (`callerOrigins`)**

```js
static CALLER_ORIGINS = [
  "https://juicy0923.github.io",   // live SplitTrip origin (and any same-account GitHub Pages site shares this origin)
  "http://127.0.0.1:8089",         // local cross-origin test caller
  "http://127.0.0.1:8088",         // local SplitTrip server
];
```

Exact origins only — no `"*"`. A site on a **separate HTTPS origin** (a genuinely cross-site partner)
must have its origin added to `CALLER_ORIGINS` in `bridge/bridge-actions.js` and the site re-deployed.
Note that the live demo and any other GitHub Pages site under the same `juicy0923` account share the
origin `https://juicy0923.github.io` (same-origin, not cross-origin); a separate HTTPS host is required
for a truly cross-origin partner — one is now live as the Cloudflare Pages deployment below. An origin that is not listed receives an empty catalog and every
execute call is refused with `Action is not exposed to this caller.`

#### Live cross-origin caller (verified 2026-12-19)

SplitTrip is now deployed a second time on **Cloudflare Pages**: `https://splittrip-open-agentic.pages.dev/`
(direct upload of the v3 files at commit `2bd0907`; `bridge/action-bridge.html` is reachable there, and
`CALLER_ORIGINS` already lists `https://juicy0923.github.io`, so no code change was needed). The live
AgentLens inspector at `https://juicy0923.github.io/agentlens/` (v3, commit `21b54fb`) probed that origin
and called its read-only bridge across the two HTTPS origins in headless Chrome:

- Probe: `https://juicy0923.github.io` → `https://splittrip-open-agentic.pages.dev/` → **100/100 (A+)**, 0 errors,
  0 warnings, 0 unverified, `Manifest · Readable`, `Network · Readable`, `Peer call · Not tested`, bridge URL
  resolved to `https://splittrip-open-agentic.pages.dev/bridge/action-bridge.html`.
- `quote_plan` `{scenarioId: "tokyo_osaka_split", transitId: "nozomi_205", stayId: "namba_river_hotel", splitMode: "equal"}`
  → **`Bridge call · Verified (quote_plan)`** + **`Plan · Over budget`** (`A is ¥1,237 over budget`;
  alternatives `Switch stays · Save ¥14,400` · `Keep the hotel · Change the split`), `execution_status: succeeded`.
- Re-query with the alternative `stayId: "shinsekai_guesthouse"` → **`Plan · Ready to lock`** (`canLock: true · total ¥73,310`).
- Static score stayed **100** after both calls, the security log stayed empty, the bridge iframe was removed,
  and the exported JSON report carries `caller_origin: https://juicy0923.github.io`,
  `target_origin: https://splittrip-open-agentic.pages.dev`, `action: quote_plan`, `execution_status: succeeded`,
  `business_result.label: Plan · Ready to lock`, 17 checks and no secret patterns. 28/28 assertions passed;
  see the challenge submission package (`agentlens-submission/V3_VERIFICATION.md`, screenshots `11-…`, `12-…`).

**Input (strictly 4 fields, `additionalProperties: false`, all required)**

| Field | Type | Notes |
| --- | --- | --- |
| `scenarioId` | string enum | `gangneung_weekend`, `tokyo_osaka_split`, `gwangju_wonju_commute` |
| `transitId` | string (1–200) | One transit option id for the scenario's leg (e.g. `nozomi_205`). For the two-leg commute, join one option id per leg in leg order with `+` (e.g. `ktx_501+ktx_709`). |
| `stayId` | string enum | A stay id from the dataset (e.g. `namba_river_hotel`) |
| `splitMode` | string enum | `equal` or `budget_weighted` |

Input example:

```json
{
  "scenarioId": "tokyo_osaka_split",
  "transitId": "nozomi_205",
  "stayId": "namba_river_hotel",
  "splitMode": "equal"
}
```

**Response JSON**

```json
{
  "ok": true,
  "scenarioId": "tokyo_osaka_split",
  "transitId": "nozomi_205",
  "stayId": "namba_river_hotel",
  "splitMode": "equal",
  "overBudget": true,
  "canLock": false,
  "verdict": {
    "state": "over_budget",
    "headline": "A is ¥1,237 over budget",
    "detail": " · Personal budget is a hard limit · Arrives 13 h 21 min before the deadline · Total ¥87,710",
    "canLock": false
  },
  "grandTotal": 87710,
  "grandTotalLabel": "¥87,710",
  "overBudgetTravelers": [
    { "travelerId": "t1", "label": "Traveler A", "name": "A", "budgetLabel": "¥28,000", "totalLabel": "¥29,237", "overBy": 1237, "overByLabel": "¥1,237", "text": "A is ¥1,237 over budget" }
  ],
  "perPerson": [
    { "travelerId": "t1", "label": "Traveler A", "name": "A", "budget": 28000, "budgetLabel": "¥28,000", "transit": 14170, "transitLabel": "¥14,170", "stayShare": 15067, "stayShareLabel": "¥15,067", "total": 29237, "totalLabel": "¥29,237", "remaining": -1237, "remainingLabel": "¥1,237 over budget", "overBudget": true, "overBy": 1237, "overByLabel": "¥1,237" }
  ],
  "alternatives": [
    { "id": "switch_stay", "label": "Switch stays · Save ¥14,400", "stayId": "shinsekai_guesthouse", "save": 14400, "grandTotalLabel": "¥73,310", "args": { "transitOptionIds": ["nozomi_205"], "stayId": "shinsekai_guesthouse", "splitStrategy": "equal" }, "perPerson": [/* … */], "detail": "…" },
    { "id": "change_split", "label": "Keep the hotel · Change the split", "stayId": "namba_river_hotel", "save": 0, "grandTotalLabel": "¥87,710", "args": { "transitOptionIds": ["nozomi_205"], "stayId": "namba_river_hotel", "splitStrategy": "budget_weighted" }, "perPerson": [/* … */], "detail": "…" }
  ]
}
```

(`perPerson` above is abbreviated for space; the real response contains one full row per traveler. On
invalid input the same keys are returned with `ok: false`, `canLock: false`, empty arrays and a `reason`
string. The bridge uses the dataset's sample budgets — the visitor's page-only custom caps are not part of
the bridge input.)

**How a caller uses it (protocol `nsdeploy-actions-v1`)**

1. The caller page creates a hidden iframe (`sandbox="allow-scripts allow-same-origin"`) pointing at
   `<site>/bridge/action-bridge.html`.
2. The bridge posts `{ protocol: "nsdeploy-actions-v1", type: "ready" }` to its parent every 250 ms.
3. The caller answers with `{ protocol, type: "connect" }` and a `MessageChannel` port. The bridge checks
   `event.origin` against each action's `callerOrigins` and keeps only what that exact origin may call.
4. Over the port the caller sends `{ id, type: "catalog" }` → `[{ name: "quote_plan", effect: "read", inputSchema, … }]`,
   then `{ id, type: "execute", name: "quote_plan", args: { …4 fields… }, requestId: "<unique>" }` → the
   response JSON above. Extra fields are rejected by the runtime's schema validation (`Unexpected arguments.lock.`).

**Reproduce locally**

```shell
# 1) SplitTrip on 127.0.0.1:8088 (one of the listed caller origins too)
node /path/to/agentic-web/skills/agentify-website/scripts/serve_site.mjs /path/to/splittrip --host 127.0.0.1 --port 8088
# 2) Any test page on 127.0.0.1:8089 (allowed) or 127.0.0.1:8090 (not allowed), e.g. scratch_splittrip/bridge_test/caller_server.mjs
node /path/to/caller_server.mjs 8089
# open http://127.0.0.1:8089/caller.html?bridge=http://127.0.0.1:8088/bridge/action-bridge.html
```

The automated check (`scratch_splittrip/verify_v3_ui.mjs`) does the same in headless Chrome: the 8089
caller gets the 1-action catalog, the over-budget quote (¥87,710, `A is ¥1,237 over budget`), Switch stays
(¥73,310, `canLock: true`), the weighted split (A ¥25,889 / C ¥33,003), the two-leg commute (₩115,700),
rejects an extra `lock` field, and is refused for `select_plan` / `finalize_trip` / the read tools; the 8090
caller gets an empty catalog and `Action is not exposed to this caller.`

**Reproduce live (GitHub Pages)**

1. After pushing, the bridge is at `https://juicy0923.github.io/splittrip/bridge/action-bridge.html`.
2. A caller page served from one of the listed origins — for example the same local test caller at
   `http://127.0.0.1:8089/caller.html?bridge=https://juicy0923.github.io/splittrip/bridge/action-bridge.html`
   — can frame the live bridge (an http page may embed an https frame) and run catalog + `quote_plan`.
3. A companion site on another HTTPS origin needs its origin added to `CALLER_ORIGINS`, committed and pushed
   (or uploaded again on that host). `https://juicy0923.github.io` is listed, so the live AgentLens site
   (`https://juicy0923.github.io/agentlens/`) calls the Cloudflare Pages bridge
   `https://splittrip-open-agentic.pages.dev/bridge/action-bridge.html` cross-origin (verified 2026-12-19, see above).

### Human-in-the-loop

`website_finalize_trip` is declared `effect: "irreversible"`. The runtime opens an action-confirm callback;
`site.js` replaces it with SplitTrip's own dialog (title, plain sentence, readable details, exact call under
*Technical details*, **Lock this summary** / **Don't lock it**). Escape or the decline button resolves to
"no" and nothing is locked. The page's own lock button opens the same dialog and snapshots `scenarioId`,
`expectedVersion` and the displayed total before it opens; approving after the scenario, draft or total
changed is refused, the latest quote is re-displayed and the visitor must confirm again. Locking is
irreversible on the page: a locked scenario freezes its radios and budget caps and refuses further
`select_plan` / `finalize_trip` calls.

### Security, privacy and model policy

- **BYOK.** The visitor's key stays in the browser and goes only to the selected model provider. It is
  never placed in URLs, prompts, tool arguments, traces, analytics or site files.
- **Content-Security-Policy** (meta tag in `index.html`): `default-src 'self'`; scripts only from this
  site (`script-src 'self' blob:` for the runtime's worker); no objects; frames limited to this origin;
  `connect-src 'self' https:` so the visitor's own HTTPS model endpoint works. No third-party scripts,
  fonts, images or analytics are loaded.
- **No personal data.** The sample dataset holds none; traveler labels are “Traveler A/B/C”.
- **Read-only bridge boundary.** Only `quote_plan` is registered in `bridge/bridge-actions.js`; it is
  `effect: "read"`, `availability: "bridge"`, limited to the four input fields and the exact
  `callerOrigins`. It imports only the pure planner and dataset. Write, lock and page-state actions are
  never exposed to another origin, and a non-listed origin gets an empty catalog.
- **No server.** Everything is static; there is no backend, database or account.

## Verification (v3)

- **Node regression tests** (`scratch_splittrip/smoke/`): `test_v3_final.mjs` **ALL PASS (186 checks)** —
  manual-lock `scenarioId` + `expectedVersion` + total snapshot and the ¥73,310 → ¥87,710 refusal, the three
  validated planner cases, custom budget cap recalculation, Copy result / Share summary / URL restore, and
  the read-only `quote_plan` bridge (single action, four-field schema, response shape, write lock-out,
  manifests, static wording). `test_v2_hard_budget.mjs` **ALL PASS** and `test_ops.mjs` 19/19.
- **Headless Chrome UI + bridge test** (`scratch_splittrip/verify_v3_ui.mjs`): **ALL PASS (67 checks)** —
  budget inputs type-and-recalculate with focus kept, reset, Copy result / Share summary, shared URL restore,
  the real dialog stale-approval refusal (toast names ¥87,710 and the overage), the 8089 allowed-origin
  bridge catalog/quote/refusals with zero page-code requests, the 8090 non-listed origin refused, and a
  390×844 mobile pass with no horizontal overflow. Screenshots `v3-01` … `v3-03`.
- **`build_network.mjs --check`**: OK, all generated files up to date (bridge manifest loads
  `bridge-actions.js`; 0 warnings/errors).
- **Official conformance**: local full check `Result: PASS`; live `--files-only` `PASS 22 / WARN 0 / FAIL 0`;
  live full page check `Result: PASS`; and on the Cloudflare Pages origin
  (`https://splittrip-open-agentic.pages.dev/`) `--files-only` **PASS 22 / WARN 0 / FAIL 0** and the full page
  check `Result: PASS` (the logs are kept in the challenge submission package).

## Conformance (official checker)

Checked with [`cognizant-ai-labs/agentic-web`](https://github.com/cognizant-ai-labs/agentic-web)
`conformance/check_site.mjs` (Chrome/159.0.8154.112).

- **Local** (`http://127.0.0.1:8088/ --local-site`): `Result: PASS` — P1 page.runs, P3 page.grounded,
  P4 page.asks, P5 page.partner, P6 page.key PASS; P2 page.model INFO (real model request skipped because
  `CONFORMANCE_OTARI_API_KEY` was not set); all file checks (S1, M1–M5, L1, N1–N12, F1, R1) PASS.
- **Live — GitHub Pages** (`https://juicy0923.github.io/splittrip/`): files-only **PASS 22 / WARN 0 / FAIL 0**;
  full page check `Result: PASS` (P1, P3–P6 PASS; P2 INFO without a provider key).
- **Live — Cloudflare Pages** (`https://splittrip-open-agentic.pages.dev/`, 2026-12-19): files-only
  **PASS 22 / WARN 0 / FAIL 0**; full page check `Result: PASS` (P1, P3–P6 PASS; P2 INFO without a provider key).

With a real provider key set in `CONFORMANCE_OTARI_API_KEY` the same command also makes the one real
model request (`P2 page.model`).

```shell
node conformance/check_site.mjs https://juicy0923.github.io/splittrip/
```

## Files

- `index.html` — hero, scenario picker, planner panels, inline budget caps, share/copy controls, assistant mount, offline demo, how-it-works.
- `styles.css` — responsive layout, navy palette, budget customizer and share controls, the runtime's `--ns-*` theming.
- `js/splittrip-data.js` — the sample dataset (3 scenarios, routes, stays, budgets) and `SAMPLE_NOTE`.
- `js/planner.js` — pure planning engine: time/deadline checks, stay fit, split math with optional custom budget caps (`travelersWithBudgets`), hard personal-budget conflicts, two budget alternatives (`buildAlternatives`), suggestions, `verdict`, `shareText`, .ics.
- `js/app.js` — page controller (`App.page`): rendering, operations, custom budget caps (`applyBudgets`, `resetBudgets`), sharing (`resultText`, `shareUrl`, `copyResult`, `shareSummary`, `applyUrlState`), manual lock snapshot, guided offline demo.
- `site.js` — boots the browser runtime and supplies the confirmation dialog (passes `scenarioId` / `expectedTotal` to the page's lock check).
- `site-actions.js` — registers the six `website_*` actions.
- `splittrip.hocon` — source of truth for the agent network (built to `splittrip.network.json`).
- `splittrip.network.json`, `agent-mcp.json`, `.well-known/nsdeploy*.json`, `bridge/action-bridge.html`, `bridge/agent-manifest.json` — generated by `build_network.mjs`; do not edit by hand.
- `bridge/bridge-actions.js` — hand-written: the one read-only `quote_plan` action shared through the bridge, its 4-field schema and `callerOrigins`.
- `agent-manifest.json`, `links.json` — public agent files.
- `runtime/` — the browser runtime copied unchanged from the `agentify-website` skill (Apache-2.0, see `runtime/LICENSE.txt`).
- `_headers`, `.nojekyll` — static hosting helpers.
- `README.md`, `LICENSE` (MIT).

## Limits

- Static sample demo: no real booking, payment, cancellation, inventory or messaging.
- State is per page load; reloading clears locks and drafts (a shared URL restores the plan and custom budget caps, not a lock).
- The browser calls the LLM provider directly, so the provider must allow CORS (Otari, OpenAI, OpenRouter, Anthropic, Gemini and others do; see the agentify-website provider notes).
- Only actions marked `irreversible` ask first. `select_plan` is a reversible page write that runs without a dialog, by design; the spec asks the runtime to show writes too, and the confirmation gap is covered here because the plan lock is irreversible and asks.
- A visitor-chosen custom model endpoint must be HTTPS (the page's CSP limits network calls to HTTPS).
- `manifest.peer_policy` denies partner sites and MCP servers; SplitTrip's page agent calls no other site. The separate read-only action bridge is opt-in by exact `callerOrigins` and shares only `quote_plan`. Cross-origin use is live: AgentLens (`https://juicy0923.github.io/agentlens/`) calls the Cloudflare Pages deployment (`https://splittrip-open-agentic.pages.dev/`), whose origin is different from AgentLens's. A further partner on another HTTPS origin still needs its origin added to `CALLER_ORIGINS` in `bridge/bridge-actions.js`.
