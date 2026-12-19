// SplitTrip's page controller. index.html loads this module.
//
// App.page is the running page. The assistant's site actions (site-actions.js) and its
// confirmation dialog (site.js) use this same object, so the assistant and the page's
// own buttons share one dataset, one draft and one set of checks.

import { SplitTripData } from "./splittrip-data.js";
import { Planner } from "./planner.js";

const INITIAL_SCENARIO = "gangneung_weekend";

/** Create a DOM element with optional class, text and attributes. */
function el(doc, tag, options = {}, children = []) {
  const node = doc.createElement(tag);
  if (options.className) {
    node.className = options.className;
  }
  if (options.text !== undefined && options.text !== null) {
    node.textContent = String(options.text);
  }
  if (options.attrs) {
    for (const [key, value] of Object.entries(options.attrs)) {
      if (value === false || value === null || value === undefined) {
        continue;
      }
      node.setAttribute(key, value === true ? "" : String(value));
    }
  }
  for (const child of Array.isArray(children) ? children : [children]) {
    if (child === null || child === undefined) {
      continue;
    }
    node.append(child);
  }
  return node;
}

/** The running SplitTrip planner page. */
export class PlannerPage {
  /**
   * @param {Document} doc the page's document
   */
  constructor(doc) {
    this.doc = doc;
    this.locked = {};
    this.drafts = {};
    // Per-traveler budget caps the visitor typed on the sample trip screen, per scenario:
    // { scenarioId: { travelerId: number } }. Missing entries use the sample budget.
    this.customBudgets = {};
    this.budgetUi = null;
    for (const scenario of SplitTripData.SCENARIOS) {
      this.drafts[scenario.id] = Planner.defaultDraft(scenario.id);
    }
    this.activeScenarioId = INITIAL_SCENARIO;
    this.version = 1;
    this.toastText = "";
    this.demoRun = null;
  }

  /** Attach handlers and paint the first view. */
  start() {
    this.lockButton = this.doc.getElementById("lock-button");
    this.exportButton = this.doc.getElementById("export-ics");
    this.copyButton = this.doc.getElementById("copy-summary");
    this.copyResultButton = this.doc.getElementById("copy-result");
    this.shareButton = this.doc.getElementById("share-summary");
    this.toastNode = this.doc.getElementById("planner-toast");
    this.demoRunButton = this.doc.getElementById("demo-run");
    this.demoStopButton = this.doc.getElementById("demo-stop");
    this.demoCaption = this.doc.getElementById("demo-caption");
    this.demoSteps = this.doc.getElementById("demo-steps");
    if (this.lockButton) {
      this.lockButton.addEventListener("click", () => this.requestLock());
    }
    if (this.exportButton) {
      this.exportButton.addEventListener("click", () => this.downloadIcs());
    }
    if (this.copyButton) {
      this.copyButton.addEventListener("click", () => this.copySummary());
    }
    if (this.copyResultButton) {
      this.copyResultButton.addEventListener("click", () => this.copyResult());
    }
    if (this.shareButton) {
      this.shareButton.addEventListener("click", () => this.shareSummary());
    }
    if (this.demoRunButton) {
      this.demoRunButton.addEventListener("click", () => this.runGuidedDemo());
    }
    if (this.demoStopButton) {
      this.demoStopButton.addEventListener("click", () => this.stopGuidedDemo("Guided demo stopped. The page is still yours to use."));
    }
    this.applyUrlState();
    this.render();
  }

  /** Today's local date as YYYY-MM-DD, the one place the page reads the clock. */
  static today() {
    if (PlannerPage.fixedToday) {
      return PlannerPage.fixedToday;
    }
    const now = new Date();
    const pad = (value) => String(value).padStart(2, "0");
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  }

  /** The scenario object for the active scenario. */
  activeScenario() {
    return Planner.scenario(this.activeScenarioId);
  }

  /** A copy of one scenario's draft. A locked scenario keeps its locked choices. */
  draftFor(scenarioId) {
    const lockedRecord = this.locked[scenarioId];
    if (lockedRecord) {
      return {
        transitOptionIds: lockedRecord.transitOptionIds.slice(),
        stayId: lockedRecord.stayId,
        splitStrategy: lockedRecord.splitStrategy,
      };
    }
    const draft = this.drafts[scenarioId];
    return {
      transitOptionIds: draft.transitOptionIds.slice(),
      stayId: draft.stayId,
      splitStrategy: draft.splitStrategy,
    };
  }

  /** Evaluate one scenario's current draft, using its effective budget caps. */
  evaluationFor(scenarioId) {
    const draft = this.draftFor(scenarioId);
    return Planner.evaluatePlan(scenarioId, draft.transitOptionIds, draft.stayId, draft.splitStrategy, this.budgetsFor(scenarioId));
  }

  /**
   * Effective personal budget caps for one scenario: { travelerId: number }.
   * Custom caps typed on the page override the sample budget for that traveler. A locked
   * scenario keeps the caps it was locked with.
   */
  budgetsFor(scenarioId) {
    const scenario = Planner.scenario(scenarioId);
    const out = {};
    if (!scenario) {
      return out;
    }
    const lockedRecord = this.locked[scenarioId];
    if (lockedRecord && lockedRecord.budgets) {
      return { ...lockedRecord.budgets };
    }
    const overrides = this.customBudgets[scenarioId] || {};
    for (const traveler of scenario.travelers) {
      out[traveler.id] = Object.hasOwn(overrides, traveler.id) ? overrides[traveler.id] : traveler.budgetPerPerson;
    }
    return out;
  }

  /** Whether one scenario uses any custom budget cap. */
  hasCustomBudgets(scenarioId) {
    const scenario = Planner.scenario(scenarioId);
    if (!scenario) {
      return false;
    }
    const caps = this.budgetsFor(scenarioId);
    return scenario.travelers.some((traveler) => caps[traveler.id] !== traveler.budgetPerPerson);
  }

  /** The effective budget caps as plain rows for state, tools and the page. */
  budgetRows(scenarioId) {
    const scenario = Planner.scenario(scenarioId);
    if (!scenario) {
      return [];
    }
    const caps = this.budgetsFor(scenarioId);
    return scenario.travelers.map((traveler) => ({
      travelerId: traveler.id,
      label: traveler.label,
      name: Planner.shortLabel(traveler.label),
      budgetPerPerson: caps[traveler.id],
      budgetLabel: Planner.money(caps[traveler.id], scenario),
      sampleBudgetPerPerson: traveler.budgetPerPerson,
      sampleBudgetLabel: Planner.money(traveler.budgetPerPerson, scenario),
      custom: caps[traveler.id] !== traveler.budgetPerPerson,
    }));
  }

  /** Raise the page version after any visible change. */
  touch() {
    this.version += 1;
  }

  // ---------------------------------------------------------------- operations
  // Every method below returns plain JSON. Refusals return {ok:false, reason} and
  // change nothing. They are shared by the page's own controls and the website_* tools.

  /**
   * Return a fresh copy of the page state.
   *
   * @return {Object} the state as plain JSON data
   */
  readState() {
    const scenario = this.activeScenario();
    const draft = this.draftFor(this.activeScenarioId);
    const evaluation = this.evaluationFor(this.activeScenarioId);
    const today = PlannerPage.today();
    const lockedList = Object.entries(this.locked).map(([scenarioId, record]) => ({
      scenarioId,
      ref: record.ref,
      lockedAt: record.lockedAt,
      summary: record.summaryText,
    }));
    return {
      app: "SplitTrip — Open Agentic Group Trip Planner",
      version: this.version,
      today,
      todayLabel: Planner.dayLabel(today),
      dataNote: SplitTripData.DATA_NOTE,
      splitStrategies: SplitTripData.SPLIT_STRATEGIES.map((id) => ({ id, label: SplitTripData.STRATEGY_LABELS[id] })),
      scenarios: Planner.scenarioSummaries().map((summary) => {
        const summaryScenario = Planner.scenario(summary.id);
        const caps = this.budgetsFor(summary.id);
        return {
          ...summary,
          travelers: summary.travelers.map((traveler) => ({
            ...traveler,
            budgetPerPerson: caps[traveler.id],
            budgetPerPersonLabel: Planner.money(caps[traveler.id], summaryScenario),
            sampleBudgetPerPerson: traveler.budgetPerPerson,
            customBudget: caps[traveler.id] !== traveler.budgetPerPerson,
          })),
          customBudgets: this.hasCustomBudgets(summary.id),
        };
      }),
      activeScenarioId: this.activeScenarioId,
      activeDraft: {
        scenarioId: this.activeScenarioId,
        transitOptionIds: draft.transitOptionIds,
        stayId: draft.stayId,
        splitStrategy: draft.splitStrategy,
        splitStrategyLabel: SplitTripData.STRATEGY_LABELS[draft.splitStrategy],
        budgets: this.budgetRows(this.activeScenarioId),
        customBudgets: this.hasCustomBudgets(this.activeScenarioId),
        locked: Boolean(this.locked[this.activeScenarioId]),
        quote: PlannerPage.compactQuote(evaluation),
      },
      locked: lockedList,
      pageFacts: {
        about:
          "SplitTrip compares sample transit routes and stays for three built-in group-trip scenarios, splits costs against every traveler's budget, explains conflicts, and locks a session itinerary summary after the visitor confirms.",
        budgetRule:
          "Every traveler's personal budget is a hard constraint. The visitor can type custom budget caps per traveler on the page; website_get_trip_state, website_quote_plan, the top status banner, the lock button and website_finalize_trip all use those caps and that same verdict. A plan with anyone over budget cannot be locked.",
        cannot:
          "SplitTrip is a static demo: it cannot book, pay for, cancel or change real tickets or rooms, does not show live inventory, cannot email or message travelers, and stores nothing on a server. Locks and the page state last only until the page is reloaded.",
        export: "The page exports the current plan as an .ics calendar file, copies a text summary, and shares the per-person result as text or a link that restores the plan and custom budget caps.",
        privacy:
          "The visitor's LLM API key stays in this browser and is sent only to the model provider the visitor picks. The sample dataset holds no personal data.",
      },
    };
  }

