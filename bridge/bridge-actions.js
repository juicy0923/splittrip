// The one action SplitTrip shares with other agent sites through its action bridge:
// a READ-ONLY quote_plan. bridge/agent-manifest.json loads this module in the bridge
// frame, which has no planner page and no page state.
//
// Security boundary:
// - Only quote_plan is registered here. select_plan, finalize_trip and any lock or
//   draft change are NEVER exposed to another site; this module imports only the pure
//   planner and the sample dataset, never js/app.js, site-actions.js or site.js.
// - Inputs are restricted to exactly four fields: scenarioId, transitId, stayId,
//   splitMode. The schema rejects any additional property.
// - callerOrigins lists the exact origins allowed to call the bridge (the live GitHub
//   Pages origin and the two loopback development origins). A partner site on a
//   separate HTTPS origin needs its origin added here before it can call the bridge.
// - The result reuses Planner.evaluatePlan / Planner.buildAlternatives / Planner.verdict
//   unchanged, so the numbers match the planner page exactly.
import { Planner } from "../js/planner.js";
import { SplitTripData } from "../js/splittrip-data.js";

/** The read-only bridge shared with other agent sites. */
export class BridgeActions {
  /**
   * Sites allowed to call this bridge, as exact origins. The live demo is served from
   * https://juicy0923.github.io/splittrip/; 127.0.0.1:8088 is the local SplitTrip server
   * and 127.0.0.1:8089 is the local cross-origin test caller. A companion site on a
   * different HTTPS origin must be added here explicitly.
   */
  static CALLER_ORIGINS = [
    "https://juicy0923.github.io",
    "http://127.0.0.1:8089",
    "http://127.0.0.1:8088",
  ];

  /** The only fields the bridge accepts. */
  static INPUT_FIELDS = ["scenarioId", "transitId", "stayId", "splitMode"];

  /**
   * Register the shared read with the bridge's registry.
   *
   * @param {Object} actions registry facade with a register(definition) method
   */
  static registerActions(actions) {
    actions.register(BridgeActions.quotePlanAction());
  }

