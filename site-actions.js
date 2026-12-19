// Registers SplitTrip's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
//
// Each action wraps a method on App.page (js/app.js), so the assistant and the page's
// own buttons share one dataset, one draft and one set of rules. Operations return
// {ok:false, reason} when they refuse input, before changing anything, and throw only on
// unexpected failures. A throw is reported as "unknown".
// js/app.js is imported by the same URL that index.html loads it from, so there is one
// page state.
import { App } from "./js/app.js";
import { Planner } from "./js/planner.js";
import { SplitTripData } from "./js/splittrip-data.js";

/**
 * Describes SplitTrip's operations as actions the agents can call.
 */
class SiteActions {
  /** Register every site action with the runtime. */
  static registerActions(actions) {
    actions.register(SiteActions.readStateAction());
    actions.register(SiteActions.transitOptionsAction());
    actions.register(SiteActions.stayOptionsAction());
    actions.register(SiteActions.quotePlanAction());
    actions.register(SiteActions.selectPlanAction());
    actions.register(SiteActions.finalizeTripAction());
  }

  /** Scenario ids for enums. */
  static scenarioIds() {
    return Planner.scenarioIds();
  }

  /** Describe the read action that returns the page's data and current state. */
  static readStateAction() {
    return {
      name: "get_trip_state",
      description:
        "Read the three built-in trip scenarios (travelers and their per-person budgets, route, departure window, hard deadline, stay dates), the page's current version, the active scenario's selected routes, stay and split with its cost summary, any locked summaries, and what this static demo cannot do. Call it at the start of a request and again in each turn that needs the current selection: the visitor can also use the page. Option ids and stay details come from website_get_transit_options and website_get_stay_options.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: SiteActions.readState,
    };
  }

  /** Return a fresh copy of the page state. */
  static readState() {
    return App.page.readState();
  }