  /** A compact, model-friendly quote summary. */
  static compactQuote(evaluation) {
    if (!evaluation || !evaluation.ok) {
      return { ok: false, reason: evaluation ? evaluation.reason : "No plan evaluated." };
    }
    return {
      ok: true,
      title: evaluation.title,
      currency: evaluation.currency,
      routes: evaluation.legs.map((leg) => ({
        legId: leg.legId,
        optionId: leg.id,
        label: leg.label,
        from: leg.from,
        departs: leg.departsLabel,
        to: leg.to,
        arrives: leg.arrivesLabel,
        pricePerPerson: leg.pricePerPerson,
        priceLabel: leg.priceLabel,
      })),
      connections: evaluation.connections,
      deadline: evaluation.deadline,
      stay: {
        id: evaluation.stay.id,
        name: evaluation.stay.name,
        city: evaluation.stay.city,
        nights: evaluation.stay.nights,
        roomsNeeded: evaluation.stay.roomsNeeded,
        total: evaluation.stay.total,
        totalLabel: evaluation.stay.totalLabel,
        checkInPolicy: evaluation.stay.checkInPolicy,
      },
      costs: evaluation.costs,
      splitStrategy: evaluation.splitStrategy,
      splitStrategyLabel: evaluation.splitStrategyLabel,
      split: evaluation.split.map((row) => ({
        label: row.label,
        name: row.name,
        budgetLabel: row.budgetLabel,
        transitLabel: row.transitLabel,
        stayShareLabel: row.stayShareLabel,
        totalLabel: row.totalLabel,
        remainingLabel: row.remainingLabel,
        overBudget: row.overBudget,
        overBy: row.overBy,
        overByLabel: row.overByLabel,
      })),
      issues: evaluation.issues.map((issue) => ({ severity: issue.severity, code: issue.code, message: issue.message })),
      overBudget: evaluation.overBudget,
      overBudgetRows: evaluation.overBudgetRows,
      budgetCaps: evaluation.budgetCaps,
      customBudgets: evaluation.customBudgets,
      conflictCount: evaluation.conflicts.length,
      warningCount: evaluation.warnings.length,
      canLock: evaluation.canLock,
    };
  }

  /**
   * The one status verdict that the banner, the lock button, finalize_trip and the
   * read-only quote bridge share. Delegates to the pure Planner.verdict so the bridge
   * frame never imports this page module.
   *
   * @param {Object} evaluation result of Planner.evaluatePlan
   * @return {Object} {state, headline, detail, canLock}
   */
  static verdict(evaluation) {
    return Planner.verdict(evaluation);
  }

  /**
   * Read a scenario's transit options (route agent's grounded tool).
   *
   * @param {string} scenarioId scenario id from website_get_trip_state
   * @return {Object} legs with every option, or {ok:false, reason}
   */
  getTransitOptions(scenarioId) {
    return Planner.transitOptions(scenarioId);
  }

  /**
   * Read a scenario's stay options (stay agent's grounded tool).
   *
   * @param {string} scenarioId scenario id from website_get_trip_state
   * @return {Object} stays with costs, or {ok:false, reason}
   */
  getStayOptions(scenarioId) {
    return Planner.stayOptions(scenarioId);
  }

  /**
   * Evaluate a complete plan without changing the page (consensus agent's read tool).
   *
   * @param {Object} args {scenarioId, transitOptionIds?, stayId?, splitStrategy?}
   * @return {Object} the evaluation, current version and suggested fixes
   */
  quotePlan(args) {
    const scenarioId = args && args.scenarioId ? args.scenarioId : this.activeScenarioId;
    const scenario = Planner.scenario(scenarioId);
    if (!scenario) {
      return { ok: false, reason: `Unknown scenario "${scenarioId}". Use one of: ${Planner.scenarioIds().join(", ")}.` };
    }
    const draft = this.draftFor(scenarioId);
    const transitOptionIds = Array.isArray(args && args.transitOptionIds) ? args.transitOptionIds : draft.transitOptionIds;
    const stayId = args && args.stayId ? args.stayId : draft.stayId;
    const strategy = args && args.splitStrategy ? args.splitStrategy : draft.splitStrategy;
    if (!SplitTripData.SPLIT_STRATEGIES.includes(strategy)) {
      return { ok: false, reason: `Unknown split strategy "${strategy}". Use "equal" or "budget_weighted".` };
    }
    const budgets = this.budgetsFor(scenarioId);
    const evaluation = Planner.evaluatePlan(scenarioId, transitOptionIds, stayId, strategy, budgets);
    if (!evaluation.ok) {
      return evaluation;
    }
    const suggestions = Planner.suggestPlans(scenarioId, evaluation, 3, budgets);
    const lockedHere = Boolean(this.locked[scenarioId]);
    const alternatives = evaluation.overBudget && !lockedHere ? Planner.buildAlternatives(scenarioId, evaluation, budgets) : [];
    return {
      ok: true,
      version: this.version,
      locked: lockedHere,
      scenarioId,
      quote: PlannerPage.compactQuote(evaluation),
      budgets: this.budgetRows(scenarioId),
      customBudgets: this.hasCustomBudgets(scenarioId),
      issues: evaluation.issues,
      conflicts: evaluation.conflicts,
      warnings: evaluation.warnings,
      conflictCount: evaluation.conflicts.length,
      warningCount: evaluation.warnings.length,
      overBudget: evaluation.overBudget,
      overBudgetTravelers: evaluation.overBudgetRows,
      canLock: evaluation.canLock && !lockedHere,
      verdict: PlannerPage.verdict(evaluation),
      alternatives,
      suggestions,
      dataNote: SplitTripData.DATA_NOTE,
    };
  }

  /**
   * Apply a plan to the page's draft (reversible write). Only fields passed are changed.
   *
   * @param {Object} args {scenarioId, transitOptionIds?, stayId?, splitStrategy?}
   * @return {Object} {ok, changed, version, quote} or {ok:false, reason}
   */
  selectPlan(args) {
    const scenarioId = args && args.scenarioId ? args.scenarioId : null;
    const scenario = Planner.scenario(scenarioId);
    if (!scenario) {
      return { ok: false, reason: `Unknown scenario "${scenarioId}". Use one of: ${Planner.scenarioIds().join(", ")}.` };
    }
    if (this.locked[scenarioId]) {
      return {
        ok: false,
        reason: `${scenario.title} is already locked (summary ${this.locked[scenarioId].ref}). Locked plans cannot be changed; choose a different scenario to plan.`,
      };
    }
    const current = this.draftFor(scenarioId);
    const next = {
      transitOptionIds: current.transitOptionIds.slice(),
      stayId: current.stayId,
      splitStrategy: current.splitStrategy,
    };
    if (args.transitOptionIds !== undefined) {
      const ids = args.transitOptionIds;
      if (!Array.isArray(ids) || ids.length !== scenario.legs.length) {
        return {
          ok: false,
          reason: `transitOptionIds needs exactly ${scenario.legs.length} option id(s), one per leg of ${scenario.title}.`,
        };
      }
      for (const leg of scenario.legs) {
        if (ids.filter((id) => scenario.transitOptions.some((option) => option.id === id && option.legId === leg.id)).length !== 1) {
          return {
            ok: false,
            reason: `Leg "${leg.label}" needs exactly one of its own option ids from website_get_transit_options. Received: ${ids.join(", ")}.`,
          };
        }
      }
      next.transitOptionIds = ids.slice();
    }
    if (args.stayId !== undefined) {
      if (!scenario.stays.some((stay) => stay.id === args.stayId)) {
        return {
          ok: false,
          reason: `Unknown stay "${args.stayId}" for ${scenario.title}. Use a stay id from website_get_stay_options.`,
        };
      }
      next.stayId = args.stayId;
    }
    if (args.splitStrategy !== undefined) {
      if (!SplitTripData.SPLIT_STRATEGIES.includes(args.splitStrategy)) {
        return { ok: false, reason: `Unknown split strategy "${args.splitStrategy}". Use "equal" or "budget_weighted".` };
      }
      next.splitStrategy = args.splitStrategy;
    }
    const changedInScenario =
      JSON.stringify(next.transitOptionIds) !== JSON.stringify(current.transitOptionIds) ||
      next.stayId !== current.stayId ||
      next.splitStrategy !== current.splitStrategy;
    const changedScenario = scenarioId !== this.activeScenarioId;
    let changed = false;
    if (changedScenario) {
      this.activeScenarioId = scenarioId;
      changed = true;
    }
    if (changedInScenario) {
      this.drafts[scenarioId] = next;
      changed = true;
    }
    if (changed) {
      this.touch();
      this.render();
    }
    const evaluation = this.evaluationFor(scenarioId);
    const budgets = this.budgetsFor(scenarioId);
    return {
      ok: true,
      changed,
      version: this.version,
      scenarioId,
      locked: false,
      quote: PlannerPage.compactQuote(evaluation),
      budgets: this.budgetRows(scenarioId),
      customBudgets: this.hasCustomBudgets(scenarioId),
      conflicts: evaluation.conflicts,
      warnings: evaluation.warnings,
      conflictCount: evaluation.conflicts.length,
      warningCount: evaluation.warnings.length,
      overBudget: evaluation.overBudget,
      overBudgetTravelers: evaluation.overBudgetRows,
      canLock: evaluation.canLock,
      verdict: PlannerPage.verdict(evaluation),
      alternatives: evaluation.overBudget ? Planner.buildAlternatives(scenarioId, evaluation, budgets) : [],
    };
  }