  /** Describe the read-only quote action. */
  static quotePlanAction() {
    return {
      name: "quote_plan",
      description:
        "Read-only cross-site quote: price one SplitTrip sample plan and split the cost against each traveler's personal budget (a hard limit). " +
        "Returns overBudget, canLock, verdict, grandtotal (grandTotal/grandTotalLabel), overBudgetTravelers, perPerson shares and, when someone is over budget, up to two computed alternatives (switch_stay, change_split). " +
        "It uses only the four inputs scenarioId, transitId, stayId and splitMode and the planner's sample budgets. It reads only: it cannot change a draft, lock a summary, book or pay for anything.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.CALLER_ORIGINS,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["scenarioId", "transitId", "stayId", "splitMode"],
        properties: {
          scenarioId: {
            type: "string",
            enum: Planner.scenarioIds(),
            description: "Scenario id: gangneung_weekend, tokyo_osaka_split or gwangju_wonju_commute.",
          },
          transitId: {
            type: "string",
            minLength: 1,
            maxLength: 200,
            description:
              "Transit option id for the scenario's leg (for example \"nozomi_205\"). " +
              "For a two-leg scenario, join one option id per leg in leg order with \"+\" (for example \"ktx_501+ktx_709\").",
          },
          stayId: {
            type: "string",
            enum: Planner.allStayIds(),
            description: "Stay id from the scenario's stays (for example \"namba_river_hotel\").",
          },
          splitMode: {
            type: "string",
            enum: SplitTripData.SPLIT_STRATEGIES.slice(),
            description: "\"equal\" or \"budget_weighted\" (split the shared stay cost in proportion to each traveler's budget).",
          },
        },
      },
      execute: BridgeActions.quotePlan,
    };
  }

  /** An error response that still carries the documented response shape. */
  static errorResponse(args, reason) {
    const safe = args && typeof args === "object" ? args : {};
    return {
      ok: false,
      scenarioId: typeof safe.scenarioId === "string" ? safe.scenarioId : null,
      transitId: typeof safe.transitId === "string" ? safe.transitId : null,
      stayId: typeof safe.stayId === "string" ? safe.stayId : null,
      splitMode: typeof safe.splitMode === "string" ? safe.splitMode : null,
      overBudget: false,
      canLock: false,
      verdict: { state: "error", headline: "Invalid quote request", detail: ` · ${reason}`, canLock: false },
      grandTotal: null,
      grandTotalLabel: "",
      overBudgetTravelers: [],
      perPerson: [],
      alternatives: [],
      reason,
    };
  }

  /**
   * Quote one plan, read-only, using the planner's own evaluation.
   *
   * @param {Object} args {scenarioId, transitId, stayId, splitMode}
   * @return {Object} the documented response JSON
   */
  static quotePlan(args) {
    const safe = args && typeof args === "object" ? args : {};
    const allowed = new Set(BridgeActions.INPUT_FIELDS);
    const extra = Object.keys(safe).filter((key) => !allowed.has(key));
    if (extra.length) {
      return BridgeActions.errorResponse(safe, `Unexpected field(s): ${extra.join(", ")}. Allowed fields: ${BridgeActions.INPUT_FIELDS.join(", ")}.`);
    }
    const { scenarioId, transitId, stayId, splitMode } = safe;
    if (typeof scenarioId !== "string" || typeof transitId !== "string" || typeof stayId !== "string" || typeof splitMode !== "string") {
      return BridgeActions.errorResponse(safe, `quote_plan needs string fields: ${BridgeActions.INPUT_FIELDS.join(", ")}.`);
    }
    if (!SplitTripData.SPLIT_STRATEGIES.includes(splitMode)) {
      return BridgeActions.errorResponse(safe, `Unknown splitMode "${splitMode}". Use "equal" or "budget_weighted".`);
    }
    const transitOptionIds = transitId.split("+").map((value) => value.trim()).filter(Boolean);
    const evaluation = Planner.evaluatePlan(scenarioId, transitOptionIds, stayId, splitMode);
    if (!evaluation.ok) {
      return BridgeActions.errorResponse(safe, evaluation.reason);
    }
    const alternatives = evaluation.overBudget
      ? Planner.buildAlternatives(scenarioId, evaluation, null)
      : [];
    return {
      ok: true,
      scenarioId,
      transitId,
      stayId,
      splitMode,
      overBudget: evaluation.overBudget,
      canLock: evaluation.canLock,
      verdict: Planner.verdict(evaluation),
      grandTotal: evaluation.costs.grandTotal,
      grandTotalLabel: evaluation.costs.grandTotalLabel,
      overBudgetTravelers: evaluation.overBudgetRows.map((row) => ({
        travelerId: row.travelerId,
        label: row.label,
        name: row.name,
        budgetLabel: row.budgetLabel,
        totalLabel: row.totalLabel,
        overBy: row.overBy,
        overByLabel: row.overByLabel,
        text: row.text,
      })),
      perPerson: evaluation.split.map((row) => ({
        travelerId: row.travelerId,
        label: row.label,
        name: row.name,
        budget: row.budgetPerPerson,
        budgetLabel: row.budgetLabel,
        transit: row.transit,
        transitLabel: row.transitLabel,
        stayShare: row.stayShare,
        stayShareLabel: row.stayShareLabel,
        total: row.total,
        totalLabel: row.totalLabel,
        remaining: row.remaining,
        remainingLabel: row.remainingLabel,
        overBudget: row.overBudget,
        overBy: row.overBy,
        overByLabel: row.overByLabel,
      })),
      alternatives: alternatives.map((alt) => ({
        id: alt.id,
        label: alt.label,
        detail: alt.detail,
        save: alt.save,
        saveLabel: alt.saveLabel,
        stayId: alt.stayId,
        stayName: alt.stayName,
        grandTotalLabel: alt.grandTotalLabel,
        perPerson: alt.perPerson,
        args: alt.args,
      })),
    };
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = BridgeActions.registerActions;
