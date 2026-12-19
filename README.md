# SplitTrip — Open Agentic Group Trip Planner

**Live site:** https://juicy0923.github.io/splittrip/
**Repository:** https://github.com/juicy0923/splittrip
**Submission for:** Open Agentic Web Challenge ($13,000) — Stage 1 / MVP Profile 0.2 & 0.3

SplitTrip is a static, dependency-free website for planning group trips. It compares routes and stays for
three built-in trip scenarios, splits shared costs against every traveler's own budget, explains time
and money conflicts, suggests conflict-free alternatives, and **locks a session itinerary summary only after
the visitor explicitly confirms**. Each traveler's personal budget is a **hard constraint**: if anyone is
over budget, the top status banner names the overage, the lock button is disabled and
`website_finalize_trip` refuses to lock.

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

Open https://juicy0923.github.io/splittrip/ in a modern browser (or serve it locally as shown below).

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
   per-person totals and total. Nothing locks unless you press **Lock this summary**. The page re-checks
   the version and every budget first. A locked **session itinerary summary** cannot be changed on that
   page and lasts only until reload. **Export .ics** downloads a calendar file; **Copy summary** copies text.
5. **Interactive Offline Demo** (right rail) — a clearly separated, scripted walkthrough that needs **no
   key, no model and no network**. It uses the same page functions the assistant calls as tools.
6. **Ask SplitTrip** (right rail) — the real agent network. Expand **⚙ AI model settings**, paste your own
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
included with the same headers.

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
alternatives if the plan is stale, conflicted or over budget.

### Site actions (`site-actions.js` → `js/app.js`)

| Action | Effect | What it does |
| --- | --- | --- |
| `get_trip_state` | `read` | Fresh copy of page state: scenarios, budgets, version, active draft with compact quote, locked summaries, what the site cannot do. |
| `get_transit_options` | `read` | Per leg: every option with times, fare per person, notes and departure-window / deadline flags. |
| `get_stay_options` | `read` | Every stay with nights, rooms needed, total, per-person cost, check-in hours, self check-in, distance and perks. |
| `quote_plan` | `read` | Full plan evaluation: connections, deadline, stay city/check-in fit, cost split vs. budgets, conflicts (an over-budget traveler is a conflict), `overBudget`, `canLock`, the two concrete budget alternatives (`switch_stay`, `change_split`), up to 3 other conflict-free suggestions, page version. |
| `select_plan` | `write` | Applies a plan to the page draft (same as clicking the radios), increments the version, returns the new quote with `overBudget`, `canLock` and `alternatives`. Undoable on the page; refuses a locked scenario. |
| `finalize_trip` | `irreversible` | Locks the active scenario's session itinerary summary with a reference (`ST-XXXXXX`). Requires `expectedVersion` to match the page version and a conflict-free plan with every traveler within budget; it re-checks both before locking. The browser shows a confirmation dialog first; declining changes nothing. |

The rules live in one place — `js/planner.js` — and both the page's own controls and the
`website_*` tools call the same `App.page` methods.

### Human-in-the-loop

`website_finalize_trip` is declared `effect: "irreversible"`. The runtime opens an action-confirm callback;
`site.js` replaces it with SplitTrip's own dialog (title, plain sentence, readable details, exact call under
*Technical details*, **Lock this summary** / **Don't lock it**). Escape or the decline button resolves to
"no" and nothing is locked. The page's own lock button opens the same dialog. Locking is irreversible on
the page: a locked scenario freezes its radios and refuses further `select_plan` / `finalize_trip` calls.

### Security, privacy and model policy

- **BYOK.** The visitor's key stays in the browser and goes only to the selected model provider. It is
  never placed in URLs, prompts, tool arguments, traces, analytics or site files.
- **Content-Security-Policy** (meta tag in `index.html`): `default-src 'self'`; scripts only from this
  site (`script-src 'self' blob:` for the runtime's worker); no objects; frames limited to this origin;
  `connect-src 'self' https:` so the visitor's own HTTPS model endpoint works. No third-party scripts,
  fonts, images or analytics are loaded.
- **No personal data.** The sample dataset holds none; traveler labels are “Traveler A/B/C”.
- **No server.** Everything is static; there is no backend, database or account.

## Conformance (official checker)

Checked with [`cognizant-ai-labs/agentic-web`](https://github.com/cognizant-ai-labs/agentic-web)
`conformance/check_site.mjs` (Chrome/159.0.8154.112).

- **Local** (`http://127.0.0.1:8088/ --local-site`): `Result: PASS` — P1 page.runs, P3 page.grounded,
  P4 page.asks, P5 page.partner, P6 page.key PASS; P2 page.model INFO (real model request skipped because
  `CONFORMANCE_OTARI_API_KEY` was not set); all file checks (S1, M1–M5, L1, N1–N12, F1, R1) PASS.
- **Live** (`https://juicy0923.github.io/splittrip/`): run the same command after the repository is pushed and
  GitHub Pages is enabled; the live result line is kept in the challenge submission package.

With a real provider key set in `CONFORMANCE_OTARI_API_KEY` the same command also makes the one real
model request (`P2 page.model`).

```shell
node conformance/check_site.mjs https://juicy0923.github.io/splittrip/
```

## Files

- `index.html` — hero, scenario picker, planner panels, assistant mount, offline demo, how-it-works.
- `styles.css` — responsive layout, palette and the runtime's `--ns-*` theming.
- `js/splittrip-data.js` — the sample dataset (3 scenarios, routes, stays, budgets).
- `js/planner.js` — pure planning engine: time/deadline checks, stay fit, split math, suggestions, .ics.
- `js/app.js` — page controller (`App.page`): rendering, operations, guided offline demo.
- `site.js` — boots the browser runtime and supplies the confirmation dialog.
- `site-actions.js` — registers the six `website_*` actions.
- `splittrip.hocon` — source of truth for the agent network (built to `splittrip.network.json`).
- `splittrip.network.json`, `agent-mcp.json`, `.well-known/nsdeploy*.json`, `bridge/*` — generated by
  `build_network.mjs`; do not edit by hand.
- `agent-manifest.json`, `links.json` — public agent files.
- `runtime/` — the browser runtime copied unchanged from the `agentify-website` skill (Apache-2.0, see
  `runtime/LICENSE.txt`).
- `_headers`, `.nojekyll` — static hosting helpers.
- `README.md`, `LICENSE` (MIT).

## Limits

- Static sample demo: no real booking, payment, cancellation, inventory or messaging.
- State is per page load; reloading clears locks and drafts.
- The browser calls the LLM provider directly, so the provider must allow CORS (Otari, OpenAI,
  OpenRouter, Anthropic, Gemini and others do; see the agentify-website provider notes).
- Only actions marked `irreversible` ask first. `select_plan` is a reversible page write that runs
  without a dialog, by design; the spec asks the runtime to show writes too, and the confirmation gap is
  covered here because the plan lock is irreversible and asks.
- A visitor-chosen custom model endpoint must be HTTPS (the page's CSP limits network calls to HTTPS).
- `manifest.peer_policy` denies partner sites and MCP servers; SplitTrip calls no other site.