  /**
   * Check whether the active plan can be locked now (read-only; used by the dialog).
   *
   * @param {number} expectedVersion the page version the caller saw
   * @param {string|null} scenarioId the scenario the caller saw (optional)
   * @param {number|null} expectedTotal the grand total the caller saw (optional)
   * @return {Object} {ok:true, details, evaluation} or {ok:false, reason, stale?}
   */
  checkFinalize(expectedVersion, scenarioId = null, expectedTotal = null) {
    const activeId = this.activeScenarioId;
    const scenario = this.activeScenario();
    if (this.locked[activeId]) {
      return {
        ok: false,
        reason: `${scenario.title} is already locked with summary ${this.locked[activeId].ref}. A locked summary cannot be locked again.`,
      };
    }
    if (scenarioId !== null && scenarioId !== undefined && scenarioId !== activeId) {
      const snapshot = Planner.scenario(scenarioId);
      return {
        ok: false,
        stale: true,
        reason: `The page moved from ${snapshot ? snapshot.title : scenarioId} to ${scenario.title} while the confirmation was open. Nothing was locked; review the updated quote and confirm again.`,
      };
    }
    if (expectedVersion !== this.version) {
      return {
        ok: false,
        stale: true,
        reason: `The plan on the page changed (page version is ${this.version}, not ${expectedVersion}). Read website_get_trip_state or website_quote_plan again and confirm the current plan.`,
      };
    }
    const evaluation = this.evaluationFor(activeId);
    if (!evaluation.ok) {
      return { ok: false, reason: evaluation.reason };
    }
    if (evaluation.conflicts.length > 0) {
      if (evaluation.overBudget) {
        // Personal budget is a hard constraint: refuse and name the exact overage and the two fixes.
        const verdict = PlannerPage.verdict(evaluation);
        const alternatives = Planner.buildAlternatives(activeId, evaluation, this.budgetsFor(activeId));
        const altText = alternatives.length
          ? ` Fix it first with one of these: ${alternatives.map((alt) => `${alt.label} (${alt.detail})`).join(" OR ")}.`
          : " Fix it first with a plan that keeps every traveler within budget.";
        return {
          ok: false,
          overBudget: true,
          reason: `Cannot lock: ${verdict.headline}. Every traveler's personal budget is a hard limit.${altText}`,
          overBudgetTravelers: evaluation.overBudgetRows,
          alternatives,
        };
      }
      return {
        ok: false,
        reason: `Resolve these conflicts first: ${evaluation.conflicts.map((issue) => issue.message).join(" ")}`,
      };
    }
    if (expectedTotal !== null && expectedTotal !== undefined && Number.isFinite(expectedTotal) && expectedTotal !== evaluation.costs.grandTotal) {
      return {
        ok: false,
        stale: true,
        reason: `The total changed from ${Planner.money(expectedTotal, scenario)} to ${evaluation.costs.grandTotalLabel} while the confirmation was open. Nothing was locked; review the updated quote and confirm again.`,
      };
    }
    const details = {
      "Trip": evaluation.title,
      "Routes": evaluation.legs.map((leg) => `${leg.label}: ${leg.from} ${leg.departsClock} → ${leg.to} ${leg.arrivesClock}`).join(" | "),
      "Deadline": evaluation.deadline.text,
      "Stay": `${evaluation.stay.name} · ${evaluation.stay.nights} night(s) × ${evaluation.stay.roomsNeeded} room(s) · ${evaluation.stay.totalLabel}`,
      "Split": evaluation.splitStrategyLabel,
      "Per person": evaluation.split.map((row) => `${row.label} ${row.totalLabel} (${row.remainingLabel})`).join(" · "),
      "Budget check": "Passed — every traveler is within their personal budget.",
      "Total": evaluation.costs.grandTotalLabel,
      "What locking does": "Locks this session itinerary summary on the page for this visit only. It does not book or pay for anything.",
    };
    return { ok: true, details, evaluation };
  }

  /**
   * Lock the active trip summary (irreversible). The runtime asks the visitor first.
   * The page's own lock button also passes the scenarioId, expectedVersion and
   * expectedTotal it showed in the confirmation dialog; the lock is refused if any of
   * them no longer matches what is on the page.
   *
   * @param {Object} args {expectedVersion, scenarioId?, expectedTotal?}
   * @return {Object} receipt, or {ok:false, reason, stale?}
   */
  finalizeTrip(args) {
    const expectedVersion = args && Number.isInteger(args.expectedVersion) ? args.expectedVersion : null;
    const snapshotScenarioId = args && typeof args.scenarioId === "string" ? args.scenarioId : null;
    const expectedTotal = args && Number.isInteger(args.expectedTotal) ? args.expectedTotal : null;
    const check = this.checkFinalize(expectedVersion, snapshotScenarioId, expectedTotal);
    if (!check.ok) {
      const refused = { ok: false, reason: check.reason };
      if (check.overBudget) {
        refused.overBudget = true;
        refused.overBudgetTravelers = check.overBudgetTravelers;
        refused.alternatives = check.alternatives;
      }
      if (check.stale) {
        refused.stale = true;
      }
      return refused;
    }
    const scenarioId = this.activeScenarioId;
    const scenario = this.activeScenario();
    const draft = this.draftFor(scenarioId);
    const evaluation = check.evaluation;
    const budgets = this.budgetsFor(scenarioId);
    const ref = PlannerPage.newReference();
    const lockedAt = new Date().toISOString();
    const summaryText = Planner.planText(scenario, evaluation, ref);
    this.locked[scenarioId] = {
      ref,
      lockedAt,
      transitOptionIds: draft.transitOptionIds.slice(),
      stayId: draft.stayId,
      splitStrategy: draft.splitStrategy,
      summaryText,
      totalLabel: evaluation.costs.grandTotalLabel,
      grandTotal: evaluation.costs.grandTotal,
      perPersonLabels: evaluation.split.map((row) => `${row.label} ${row.totalLabel}`),
      expectedVersion,
      budgets: { ...budgets },
      customBudgets: this.hasCustomBudgets(scenarioId),
    };
    this.touch();
    this.render();
    return {
      ok: true,
      ref,
      scenarioId,
      lockedAt,
      summary: summaryText,
      totalLabel: evaluation.costs.grandTotalLabel,
      grandTotal: evaluation.costs.grandTotal,
      expectedVersion,
      perPersonLabels: evaluation.split.map((row) => `${row.label} ${row.totalLabel}`),
      nextStep: "This session itinerary summary cannot be changed on the page. Export it as an .ics file or copy the summary. Nothing was booked or paid for.",
    };
  }