  /** Describe the route agent's grounded read: transit options per leg. */
  static transitOptionsAction() {
    return {
      name: "get_transit_options",
      description:
        "Read every train, bus and no-travel option for each leg of one scenario: operator, from/to stations, departure and arrival times, duration, fare per person, notes, and whether the option leaves inside the scenario's departure window and arrives before its hard deadline. It reads only; it does not change the page or pick anything. Returns ok false with the list of real scenario ids for an unknown scenario.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["scenarioId"],
        properties: {
          scenarioId: {
            type: "string",
            enum: SiteActions.scenarioIds(),
            description: "Scenario id from website_get_trip_state.",
          },
        },
      },
      execute: SiteActions.transitOptions,
    };
  }

  /** Read the transit options through the planning engine. */
  static transitOptions(args) {
    return App.page.getTransitOptions(args.scenarioId);
  }

  /** Describe the stay agent's grounded read: stays with costs and check-in rules. */
  static stayOptionsAction() {
    return {
      name: "get_stay_options",
      description:
        "Read every stay for one scenario: city, type, rating, nightly rate, room capacity, how many rooms the travel party needs, nights, total stay cost, cost per person, check-in hours, whether it has self check-in, distance to transport and perks. It reads only; it does not change the page or pick anything. Returns ok false with the real scenario ids for an unknown scenario.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["scenarioId"],
        properties: {
          scenarioId: {
            type: "string",
            enum: SiteActions.scenarioIds(),
            description: "Scenario id from website_get_trip_state.",
          },
        },
      },
      execute: SiteActions.stayOptions,
    };
  }

  /** Read the stay options through the planning engine. */
  static stayOptions(args) {
    return App.page.getStayOptions(args.scenarioId);
  }

  /** Describe the consensus agent's grounded read: evaluate and price a whole plan. */
  static quotePlanAction() {
    return {
      name: "quote_plan",
      description:
        "Evaluate a complete plan without changing the page: connection times, the deadline check, stay city and check-in fit, total cost, the per-traveler cost split against each budget, every conflict, canLock, the page version and concrete fixes. Each traveler's personal budget is a HARD constraint: any over-budget traveler is reported as an over_budget conflict, sets overBudget true and makes canLock false. The visitor can type custom budget caps per traveler on the page; website_get_trip_state reports them and this tool uses those caps. When over budget, alternatives returns up to two fixes with computed amounts: switch_stay (same routes and split strategy with a cheaper stay, with the saving) and change_split (same routes and stay with another split strategy, with each traveler's new total and change). suggestions lists up to three other conflict-free plans. Omitted fields use the page's current draft for that scenario. The top status banner, the lock button and website_finalize_trip use this same verdict (overBudget, conflicts, canLock). Pass version as expectedVersion to website_finalize_trip. Call it to compare or explain plans, and in the same turn before website_finalize_trip.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["scenarioId"],
        properties: {
          scenarioId: {
            type: "string",
            enum: SiteActions.scenarioIds(),
            description: "Scenario id from website_get_trip_state.",
          },
          transitOptionIds: {
            type: "array",
            maxItems: 3,
            items: { type: "string", enum: Planner.allTransitOptionIds() },
            description: "One option id per leg in leg order, from website_get_transit_options. Omit to use the page's current routes.",
          },
          stayId: {
            type: "string",
            enum: Planner.allStayIds(),
            description: "Stay id from website_get_stay_options. Omit to use the page's current stay.",
          },
          splitStrategy: {
            type: "string",
            enum: SplitTripData.SPLIT_STRATEGIES.slice(),
            description: "How the shared stay cost is split: equal, or budget_weighted (in proportion to each traveler's budget). Omit to use the page's current choice.",
          },
        },
      },
      execute: SiteActions.quotePlan,
    };
  }

  /** Quote a plan through the page controller. */
  static quotePlan(args) {
    return App.page.quotePlan(args);
  }

  /** Describe the reversible write that applies a plan to the page's draft. */
  static selectPlanAction() {
    return {
      name: "select_plan",
      description:
        "Apply a plan to the page so the visitor sees it in the planner: switches to that scenario and sets the routes, stay and split strategy given. Only the fields you pass change. It changes the page draft only (the visitor can change it back on the page), increments the page version, and returns the updated quote with its conflicts, overBudget, canLock and alternatives. An over-budget plan can be drafted but not locked. It does not lock or book anything. Refuses when that scenario is already locked.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["scenarioId"],
        properties: {
          scenarioId: {
            type: "string",
            enum: SiteActions.scenarioIds(),
            description: "Scenario id from website_get_trip_state.",
          },
          transitOptionIds: {
            type: "array",
            maxItems: 3,
            items: { type: "string", enum: Planner.allTransitOptionIds() },
            description: "One option id per leg in leg order, from website_get_transit_options.",
          },
          stayId: {
            type: "string",
            enum: Planner.allStayIds(),
            description: "Stay id from website_get_stay_options.",
          },
          splitStrategy: {
            type: "string",
            enum: SplitTripData.SPLIT_STRATEGIES.slice(),
            description: "equal, or budget_weighted (in proportion to each traveler's budget).",
          },
        },
      },
      execute: SiteActions.selectPlan,
    };
  }

  /** Apply a plan through the page controller. */
  static selectPlan(args) {
    return App.page.selectPlan(args);
  }

  /** Describe the irreversible action: lock the session itinerary summary. */
  static finalizeTripAction() {
    return {
      name: "finalize_trip",
      description:
        "Lock the active scenario's session itinerary summary on the page: routes, stay, split strategy, per-person totals and a summary reference. This is irreversible on the page: a locked summary cannot be changed again. The browser asks the visitor to confirm and shows the details first. In the turn you call it, first call website_select_plan (if the visitor chose a new plan) and website_quote_plan and wait for their results: this needs the current page version and a plan with canLock true. Before locking, the site re-checks expectedVersion, the scenario and every rule, including that every traveler is within their personal budget (including any custom budget caps typed on the page). It refuses a stale expectedVersion, another scenario, any conflict (including an over-budget traveler, with the reason and the two alternatives), or an already locked scenario. It books and pays for nothing.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["expectedVersion"],
        properties: {
          expectedVersion: {
            type: "integer",
            minimum: 0,
            maximum: 1000000,
            description: "The page version from website_quote_plan or website_get_trip_state in this turn.",
          },
          scenarioId: {
            type: "string",
            enum: SiteActions.scenarioIds(),
            description: "Optional: the scenario you quoted. The lock is refused if the page is showing another scenario.",
          },
        },
      },
      execute: SiteActions.finalizeTrip,
    };
  }

  /** Lock the summary through the page controller. */
  static finalizeTrip(args) {
    return App.page.finalizeTrip(args);
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