  /** A short booking-summary reference such as ST-7KQ2XM. */
  static newReference() {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let out = "ST-";
    for (let index = 0; index < 6; index += 1) {
      out += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    return out;
  }

  // ------------------------------------------------------------------ page actions

  /** Switch the active scenario (a page change, counted in the version). */
  chooseScenario(scenarioId) {
    if (!Planner.scenario(scenarioId) || scenarioId === this.activeScenarioId) {
      return;
    }
    this.activeScenarioId = scenarioId;
    this.touch();
    this.render();
  }

  /** Choose a stay from the page's radio list. */
  uiChooseStay(stayId) {
    const result = this.selectPlan({ scenarioId: this.activeScenarioId, stayId });
    if (!result.ok) {
      this.showToast(result.reason);
    }
  }

  /** Choose a transit option from the page's radio list, fixing the stay's city if needed. */
  uiChooseTransit(legId, optionId) {
    const scenario = this.activeScenario();
    if (this.locked[scenario.id]) {
      return;
    }
    const draft = this.draftFor(scenario.id);
    const ids = draft.transitOptionIds.slice();
    const legIndex = scenario.legs.findIndex((leg) => leg.id === legId);
    if (legIndex < 0) {
      return;
    }
    ids[legIndex] = optionId;
    const args = { scenarioId: scenario.id, transitOptionIds: ids };
    const option = scenario.transitOptions.find((item) => item.id === optionId);
    const lastLeg = scenario.legs[scenario.legs.length - 1];
    if (option && option.legId === lastLeg.id) {
      const arrivalCity = option.toCity || lastLeg.toCity || option.to;
      const stay = scenario.stays.find((item) => item.id === draft.stayId);
      if (stay && stay.city !== arrivalCity) {
        const replacement = scenario.stays.find((item) => item.city === arrivalCity);
        if (replacement) {
          args.stayId = replacement.id;
          this.showToast(`Stay switched to ${replacement.name} to match arrival in ${arrivalCity}.`);
        }
      }
    }
    const result = this.selectPlan(args);
    if (!result.ok) {
      this.showToast(result.reason);
    }
  }

  /** Change the split strategy from the page's select. */
  uiChooseStrategy(strategy) {
    const result = this.selectPlan({ scenarioId: this.activeScenarioId, splitStrategy: strategy });
    if (!result.ok) {
      this.showToast(result.reason);
    }
  }

  /** Open the confirmation dialog for the page's lock button, then lock if confirmed. */
  async requestLock() {
    const scenarioId = this.activeScenarioId;
    const scenario = this.activeScenario();
    if (this.locked[scenarioId]) {
      this.showToast(`${scenario.title} is already locked with summary ${this.locked[scenarioId].ref}.`);
      return;
    }
    // Snapshot what the visitor is about to confirm before the dialog opens: the
    // scenario, the page version and the total shown for it. The dialog can stay open
    // while the page changes (for example, the assistant applies another plan or
    // switches scenario), so confirming may lock only the exact snapshot displayed.
    const expectedVersion = this.version;
    const check = this.checkFinalize(expectedVersion, scenarioId);
    if (!check.ok) {
      this.showToast(check.reason);
      return;
    }
    const shownTotal = check.evaluation.costs.grandTotalLabel;
    const shownTotalAmount = check.evaluation.costs.grandTotal;
    const item = {
      action: "finalize_trip",
      description: `Lock this session itinerary summary for ${scenario.title} (total ${shownTotal})`,
      origin: typeof location !== "undefined" ? location.origin : "",
      effect: "irreversible",
      arguments: { scenarioId, expectedVersion, expectedTotal: shownTotalAmount },
    };
    let confirmed = false;
    if (this.doc.defaultView && this.doc.defaultView.__splitTripMount) {
      try {
        confirmed = await this.doc.defaultView.__splitTripMount.review([item]);
      } catch (error) {
        this.showToast(error && error.message ? error.message : "The site refused this lock.");
        return;
      }
    } else {
      confirmed = typeof this.doc.defaultView?.confirm === "function"
        ? this.doc.defaultView.confirm("Lock this session itinerary summary on the page? Nothing is booked or paid for.")
        : false;
    }
    if (!confirmed) {
      this.showToast("Lock cancelled. Nothing changed.");
      return;
    }
    // Pass the captured scenarioId, expectedVersion and expectedTotal (never re-read
    // them): finalizeTrip refuses if the scenario, draft or total changed while the
    // confirmation was open, so the amount the visitor approved is always the amount saved.
    const receipt = this.finalizeTrip({ scenarioId, expectedVersion, expectedTotal: shownTotalAmount });
    if (!receipt.ok) {
      if (receipt.stale) {
        // Show the latest quote again (banner, split table, alternatives, lock button)
        // and ask the visitor to confirm the updated plan again.
        this.render();
        const currentEvaluation = this.evaluationFor(this.activeScenarioId);
        const currentVerdict = PlannerPage.verdict(currentEvaluation);
        const currentScenario = this.activeScenario();
        if (this.activeScenarioId !== scenarioId) {
          this.showToast(`The page moved from ${scenario.title} to ${currentScenario.title} while confirmation was open — the updated quote is now ${currentEvaluation.costs.grandTotalLabel}. Nothing was locked; review the updated quote and confirm again.`);
        } else if (currentEvaluation.ok && (currentEvaluation.overBudget || currentEvaluation.conflicts.length)) {
          this.showToast(`Draft changed while confirmation was open — the updated quote is now ${currentEvaluation.costs.grandTotalLabel} (${currentVerdict.headline}). Nothing was locked; review the updated quote and confirm again.`);
        } else {
          this.showToast("Draft changed while confirmation was open — review the updated total and lock again.");
        }
      } else {
        this.showToast(receipt.reason);
      }
    }
  }

  /** Download the current plan as an .ics calendar file. */
  downloadIcs() {
    const scenarioId = this.activeScenarioId;
    const draft = this.draftFor(scenarioId);
    const record = this.locked[scenarioId];
    const ics = Planner.buildIcs(scenarioId, draft.transitOptionIds, draft.stayId, draft.splitStrategy, record ? record.ref : null, this.budgetsFor(scenarioId));
    if (!ics) {
      this.showToast("No plan to export yet.");
      return;
    }
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = this.doc.createElement("a");
    link.href = url;
    link.download = `splittrip-${scenarioId}${record ? `-${record.ref}` : "-draft"}.ics`;
    this.doc.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    this.showToast("Calendar file (.ics) downloaded.");
  }

  /** Copy the plan summary as plain text. */
  async copySummary() {
    const scenario = this.activeScenario();
    const evaluation = this.evaluationFor(this.activeScenarioId);
    const record = this.locked[this.activeScenarioId];
    if (!evaluation.ok) {
      this.showToast("No plan to copy yet.");
      return;
    }
    const text = Planner.planText(scenario, evaluation, record ? record.ref : null);
    try {
      await navigator.clipboard.writeText(text);
      this.showToast("Summary copied to the clipboard.");
    } catch (error) {
      this.showToast("Could not copy automatically. Select the summary on the page instead.");
    }
  }

  // ------------------------------------------------- personal result & sharing

  /** Shareable result text: selected plan, per-person shares and budget fit. */
  resultText() {
    const scenario = this.activeScenario();
    const evaluation = this.evaluationFor(this.activeScenarioId);
    const record = this.locked[this.activeScenarioId];
    if (!evaluation.ok) {
      return "";
    }
    return Planner.shareText(scenario, evaluation, record ? record.ref : null);
  }

  /** Shareable URL that restores this scenario, plan, split and custom budget caps. */
  shareUrl() {
    const scenario = this.activeScenario();
    const draft = this.draftFor(scenario.id);
    const params = new URLSearchParams();
    params.set("scenario", scenario.id);
    params.set("transit", draft.transitOptionIds.join("+"));
    params.set("stay", draft.stayId);
    params.set("split", draft.splitStrategy);
    if (this.hasCustomBudgets(scenario.id)) {
      const caps = this.budgetsFor(scenario.id);
      params.set("budgets", scenario.travelers.map((traveler) => caps[traveler.id]).join(","));
    }
    const view = PlannerPage.currentLocation(this.doc);
    const base = view && view.origin && view.origin !== "null" ? `${view.origin}${view.pathname || "/"}` : "";
    return `${base}?${params.toString()}#planner`;
  }

  /** Copy the per-person result (shares, budget fit, selected plan) as text. */
  async copyResult() {
    const text = this.resultText();
    if (!text) {
      this.showToast("No plan to copy yet.");
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      this.showToast("Result copied — per-person shares, budget fit and the selected plan.");
    } catch (error) {
      this.showToast("Could not copy automatically. Select the result on the page instead.");
    }
  }

  /** Share or copy the result text plus a link that reopens this exact plan. */
  async shareSummary() {
    const text = this.resultText();
    if (!text) {
      this.showToast("No plan to share yet.");
      return;
    }
    const url = this.shareUrl();
    const full = `${text}\n\nOpen this plan in SplitTrip: ${url}`;
    const nav = typeof navigator !== "undefined" ? navigator : null;
    if (nav && typeof nav.share === "function") {
      try {
        await nav.share({ title: "SplitTrip result", text, url });
        this.showToast("Shared.");
        return;
      } catch (error) {
        if (error && error.name === "AbortError") {
          this.showToast("Share cancelled.");
          return;
        }
      }
    }
    if (nav && nav.clipboard && typeof nav.clipboard.writeText === "function") {
      try {
        await nav.clipboard.writeText(full);
        this.showToast("Summary and link copied — paste them to share.");
        return;
      } catch (error) {
        // Fall through to the message below.
      }
    }
    this.showToast("Could not share automatically. Copy the result and the link from the address bar instead.");
  }

  /** The current page location (browser global or the view's location), if any. */
  static currentLocation(doc) {
    if (typeof location !== "undefined" && location && typeof location.origin === "string" && location.origin !== "null") {
      return location;
    }
    const view = doc && doc.defaultView ? doc.defaultView.location : null;
    return view && typeof view.origin === "string" ? view : null;
  }

  // -------------------------------------------------------- custom budget caps

  /**
   * Set or clear custom budget caps for one scenario: { travelerId: number }.
   * A cap equal to the sample budget clears the override. The banner, split table,
   * alternatives and lock rule re-check immediately with the new caps.
   *
   * @param {string} scenarioId the scenario
   * @param {Object} updates { travelerId: number }
   * @return {Object} result with the updated verdict and alternatives
   */
  applyBudgets(scenarioId, updates) {
    const scenario = Planner.scenario(scenarioId);
    if (!scenario) {
      return { ok: false, reason: `Unknown scenario "${scenarioId}". Use one of: ${Planner.scenarioIds().join(", ")}.` };
    }
    if (this.locked[scenarioId]) {
      return { ok: false, reason: `${scenario.title} is already locked; its budget caps cannot be changed.` };
    }
    if (!updates || typeof updates !== "object" || Array.isArray(updates)) {
      return { ok: false, reason: "Give budget caps as an object of traveler id to number." };
    }
    const next = { ...(this.customBudgets[scenarioId] || {}) };
    let changed = false;
    for (const [travelerId, raw] of Object.entries(updates)) {
      const traveler = scenario.travelers.find((item) => item.id === travelerId);
      if (!traveler) {
        return { ok: false, reason: `Unknown traveler "${travelerId}" for ${scenario.title}.` };
      }
      const value = typeof raw === "string" ? Number(raw) : raw;
      if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1000000000) {
        return { ok: false, reason: `Budget cap for ${traveler.label} must be a number from 0 to 1,000,000,000.` };
      }
      const rounded = Math.round(value);
      const had = Object.hasOwn(next, travelerId);
      if (rounded === traveler.budgetPerPerson) {
        if (had) {
          delete next[travelerId];
          changed = true;
        }
      } else if (!had || next[travelerId] !== rounded) {
        next[travelerId] = rounded;
        changed = true;
      }
    }
    if (Object.keys(next).length) {
      this.customBudgets[scenarioId] = next;
    } else {
      delete this.customBudgets[scenarioId];
    }
    if (changed) {
      this.touch();
      if (scenarioId === this.activeScenarioId) {
        // Repaint the results but keep the budget inputs that still have focus.
        this.renderSummary();
        this.renderSplit();
        this.renderBudgetStatus();
      }
    }
    const evaluation = this.evaluationFor(scenarioId);
    const budgets = this.budgetsFor(scenarioId);
    return {
      ok: true,
      changed,
      version: this.version,
      scenarioId,
      budgets: this.budgetRows(scenarioId),
      customBudgets: this.hasCustomBudgets(scenarioId),
      overBudget: evaluation.ok ? evaluation.overBudget : false,
      canLock: evaluation.ok ? evaluation.canLock : false,
      verdict: PlannerPage.verdict(evaluation),
      split: evaluation.ok ? evaluation.split : [],
      alternatives: evaluation.ok && evaluation.overBudget ? Planner.buildAlternatives(scenarioId, evaluation, budgets) : [],
    };
  }

  /** Apply one budget input's value from the page's inline control. */
  uiSetBudget(travelerId, rawValue) {
    if (rawValue === "" || rawValue === null || rawValue === undefined) {
      return false;
    }
    const value = Number(rawValue);
    if (!Number.isFinite(value) || value < 0) {
      return false;
    }
    const result = this.applyBudgets(this.activeScenarioId, { [travelerId]: value });
    if (!result.ok) {
      this.showToast(result.reason);
      return false;
    }
    return true;
  }

  /** Put one scenario's budget caps back to the sample budgets. */
  resetBudgets() {
    const scenario = this.activeScenario();
    if (this.locked[scenario.id]) {
      return;
    }
    if (!this.hasCustomBudgets(scenario.id)) {
      this.showToast("Already using the sample budgets.");
      return;
    }
    delete this.customBudgets[scenario.id];
    this.touch();
    this.render();
    this.showToast("Budget caps reset to the sample budgets.");
  }

  /**
   * Restore a shared plan from the URL: ?scenario=...&transit=...&stay=...&split=...&budgets=...
   * Unknown or invalid parts are ignored and the sample defaults fill the rest.
   */
  applyUrlState() {
    const view = PlannerPage.currentLocation(this.doc);
    if (!view || typeof view.search !== "string" || !view.search) {
      return false;
    }
    const params = new URLSearchParams(view.search);
    const scenarioId = params.get("scenario");
    const scenario = Planner.scenario(scenarioId);
    if (!scenario) {
      return false;
    }
    const draft = Planner.defaultDraft(scenario.id);
    const transit = (params.get("transit") || "").split("+").map((value) => value.trim()).filter(Boolean);
    const transitOk = transit.length === scenario.legs.length
      && scenario.legs.every((leg, index) => scenario.transitOptions.some((option) => option.id === transit[index] && option.legId === leg.id));
    const stayId = params.get("stay") || "";
    const stayOk = scenario.stays.some((stay) => stay.id === stayId);
    const split = params.get("split") || "";
    const splitOk = SplitTripData.SPLIT_STRATEGIES.includes(split);
    const overrides = {};
    const budgetsRaw = params.get("budgets");
    if (budgetsRaw) {
      const parts = budgetsRaw.split(",").map((value) => Number(value.trim()));
      const valid = parts.length === scenario.travelers.length
        && parts.every((value) => Number.isFinite(value) && value >= 0 && value <= 1000000000);
      if (valid) {
        scenario.travelers.forEach((traveler, index) => {
          const rounded = Math.round(parts[index]);
          if (rounded !== traveler.budgetPerPerson) {
            overrides[traveler.id] = rounded;
          }
        });
      }
    }
    this.activeScenarioId = scenario.id;
    this.drafts[scenario.id] = {
      transitOptionIds: transitOk ? transit : draft.transitOptionIds,
      stayId: stayOk ? stayId : draft.stayId,
      splitStrategy: splitOk ? split : draft.splitStrategy,
    };
    if (Object.keys(overrides).length) {
      this.customBudgets[scenario.id] = overrides;
    }
    if (this.toastNode) {
      this.toastNode.textContent = "";
    }
    this.showToast("Loaded the shared plan from this link.");
    return true;
  }

  /** Show a short page message. */
  showToast(message) {
    this.toastText = message;
    if (this.toastNode) {
      this.toastNode.textContent = message;
    }
  }

  // ------------------------------------------------------------- guided demo (offline)

  /** Play the interactive offline demo: no key, no model, no network. */
  async runGuidedDemo() {
    this.stopGuidedDemo();
    const run = { cancelled: false, timers: [] };
    this.demoRun = run;
    const wait = (ms) => new Promise((resolve) => {
      const timer = setTimeout(resolve, ms);
      run.timers.push(timer);
    });
    const steps = [];
    const setStep = (title, caption) => {
      if (run.cancelled) {
        return;
      }
      steps.push({ title, caption });
      this.paintDemo(steps);
    };
    try {
      if (this.demoRunButton) this.demoRunButton.disabled = true;
      if (this.demoStopButton) this.demoStopButton.disabled = false;
      if (this.locked.gangneung_weekend) {
        setStep("Demo needs an unlocked scenario", "Scenario 1 is already locked. Reload the page to play the guided demo from the start; the demo does not undo a lock.");
        this.paintDemo(steps);
        return;
      }
      this.activeScenarioId = "gangneung_weekend";
      this.drafts.gangneung_weekend = Planner.defaultDraft("gangneung_weekend");
      this.touch();
      this.render();
      setStep("1 · Pick a scenario", `Scenario 1: Seoul to Gangneung weekend for two travelers. This demo runs on your browser alone: no key, no model, no network, same sample dataset.`);
      await wait(1800);
      this.uiChooseTransit("seoul_gangneung", "ktx_811");
      setStep("2 · Harness catches a conflict", "Route agent: KTX 811 arrives 22:58. Stay agent: Harbor Lantern's check-in closes at 22:00 with no self check-in. Consensus agent: conflict flagged in the split panel.");
      await wait(2600);
      this.uiChooseTransit("seoul_gangneung", "ktx_803");
      setStep("3 · Apply the recommended fix", "Consensus agent suggests taking KTX 803 (arrives 19:56). The conflict clears and both travelers stay under budget. This is the same website_select_plan tool the AI assistant can call.");
      await wait(2600);
      const evaluation = this.evaluationFor("gangneung_weekend");
      if (evaluation.ok) {
        setStep("4 · Split the cost fairly", `Total ${evaluation.costs.grandTotalLabel}: transit ${evaluation.costs.transitPerPersonLabel} each + stay ${evaluation.stay.totalLabel} shared. Per person: ${evaluation.split.map((row) => `${row.label} ${row.totalLabel}`).join(", ")}.`);
        await wait(2800);
      }
      setStep("5 · Human in the loop", "Press “Lock itinerary for this session”. The page opens a confirmation dialog with the routes, stay, split and total. Nothing locks unless you click “Lock this summary”. Then export it as .ics.");
      if (this.demoRunButton) this.demoRunButton.disabled = false;
      if (this.demoStopButton) this.demoStopButton.disabled = true;
      this.demoRun = null;
    } catch (error) {
      this.stopGuidedDemo("The guided demo stopped. You can still use the page directly.");
    }
  }

  /** Paint the demo's captions. */
  paintDemo(steps) {
    if (!this.demoCaption) {
      return;
    }
    while (this.demoCaption.firstChild) {
      this.demoCaption.removeChild(this.demoCaption.firstChild);
    }
    for (const step of steps) {
      this.demoCaption.append(
        el(this.doc, "div", { className: "demo-step" }, [
          el(this.doc, "strong", { text: step.title }),
          el(this.doc, "p", { text: step.caption }),
        ]),
      );
    }
  }

  /** Stop the guided demo, if one is running. */
  stopGuidedDemo(message) {
    if (this.demoRun) {
      this.demoRun.cancelled = true;
      for (const timer of this.demoRun.timers) {
        clearTimeout(timer);
      }
      this.demoRun = null;
    }
    if (this.demoRunButton) this.demoRunButton.disabled = false;
    if (this.demoStopButton) this.demoStopButton.disabled = true;
    if (message && this.demoCaption) {
      this.demoCaption.append(el(this.doc, "p", { className: "demo-stopped", text: message }));
    }
  }

  // --------------------------------------------------------------------- rendering

  /** Paint every panel for the active scenario. */
  render() {
    this.renderScenarioCards();
    this.renderSummary();
    this.renderTransit();
    this.renderStay();
    this.renderSplit();
    this.renderBudgetPanel();
  }

  renderScenarioCards() {
    const host = this.doc.getElementById("scenario-cards");
    if (!host) {
      return;
    }
    host.replaceChildren();
    for (const scenario of SplitTripData.SCENARIOS) {
      const locked = this.locked[scenario.id];
      const active = scenario.id === this.activeScenarioId;
      const card = el(this.doc, "button", {
        className: `scenario-card${active ? " is-active" : ""}${locked ? " is-locked" : ""}`,
        attrs: { type: "button", "aria-pressed": active ? "true" : "false" },
      }, [
        el(this.doc, "span", { className: "scenario-kind", text: scenario.kind }),
        el(this.doc, "span", { className: "scenario-title", text: scenario.title }),
        el(this.doc, "span", { className: "scenario-tagline", text: scenario.tagline }),
        el(this.doc, "span", { className: "scenario-meta" }, [
          el(this.doc, "span", { text: `${scenario.travelers.length} traveler${scenario.travelers.length > 1 ? "s" : ""}` }),
          el(this.doc, "span", { text: scenario.deadlineLabel }),
          locked ? el(this.doc, "span", { className: "chip chip-locked", text: `Locked ${locked.ref}` }) : null,
        ]),
      ]);
      card.addEventListener("click", () => this.chooseScenario(scenario.id));
      host.append(card);
    }
  }

  renderSummary() {
    const host = this.doc.getElementById("scenario-summary");
    if (!host) {
      return;
    }
    host.replaceChildren();
    const scenario = this.activeScenario();
    const locked = this.locked[scenario.id];
    const evaluation = this.evaluationFor(scenario.id);
    const draft = this.draftFor(scenario.id);
    const routeText = scenario.legs.map((leg, index) => {
      let toCity = leg.toCity;
      if (!toCity) {
        const option = scenario.transitOptions.find((item) => item.id === draft.transitOptionIds[index]);
        toCity = (option && (option.toCity || option.to)) || "destination";
      }
      return `${leg.fromCity} → ${toCity}`;
    }).join(" then ");
    const titleRow = el(this.doc, "div", { className: "summary-head" }, [
      el(this.doc, "div", {}, [
        el(this.doc, "p", { className: "eyebrow", text: `${scenario.kind} · Sample dataset` }),
        el(this.doc, "h2", { text: scenario.title }),
      ]),
      locked
        ? el(this.doc, "span", { className: "chip chip-locked", text: `Locked · ${locked.ref}` })
        : el(this.doc, "span", { className: "chip chip-open", text: "Open plan" }),
    ]);
    const facts = el(this.doc, "dl", { className: "summary-facts" }, [
      el(this.doc, "div", {}, [el(this.doc, "dt", { text: "Route" }), el(this.doc, "dd", { text: routeText })]),
      el(this.doc, "div", {}, [el(this.doc, "dt", { text: "Depart after" }), el(this.doc, "dd", { text: Planner.dateTimeLabel(scenario.departAfter) })]),
      el(this.doc, "div", {}, [el(this.doc, "dt", { text: "Hard deadline" }), el(this.doc, "dd", { text: Planner.dateTimeLabel(scenario.deadline) })]),
      el(this.doc, "div", {}, [el(this.doc, "dt", { text: "Stay" }), el(this.doc, "dd", { text: scenario.stayNightLabel })]),
    ]);
    const caps = this.budgetsFor(scenario.id);
    const budgetRow = el(this.doc, "div", { className: "traveler-chips" }, scenario.travelers.map((traveler) => {
      const cap = caps[traveler.id];
      const custom = cap !== traveler.budgetPerPerson;
      return el(this.doc, "span", { className: `traveler-chip${custom ? " is-custom" : ""}` }, [
        el(this.doc, "strong", { text: traveler.label }),
        el(this.doc, "span", { text: `budget ${Planner.money(cap, scenario)}${custom ? " (custom)" : ""}` }),
      ]);
    }));
    host.append(titleRow, facts, budgetRow);
    if (evaluation.ok) {
      const verdict = PlannerPage.verdict(evaluation);
      const stateClass = locked
        ? "verdict-ok"
        : verdict.state === "over_budget" ? "verdict-over" : verdict.state === "ready" ? "verdict-ok" : "verdict-conflict";
      const headline = locked ? `Locked for this session · ${locked.ref}` : verdict.headline;
      const detail = locked
        ? ` · ${evaluation.deadline.text} · Total ${evaluation.costs.grandTotalLabel}`
        : verdict.detail;
      const banner = el(this.doc, "div", {
        className: `verdict ${stateClass}`,
        attrs: { role: "status", "data-verdict": locked ? "locked" : verdict.state },
      }, [
        el(this.doc, "strong", { text: headline }),
        el(this.doc, "span", { text: detail }),
      ]);
      host.append(banner);
      if (!locked && evaluation.overBudget) {
        const alternatives = Planner.buildAlternatives(scenario.id, evaluation, caps);
        if (alternatives.length) {
          const cards = el(this.doc, "div", {
            className: "alternatives",
            attrs: { role: "group", "aria-label": "Two ways to fix the budget overage" },
          });
          for (const alt of alternatives) {
            const button = el(this.doc, "button", {
              className: "alt-card",
              attrs: { type: "button", "data-alternative": alt.id },
            }, [
              el(this.doc, "strong", { className: "alt-title", text: alt.label }),
              el(this.doc, "span", { className: "alt-detail", text: alt.detail }),
            ]);
            button.addEventListener("click", () => {
              const result = this.selectPlan({
                scenarioId: scenario.id,
                transitOptionIds: alt.args.transitOptionIds,
                stayId: alt.args.stayId,
                splitStrategy: alt.args.splitStrategy,
              });
              if (!result.ok) {
                this.showToast(result.reason);
              } else {
                this.showToast(`Applied: ${alt.label}`);
              }
            });
            cards.append(button);
          }
          host.append(cards);
        }
      }
    }
  }

  renderTransit() {
    const host = this.doc.getElementById("transit-options");
    if (!host) {
      return;
    }
    host.replaceChildren();
    const scenario = this.activeScenario();
    const draft = this.draftFor(scenario.id);
    const locked = Boolean(this.locked[scenario.id]);
    const evaluation = this.evaluationFor(scenario.id);
    for (const leg of scenario.legs) {
      const chosenId = draft.transitOptionIds[scenario.legs.indexOf(leg)];
      const options = scenario.transitOptions.filter((option) => option.legId === leg.id);
      const fieldset = el(this.doc, "fieldset", { className: "option-group" }, [
        el(this.doc, "legend", { text: `${leg.label} · depart after ${Planner.dateTimeLabel(scenario.departAfter)}` }),
      ]);
      for (const option of options) {
        const described = Planner.describeTransitOption(scenario, option);
        // Spare time against the deadline and the departure window, as Planner.transitOptions reports them.
        described.minutesBeforeDeadline = Math.round((Planner.parseDateTime(scenario.deadline) - Planner.parseDateTime(option.arrives)) / 60000);
        described.minutesAfterDepartWindow = Math.round((Planner.parseDateTime(option.departs) - Planner.parseDateTime(scenario.departAfter)) / 60000);
        const connection = evaluation.ok ? evaluation.connections.find((item) => item.before === described.label) : null;
        const isLast = leg.id === scenario.legs[scenario.legs.length - 1].id;
        const input = el(this.doc, "input", {
          attrs: { type: "radio", name: `transit-${leg.id}`, value: option.id, "data-option-id": option.id },
        });
        input.checked = option.id === chosenId;
        input.disabled = locked;
        input.addEventListener("change", () => this.uiChooseTransit(leg.id, option.id));
        const badges = el(this.doc, "span", { className: "badge-row" }, [
          el(this.doc, "span", { className: "badge badge-mode", text: described.mode }),
          described.meetsDepartureWindow ? null : el(this.doc, "span", { className: "badge badge-warn", text: "Before departure window" }),
          isLast ? (described.meetsDeadline
            ? el(this.doc, "span", { className: "badge badge-ok", text: `Meets deadline · ${Planner.durationLabel(described.minutesBeforeDeadline)} spare` })
            : el(this.doc, "span", { className: "badge badge-bad", text: `Misses deadline by ${Planner.durationLabel(-described.minutesBeforeDeadline)}` })) : null,
          connection ? (connection.ok
            ? el(this.doc, "span", { className: "badge badge-ok", text: `Connection OK · ${connection.layoverLabel} layover` })
            : el(this.doc, "span", { className: "badge badge-bad", text: `Connection too tight · ${connection.layoverMin < 0 ? "impossible" : `${connection.layoverLabel} of ${connection.requiredMin} min`}` })) : null,
        ]);
        const card = el(this.doc, "label", { className: `option-card${option.id === chosenId ? " is-selected" : ""}${locked ? " is-disabled" : ""}` }, [
          input,
          el(this.doc, "span", { className: "option-body" }, [
            el(this.doc, "span", { className: "option-top" }, [
              el(this.doc, "strong", { className: "option-name", text: described.label }),
              el(this.doc, "span", { className: "option-price", text: `${described.priceLabel} / person` }),
            ]),
            el(this.doc, "span", { className: "option-times", text: `${described.from} ${described.departsClock} → ${described.to} ${described.arrivesClock}${described.arrivesDate !== described.departsDate ? " (+1 day)" : ""} · ${described.durationLabel}` }),
            badges,
            el(this.doc, "span", { className: "option-note", text: `${described.operator} · ${described.notes}` }),
          ]),
        ]);
        fieldset.append(card);
      }
      host.append(fieldset);
    }
  }

  renderStay() {
    const host = this.doc.getElementById("stay-options");
    if (!host) {
      return;
    }
    host.replaceChildren();
    const scenario = this.activeScenario();
    const draft = this.draftFor(scenario.id);
    const locked = Boolean(this.locked[scenario.id]);
    const evaluation = this.evaluationFor(scenario.id);
    const quoted = Planner.stayOptions(scenario.id);
    const lastOption = scenario.transitOptions.find((option) => option.id === draft.transitOptionIds[draft.transitOptionIds.length - 1]);
    const lastLeg = scenario.legs[scenario.legs.length - 1];
    const arrivalCity = lastOption ? (lastOption.toCity || lastLeg.toCity || lastOption.to) : null;
    const preNight = scenario.stayRole === "pre_night";
    const expectedCity = preNight ? scenario.legs[0].fromCity : arrivalCity;
    for (const stay of quoted.stays) {
      const input = el(this.doc, "input", {
        attrs: { type: "radio", name: "stay", value: stay.id, "data-stay-id": stay.id },
      });
      input.checked = stay.id === draft.stayId;
      input.disabled = locked;
      input.addEventListener("change", () => this.uiChooseStay(stay.id));
      const arrival = lastOption ? Planner.describeTransitOption(scenario, lastOption) : null;
      let fitBadge = null;
      if (expectedCity && stay.city !== expectedCity) {
        fitBadge = el(this.doc, "span", { className: "badge badge-bad", text: preNight ? `Wrong city · pre-trip night is in ${expectedCity}` : `Wrong city · route arrives in ${expectedCity}` });
      } else if (preNight) {
        fitBadge = el(this.doc, "span", { className: "badge badge-ok", text: "Near the first departure" });
      } else if (arrival && arrival.arrivesDate === scenario.checkIn && !stay.selfCheckIn && arrival.arrivesClock > stay.checkInClose) {
        fitBadge = el(this.doc, "span", { className: "badge badge-bad", text: `Check-in closes ${stay.checkInClose} · route arrives ${arrival.arrivesClock}` });
      } else if (arrival && arrival.arrivesDate === scenario.checkIn) {
        fitBadge = el(this.doc, "span", { className: "badge badge-ok", text: "Fits this route's arrival" });
      }
      const card = el(this.doc, "label", { className: `option-card${stay.id === draft.stayId ? " is-selected" : ""}${locked ? " is-disabled" : ""}` }, [
        input,
        el(this.doc, "span", { className: "option-body" }, [
          el(this.doc, "span", { className: "option-top" }, [
            el(this.doc, "strong", { className: "option-name", text: stay.name }),
            el(this.doc, "span", { className: "option-price", text: `${stay.totalLabel} total · ${stay.perPersonLabel} / person` }),
          ]),
          el(this.doc, "span", { className: "option-times", text: `${stay.city} · ${stay.type} · ★ ${stay.rating} · ${stay.nights} night(s) × ${stay.roomsNeeded} ${stay.roomsNeeded > 1 ? "rooms" : "room"} · ${stay.nightlyLabel}/night` }),
          el(this.doc, "span", { className: "badge-row" }, [
            el(this.doc, "span", { className: "badge badge-mode", text: stay.roomLabel }),
            el(this.doc, "span", { className: "badge", text: stay.checkInPolicy }),
            fitBadge,
          ]),
          el(this.doc, "span", { className: "option-note", text: `${stay.distanceNote} · ${stay.perks.join(" · ")}` }),
        ]),
      ]);
      host.append(card);
    }
    if (evaluation.ok && evaluation.warnings.length) {
      host.append(el(this.doc, "p", { className: "stay-warning", text: evaluation.warnings.map((issue) => issue.message).join(" ") }));
    }
  }

  renderSplit() {
    const host = this.doc.getElementById("split-content");
    if (!host) {
      return;
    }
    host.replaceChildren();
    const scenario = this.activeScenario();
    const draft = this.draftFor(scenario.id);
    const locked = Boolean(this.locked[scenario.id]);
    const evaluation = this.evaluationFor(scenario.id);
    const budgets = this.budgetsFor(scenario.id);
    if (!evaluation.ok) {
      host.append(el(this.doc, "p", { className: "note", text: evaluation.reason }));
      this.renderLockPanel(null);
      return;
    }
    const strategySelect = el(this.doc, "select", { attrs: { id: "split-strategy", "aria-label": "Cost split strategy" } });
    for (const id of SplitTripData.SPLIT_STRATEGIES) {
      const opt = this.doc.createElement("option");
      opt.value = id;
      opt.textContent = SplitTripData.STRATEGY_LABELS[id];
      if (id === draft.splitStrategy) {
        opt.selected = true;
      }
      strategySelect.append(opt);
    }
    strategySelect.disabled = locked;
    strategySelect.addEventListener("change", () => this.uiChooseStrategy(strategySelect.value));

    const totals = el(this.doc, "div", { className: "cost-cards" }, [
      el(this.doc, "div", { className: "cost-card" }, [el(this.doc, "span", { text: "Grand total" }), el(this.doc, "strong", { text: evaluation.costs.grandTotalLabel })]),
      el(this.doc, "div", { className: "cost-card" }, [el(this.doc, "span", { text: "Transit" }), el(this.doc, "strong", { text: `${evaluation.costs.transitPerPersonLabel} × ${evaluation.costs.travelParty}` })]),
      el(this.doc, "div", { className: "cost-card" }, [el(this.doc, "span", { text: "Stay" }), el(this.doc, "strong", { text: evaluation.costs.stayTotalLabel })]),
    ]);

    const headRow = el(this.doc, "tr", {}, [
      el(this.doc, "th", { text: "Traveler" }),
      el(this.doc, "th", { text: "Transit" }),
      el(this.doc, "th", { text: "Stay share" }),
      el(this.doc, "th", { text: "Total" }),
      el(this.doc, "th", { text: "Budget" }),
      el(this.doc, "th", { text: "Remaining" }),
    ]);
    const rows = evaluation.split.map((row) =>
      el(this.doc, "tr", { className: row.overBudget ? "row-over" : "row-ok" }, [
        el(this.doc, "td", { text: row.label }),
        el(this.doc, "td", { text: row.transitLabel }),
        el(this.doc, "td", { text: row.stayShareLabel }),
        el(this.doc, "td", { text: row.totalLabel }),
        el(this.doc, "td", { text: row.budgetLabel }),
        el(this.doc, "td", { text: row.remainingLabel }),
      ]),
    );
    const table = el(this.doc, "div", { className: "table-wrap" }, [
      el(this.doc, "table", { className: "split-table" }, [
        el(this.doc, "thead", {}, headRow),
        el(this.doc, "tbody", {}, rows),
      ]),
    ]);

    const issueList = el(this.doc, "ul", { className: "issue-list" }, evaluation.issues.map((issue) =>
      el(this.doc, "li", { className: `issue issue-${issue.severity}` }, [
        el(this.doc, "span", {
          className: "issue-tag",
          text: issue.code === "over_budget" ? "Budget" : issue.severity === "conflict" ? "Conflict" : issue.severity === "warning" ? "Budget" : "OK",
        }),
        el(this.doc, "span", { text: issue.message }),
      ]),
    ));

    const suggestions = el(this.doc, "div", { className: "suggestions" });
    if (evaluation.conflicts.length || evaluation.warnings.length) {
      // The two headline budget alternatives are already shown in the banner; do not repeat them here.
      const alternatives = evaluation.overBudget ? Planner.buildAlternatives(scenario.id, evaluation, budgets) : [];
      const altKeys = new Set(alternatives.map((alt) => `${alt.args.transitOptionIds.join("+")}|${alt.args.stayId}|${alt.args.splitStrategy}`));
      const list = Planner.suggestPlans(scenario.id, evaluation, 5, budgets)
        .filter((suggestion) => !altKeys.has(`${suggestion.transitOptionIds.join("+")}|${suggestion.stayId}|${suggestion.splitStrategy}`))
        .slice(0, 3);
      if (list.length) {
        suggestions.append(el(this.doc, "h4", { text: "Consensus agent · suggested fixes" }));
        for (const suggestion of list) {
          const applyButton = el(this.doc, "button", { className: "button button-ghost", attrs: { type: "button" }, text: locked ? "Locked" : "Apply this plan" });
          applyButton.disabled = locked;
          applyButton.addEventListener("click", () => {
            const result = this.selectPlan({
              scenarioId: scenario.id,
              transitOptionIds: suggestion.transitOptionIds,
              stayId: suggestion.stayId,
              splitStrategy: suggestion.splitStrategy,
            });
            if (!result.ok) {
              this.showToast(result.reason);
            } else {
              this.showToast(`Applied: ${suggestion.summary}`);
            }
          });
          suggestions.append(el(this.doc, "div", { className: "suggestion" }, [
            el(this.doc, "div", {}, [
              el(this.doc, "strong", { text: suggestion.allWithinBudget ? "Fits every budget" : "Fewer budget issues" }),
              el(this.doc, "p", { text: suggestion.changes.join(" · ") }),
              el(this.doc, "p", { className: "suggestion-summary", text: suggestion.summary }),
            ]),
            applyButton,
          ]));
        }
      }
    }

    host.append(
      el(this.doc, "div", { className: "split-controls" }, [
        el(this.doc, "label", { className: "select-label" }, [el(this.doc, "span", { text: "Shared stay split" }), strategySelect]),
      ]),
      totals,
      table,
      issueList,
      suggestions,
    );
    this.renderLockPanel(evaluation);
  }

  renderLockPanel(evaluation) {
    const lockedHost = this.doc.getElementById("lock-receipt");
    const status = this.doc.getElementById("lock-status");
    const scenario = this.activeScenario();
    const locked = this.locked[scenario.id];
    if (this.lockButton) {
      this.lockButton.disabled = Boolean(locked) || !evaluation || !evaluation.canLock;
      this.lockButton.textContent = locked ? "Itinerary locked for this session" : "Lock itinerary for this session";
      if (!locked && evaluation && evaluation.ok && evaluation.conflicts.length) {
        this.lockButton.setAttribute("aria-describedby", "lock-status");
      }
    }
    if (this.exportButton) {
      this.exportButton.disabled = !evaluation;
    }
    if (this.copyButton) {
      this.copyButton.disabled = !evaluation;
    }
    if (this.copyResultButton) {
      this.copyResultButton.disabled = !evaluation || !evaluation.ok;
    }
    if (this.shareButton) {
      this.shareButton.disabled = !evaluation || !evaluation.ok;
    }
    if (status) {
      if (locked) {
        status.textContent = `Locked for this session on ${new Date(locked.lockedAt).toLocaleString()} · summary ${locked.ref}. This session itinerary summary cannot be undone on the page; it does not book or pay for anything.`;
      } else if (evaluation && evaluation.overBudget) {
        const verdict = PlannerPage.verdict(evaluation);
        status.textContent = `Locking is blocked: ${verdict.headline}. Every traveler's personal budget is a hard limit — choose one of the two alternatives at the top of the planner first. Nothing has been locked.`;
      } else if (evaluation && evaluation.conflicts.length) {
        status.textContent = "Locking waits until the conflicts above are resolved. Nothing has been locked.";
      } else {
        status.textContent = "Nothing is locked yet. Locking stores this session itinerary summary on the page only (until you reload) and cannot be undone on the page. It never books or pays for a ticket or room.";
      }
    }
    if (lockedHost) {
      lockedHost.replaceChildren();
      if (locked) {
        lockedHost.append(el(this.doc, "pre", { className: "receipt-text", text: locked.summaryText }));
      }
    }
  }

  /** Paint the inline custom budget cap control (navy minimalist, no rebuild while typing). */
  renderBudgetPanel() {
    const host = this.doc.getElementById("budget-customizer");
    if (!host) {
      return;
    }
    host.replaceChildren();
    this.budgetUi = null;
    const scenario = this.activeScenario();
    const locked = Boolean(this.locked[scenario.id]);
    const caps = this.budgetsFor(scenario.id);
    const custom = this.hasCustomBudgets(scenario.id);
    const statusId = "budget-status";
    const state = el(this.doc, "span", { className: `budget-state${custom ? " is-custom" : ""}` });
    const status = el(this.doc, "p", { className: "budget-status", attrs: { id: statusId, role: "status", "aria-live": "polite" } });
    const inputs = {};
    const fields = scenario.travelers.map((traveler) => {
      const input = el(this.doc, "input", {
        className: "budget-input",
        attrs: {
          type: "number",
          min: "0",
          step: "100",
          inputmode: "numeric",
          value: String(caps[traveler.id]),
          "data-traveler-id": traveler.id,
          "aria-label": `${traveler.label} budget cap (${scenario.currency})`,
          "aria-describedby": statusId,
          disabled: locked,
        },
      });
      inputs[traveler.id] = input;
      input.addEventListener("input", () => {
        if (input.value === "") {
          return;
        }
        const value = Number(input.value);
        if (!Number.isFinite(value) || value < 0) {
          return;
        }
        const applied = this.applyBudgets(scenario.id, { [traveler.id]: value });
        if (!applied.ok) {
          this.showToast(applied.reason);
        }
      });
      return el(this.doc, "label", { className: "budget-field" }, [
        el(this.doc, "span", { className: "budget-name", text: traveler.label }),
        el(this.doc, "span", { className: "budget-input-wrap" }, [
          el(this.doc, "span", { className: "budget-currency", text: scenario.currencySymbol, attrs: { "aria-hidden": "true" } }),
          input,
        ]),
      ]);
    });
    const reset = el(this.doc, "button", { className: "button button-ghost button-small", attrs: { type: "button", id: "reset-budgets" }, text: "Reset to sample budgets" });
    reset.disabled = locked || !custom;
    reset.addEventListener("click", () => this.resetBudgets());
    host.append(
      el(this.doc, "div", { className: "budget-head" }, [
        el(this.doc, "div", {}, [
          el(this.doc, "h3", { text: "Your budget caps" }),
          el(this.doc, "p", { className: "panel-hint", text: "Type each traveler's personal budget cap — the banner, split table and lock rule re-check instantly. Personal budget is a hard limit." }),
        ]),
        state,
      ]),
      el(this.doc, "div", { className: "budget-inputs" }, fields),
      el(this.doc, "div", { className: "budget-foot" }, [reset, status]),
    );
    this.budgetUi = { inputs, status, state, reset };
    this.renderBudgetStatus();
  }

  /** Refresh the budget control's state label and status line without rebuilding its inputs. */
  renderBudgetStatus() {
    if (!this.budgetUi) {
      return;
    }
    const scenario = this.activeScenario();
    const evaluation = this.evaluationFor(scenario.id);
    const custom = this.hasCustomBudgets(scenario.id);
    if (this.budgetUi.state) {
      this.budgetUi.state.textContent = custom ? "Custom budgets" : "Sample budgets";
      this.budgetUi.state.className = `budget-state${custom ? " is-custom" : ""}`;
    }
    if (this.budgetUi.reset) {
      this.budgetUi.reset.disabled = Boolean(this.locked[scenario.id]) || !custom;
    }
    if (this.budgetUi.status) {
      if (!evaluation.ok) {
        this.budgetUi.status.textContent = evaluation.reason;
      } else if (evaluation.overBudget) {
        this.budgetUi.status.textContent = `${evaluation.overBudgetRows.map((row) => row.text).join(" · ")} — lock blocked.`;
      } else if (evaluation.conflicts.length) {
        this.budgetUi.status.textContent = `Conflicts: ${evaluation.conflicts.length} — lock blocked.`;
      } else {
        this.budgetUi.status.textContent = `All ${scenario.travelers.length} traveler${scenario.travelers.length > 1 ? "s" : ""} within budget — ready to lock.`;
      }
    }
  }
}

/** Starts the planning page. index.html loads this module. */
export class App {
  /** The running page, set when this module loads in a browser. */
  static page = null;

  /**
   * Create the page controller and start it.
   *
   * @param {Document} doc the page's document
   * @return {PlannerPage} the running page
   */
  static start(doc) {
    const page = new PlannerPage(doc);
    page.start();
    return page;
  }
}

if (typeof document !== "undefined") {
  App.page = App.start(document);
  if (typeof window !== "undefined") {
    // Handy for the browser console and for smoke checks; holds no secrets.
    window.__splittrip = App;
  }
}

export { Planner, SplitTripData };
