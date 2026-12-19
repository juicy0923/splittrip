// SplitTrip's planning engine. Pure functions: no DOM, no network, no model.
//
// The page and the agent actions both call these functions, so the visitor's own
// clicks and the assistant's website_* tools always follow the same rules.

import { SplitTripData } from "./splittrip-data.js";

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** SplitTrip's planning engine. */
export class Planner {
  /** Return the scenario with this id, or null. */
  static scenario(scenarioId) {
    return SplitTripData.SCENARIOS.find((item) => item.id === scenarioId) || null;
  }

  /** The three sample scenario ids. */
  static scenarioIds() {
    return SplitTripData.SCENARIOS.map((item) => item.id);
  }

  /** Every transit option id in the dataset, for argument schemas. */
  static allTransitOptionIds() {
    const ids = [];
    for (const scenario of SplitTripData.SCENARIOS) {
      for (const option of scenario.transitOptions) {
        ids.push(option.id);
      }
    }
    return ids;
  }

  /** Every stay id in the dataset, for argument schemas. */
  static allStayIds() {
    const ids = [];
    for (const scenario of SplitTripData.SCENARIOS) {
      for (const stay of scenario.stays) {
        ids.push(stay.id);
      }
    }
    return ids;
  }

  /** Parse "YYYY-MM-DDTHH:MM" as a local wall-clock time, in UTC milliseconds. */
  static parseDateTime(value) {
    if (typeof value !== "string") {
      return null;
    }
    const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
    if (!match) {
      return null;
    }
    return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4]), Number(match[5]));
  }

  /** Parse "YYYY-MM-DD" as a local date, in UTC milliseconds. */
  static parseDate(value) {
    if (typeof value !== "string") {
      return null;
    }
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) {
      return null;
    }
    return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }

  /** "Fri, Jan 15" for a local date "2027-01-15". */
  static dayLabel(dateValue) {
    const ms = typeof dateValue === "string" && dateValue.includes("T") ? Planner.parseDateTime(dateValue) : Planner.parseDate(dateValue);
    if (ms === null) {
      return String(dateValue);
    }
    const date = new Date(ms);
    return `${DAY_NAMES[date.getUTCDay()]}, ${MONTH_NAMES[date.getUTCMonth()]} ${date.getUTCDate()}`;
  }

  /** "Fri, Jan 15 · 18:00" for a local timestamp. */
  static dateTimeLabel(value) {
    const ms = Planner.parseDateTime(value);
    if (ms === null) {
      return String(value);
    }
    const date = new Date(ms);
    const hh = String(date.getUTCHours()).padStart(2, "0");
    const mm = String(date.getUTCMinutes()).padStart(2, "0");
    return `${Planner.dayLabel(value)} · ${hh}:${mm}`;
  }

  /** "18:00" clock part of a local timestamp. */
  static clockOf(value) {
    return typeof value === "string" && value.length >= 16 ? value.slice(11, 16) : "";
  }

  /** Date part "YYYY-MM-DD" of a local timestamp. */
  static dateOf(value) {
    return typeof value === "string" ? value.slice(0, 10) : "";
  }

  /** Whole days from one local date to another. */
  static daysBetween(fromDate, toDate) {
    const from = Planner.parseDate(fromDate);
    const to = Planner.parseDate(toDate);
    if (from === null || to === null) {
      return 0;
    }
    return Math.round((to - from) / 86400000);
  }

  /** Format an integer amount in the scenario's currency, such as "₩58,000". */
  static money(amount, scenario) {
    const symbol = scenario ? scenario.currencySymbol : "";
    const value = Math.round(Number(amount) || 0);
    const sign = value < 0 ? "-" : "";
    const digits = String(Math.abs(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return `${sign}${symbol}${digits}`;
  }

  /** "Traveler A" -> "A", for compact verdicts such as "A is ¥1,237 over budget". */
  static shortLabel(label) {
    const text = String(label === undefined || label === null ? "" : label).replace(/^Traveler\s+/i, "").trim();
    return text || String(label);
  }

  /** "118 min" or "1 h 58 min". */
  static durationLabel(minutes) {
    const total = Math.max(0, Math.round(minutes));
    if (total < 60) {
      return `${total} min`;
    }
    const hours = Math.floor(total / 60);
    const rest = total % 60;
    return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
  }

  /** A stay's computed room count, total and label for one scenario. */
  static stayQuote(scenario, stay) {
    const travelers = scenario.travelers.length;
    const nights = Planner.daysBetween(scenario.checkIn, scenario.checkOut);
    const roomsNeeded = Math.max(1, Math.ceil(travelers / stay.roomCapacity));
    const total = stay.nightly * nights * roomsNeeded;
    return {
      id: stay.id,
      name: stay.name,
      city: stay.city,
      type: stay.type,
      rating: stay.rating,
      nightly: stay.nightly,
      nightlyLabel: Planner.money(stay.nightly, scenario),
      nights,
      roomsNeeded,
      roomLabel: stay.roomLabel,
      roomCapacity: stay.roomCapacity,
      total,
      totalLabel: Planner.money(total, scenario),
      perPersonLabel: Planner.money(Math.round(total / travelers), scenario),
      checkIn: stay.checkIn,
      checkOut: stay.checkOut,
      checkInClose: stay.checkInClose,
      selfCheckIn: stay.selfCheckIn,
      checkInPolicy: stay.selfCheckIn
        ? `Self check-in with door code, any time (standard check-in ${stay.checkIn}, check-out ${stay.checkOut})`
        : `Check-in ${stay.checkIn}–${stay.checkInClose}, check-out ${stay.checkOut}`,
      distanceMin: stay.distanceMin,
      distanceNote: stay.distanceNote,
      perks: stay.perks.slice(),
    };
  }

  /**
   * List every scenario with the facts a traveler picks by.
   *
   * @return {Array} scenario summaries
   */
  static scenarioSummaries() {
    return SplitTripData.SCENARIOS.map((scenario) => ({
      id: scenario.id,
      title: scenario.title,
      kind: scenario.kind,
      tagline: scenario.tagline,
      currency: scenario.currency,
      travelers: scenario.travelers.map((traveler) => ({
        id: traveler.id,
        label: traveler.label,
        budgetPerPerson: traveler.budgetPerPerson,
        budgetPerPersonLabel: Planner.money(traveler.budgetPerPerson, scenario),
      })),
      legs: scenario.legs.map((leg) => `${leg.fromCity} → ${leg.toCity}`),
      departAfter: Planner.dateTimeLabel(scenario.departAfter),
      deadline: Planner.dateTimeLabel(scenario.deadline),
      deadlineLabel: scenario.deadlineLabel,
      stay: scenario.stayNightLabel,
      checkIn: scenario.checkIn,
      checkOut: scenario.checkOut,
    }));
  }

  /** One transit option with its labels and its window/deadline flags. */
  static describeTransitOption(scenario, option) {
    const leg = scenario.legs.find((item) => item.id === option.legId);
    const departsMs = Planner.parseDateTime(option.departs);
    const arrivesMs = Planner.parseDateTime(option.arrives);
    const departWindowMs = Planner.parseDateTime(scenario.departAfter);
    const deadlineMs = Planner.parseDateTime(scenario.deadline);
    const isFirstLeg = Boolean(leg && leg.appliesDepartWindow);
    const isLastLeg = option.legId === scenario.legs[scenario.legs.length - 1].id;
    const beforeWindow = isFirstLeg && departsMs < departWindowMs;
    const arrivesAfterDeadline = isLastLeg && arrivesMs > deadlineMs;
    return {
      id: option.id,
      legId: option.legId,
      mode: option.mode,
      label: option.label,
      operator: option.operator,
      from: option.from,
      to: option.to,
      toCity: option.toCity || (leg ? leg.toCity : null),
      departs: option.departs,
      arrives: option.arrives,
      departsLabel: Planner.dateTimeLabel(option.departs),
      arrivesLabel: Planner.dateTimeLabel(option.arrives),
      durationMin: option.durationMin,
      durationLabel: Planner.durationLabel(option.durationMin),
      pricePerPerson: option.pricePerPerson,
      priceLabel: Planner.money(option.pricePerPerson, scenario),
      transfers: option.transfers,
      notes: option.notes,
      meetsDepartureWindow: !beforeWindow,
      meetsDeadline: !arrivesAfterDeadline,
      arrivesDate: Planner.dateOf(option.arrives),
      departsDate: Planner.dateOf(option.departs),
      arrivesClock: Planner.clockOf(option.arrives),
      departsClock: Planner.clockOf(option.departs),
    };
  }

  /**
   * Read a scenario's routes: every leg with its options, window and deadline flags.
   *
   * @return {Object} {ok, scenario, ...} or {ok:false, reason}
   */
  static transitOptions(scenarioId) {
    const scenario = Planner.scenario(scenarioId);
    if (!scenario) {
      return { ok: false, reason: `Unknown scenario "${scenarioId}". Use one of: ${Planner.scenarioIds().join(", ")}.` };
    }
    const deadlineMs = Planner.parseDateTime(scenario.deadline);
    const departWindowMs = Planner.parseDateTime(scenario.departAfter);
    return {
      ok: true,
      scenarioId: scenario.id,
      title: scenario.title,
      currency: scenario.currency,
      dataNote: SplitTripData.DATA_NOTE,
      departAfter: scenario.departAfter,
      departAfterLabel: Planner.dateTimeLabel(scenario.departAfter),
      deadline: scenario.deadline,
      deadlineLabel: Planner.dateTimeLabel(scenario.deadline),
      deadlineNote: scenario.deadlineLabel,
      transferRule: { ...scenario.transfer },
      legs: scenario.legs.map((leg) => ({
        id: leg.id,
        label: leg.label,
        fromCity: leg.fromCity,
        toCity: leg.toCity,
        options: scenario.transitOptions
          .filter((option) => option.legId === leg.id)
          .map((option) => {
            const described = Planner.describeTransitOption(scenario, option);
            const arrivesMs = Planner.parseDateTime(option.arrives);
            const departsMs = Planner.parseDateTime(option.departs);
            described.minutesBeforeDeadline = Math.round((deadlineMs - arrivesMs) / 60000);
            described.minutesAfterDepartWindow = Math.round((departsMs - departWindowMs) / 60000);
            return described;
          }),
      })),
    };
  }

  /**
   * Read a scenario's stays with nights, rooms needed, total and per-person cost.
   *
   * @return {Object} {ok, ...} or {ok:false, reason}
   */
  static stayOptions(scenarioId) {
    const scenario = Planner.scenario(scenarioId);
    if (!scenario) {
      return { ok: false, reason: `Unknown scenario "${scenarioId}". Use one of: ${Planner.scenarioIds().join(", ")}.` };
    }
    const nights = Planner.daysBetween(scenario.checkIn, scenario.checkOut);
    return {
      ok: true,
      scenarioId: scenario.id,
      title: scenario.title,
      currency: scenario.currency,
      dataNote: SplitTripData.DATA_NOTE,
      checkIn: scenario.checkIn,
      checkOut: scenario.checkOut,
      nightLabel: scenario.stayNightLabel,
      nights,
      travelers: scenario.travelers.length,
      stays: scenario.stays.map((stay) => Planner.stayQuote(scenario, stay)),
    };
  }

  /**
   * Split a shared amount among travelers.
   *
   * @param {number} total shared amount, integer units
   * @param {Array} travelers scenario travelers with budgetPerPerson
   * @param {string} strategy "equal" or "budget_weighted"
   * @return {Array} shares, one integer per traveler, adding up to total
   */
  static splitShares(total, travelers, strategy) {
    const count = travelers.length;
    if (count === 0) {
      return [];
    }
    if (strategy === "budget_weighted") {
      const budgetSum = travelers.reduce((sum, traveler) => sum + traveler.budgetPerPerson, 0);
      if (budgetSum <= 0) {
        return Planner.splitShares(total, travelers, "equal");
      }
      const exact = travelers.map((traveler) => (total * traveler.budgetPerPerson) / budgetSum);
      const floors = exact.map((value) => Math.floor(value + 1e-9));
      let leftover = total - floors.reduce((sum, value) => sum + value, 0);
      const order = exact
        .map((value, index) => ({ index, frac: value - Math.floor(value + 1e-9) }))
        .sort((a, b) => (b.frac - a.frac) || (a.index - b.index));
      for (const item of order) {
        if (leftover <= 0) {
          break;
        }
        floors[item.index] += 1;
        leftover -= 1;
      }
      // Any rounding slack (never expected) goes to the last traveler.
      if (leftover !== 0) {
        floors[count - 1] += leftover;
      }
      return floors;
    }
    const base = Math.floor(total / count);
    let remainder = total - base * count;
    const shares = [];
    for (let index = 0; index < count; index += 1) {
      const extra = remainder > 0 ? 1 : 0;
      remainder -= extra;
      shares.push(base + extra);
    }
    return shares;
  }

  /** Resolve and validate one plan's choices. */
  static resolveChoices(scenario, transitOptionIds, stayId) {
    const ids = Array.isArray(transitOptionIds) ? transitOptionIds : [];
    if (ids.length !== scenario.legs.length) {
      return {
        ok: false,
        reason: `Pick exactly one transit option for each of the ${scenario.legs.length} leg(s) in ${scenario.title}. Received ${ids.length}.`,
      };
    }
    const chosen = [];
    const seen = new Set();
    for (const leg of scenario.legs) {
      const matches = ids
        .map((id) => scenario.transitOptions.find((option) => option.id === id))
        .filter((option) => option && option.legId === leg.id);
      if (matches.length !== 1) {
        return {
          ok: false,
          reason: `Leg "${leg.label}" needs exactly one option id from website_get_transit_options. Received: ${ids.join(", ")}.`,
        };
      }
      if (seen.has(matches[0].id)) {
        return { ok: false, reason: `Option ${matches[0].id} was listed twice.` };
      }
      seen.add(matches[0].id);
      chosen.push(matches[0]);
    }
    const stay = scenario.stays.find((item) => item.id === stayId);
    if (!stay) {
      return {
        ok: false,
        reason: `Unknown stay "${stayId}" for ${scenario.title}. Use a stay id from website_get_stay_options.`,
      };
    }
    return { ok: true, options: chosen, stay };
  }

  /**
   * Travelers with their effective personal budget caps. A visitor can type custom caps
   * on the sample trip screen; those override the sample budget for one traveler id.
   * Anything else (missing, non-numeric or negative) falls back to the sample budget.
   *
   * @param {Object} scenario the scenario
   * @param {Object|null} budgets optional map { travelerId: number }
   * @return {Array} travelers with budgetPerPerson set to the effective cap
   */
  static travelersWithBudgets(scenario, budgets) {
    return scenario.travelers.map((traveler) => {
      const raw = budgets && Object.hasOwn(budgets, traveler.id) ? Number(budgets[traveler.id]) : NaN;
      const budget = Number.isFinite(raw) && raw >= 0 ? Math.round(raw) : traveler.budgetPerPerson;
      return { ...traveler, budgetPerPerson: budget, customBudget: budget !== traveler.budgetPerPerson };
    });
  }

  /**
   * Evaluate a complete plan: connections, deadline, stay fit, costs and the split.
   *
   * @param {string} scenarioId the scenario
   * @param {Array} transitOptionIds one option id per leg
   * @param {string} stayId the stay id
   * @param {string} strategy "equal" or "budget_weighted"
   * @param {Object|null} budgets optional custom budget caps { travelerId: number }
   * @return {Object} {ok:true, ...} or {ok:false, reason}
   */
  static evaluatePlan(scenarioId, transitOptionIds, stayId, strategy, budgets = null) {
    const scenario = Planner.scenario(scenarioId);
    if (!scenario) {
      return { ok: false, reason: `Unknown scenario "${scenarioId}". Use one of: ${Planner.scenarioIds().join(", ")}.` };
    }
    const splitStrategy = SplitTripData.SPLIT_STRATEGIES.includes(strategy) ? strategy : "equal";
    const resolved = Planner.resolveChoices(scenario, transitOptionIds, stayId);
    if (!resolved.ok) {
      return resolved;
    }
    const { options, stay } = resolved;
    const issues = [];
    const departureWindowMs = Planner.parseDateTime(scenario.departAfter);

    // 1. Departure window on the first leg.
    const first = options[0];
    const firstLeg = scenario.legs[0];
    if (firstLeg.appliesDepartWindow && Planner.parseDateTime(first.departs) < departureWindowMs) {
      issues.push({
        code: "departure_window",
        severity: "conflict",
        message: `${first.label} leaves ${Planner.dateTimeLabel(first.departs)}, before the departure window opens at ${Planner.dateTimeLabel(scenario.departAfter)}.`,
      });
    }

    // 2. Connections between legs.
    const connections = [];
    for (let index = 0; index < options.length - 1; index += 1) {
      const prev = options[index];
      const next = options[index + 1];
      const layoverMin = Math.round((Planner.parseDateTime(next.departs) - Planner.parseDateTime(prev.arrives)) / 60000);
      const stationChange = prev.to !== next.from;
      const stationExtra = stationChange ? scenario.transfer.stationChangeExtraMin : 0;
      const requiredMin = scenario.transfer.minTransferMin + stationExtra;
      const ok = layoverMin >= requiredMin;
      connections.push({
        after: prev.label,
        before: next.label,
        fromStation: prev.to,
        toStation: next.from,
        stationChange,
        layoverMin,
        layoverLabel: layoverMin < 0 ? "arrives after departure" : Planner.durationLabel(layoverMin),
        requiredMin,
        ok,
        note: stationChange
          ? `${prev.to} → ${next.from}: ${scenario.transfer.minTransferMin} min transfer + ${scenario.transfer.stationChangeExtraMin} min station change = ${requiredMin} min needed`
          : `${prev.to}: ${scenario.transfer.minTransferMin} min transfer needed`,
      });
      if (layoverMin < 0) {
        issues.push({
          code: "connection_impossible",
          severity: "conflict",
          message: `Connection impossible: ${next.label} leaves ${next.from} at ${Planner.clockOf(next.departs)}, before ${prev.label} arrives at ${prev.to} at ${Planner.clockOf(prev.arrives)}.`,
        });
      } else if (!ok) {
        issues.push({
          code: "connection_too_tight",
          severity: "conflict",
          message: `Connection too tight: ${layoverMin} min between ${prev.label} (arrives ${Planner.clockOf(prev.arrives)}, ${prev.to}) and ${next.label} (leaves ${Planner.clockOf(next.departs)}, ${next.from}); ${requiredMin} min needed.`,
        });
      } else {
        issues.push({
          code: "connection_ok",
          severity: "info",
          message: `Connection OK: ${layoverMin} min layover, ${next.from}${stationChange ? ` (from ${prev.to})` : ""}; ${requiredMin} min needed.`,
        });
      }
    }

    // 3. Final arrival against the deadline.
    const last = options[options.length - 1];
    const arrivalMs = Planner.parseDateTime(last.arrives);
    const deadlineMs = Planner.parseDateTime(scenario.deadline);
    const marginMin = Math.round((deadlineMs - arrivalMs) / 60000);
    const meetsDeadline = marginMin >= 0;
    if (!meetsDeadline) {
      issues.push({
        code: "deadline_missed",
        severity: "conflict",
        message: `Misses the deadline by ${Planner.durationLabel(-marginMin)}: ${last.label} arrives ${Planner.dateTimeLabel(last.arrives)}, deadline ${Planner.dateTimeLabel(scenario.deadline)}.`,
      });
    } else {
      issues.push({
        code: "deadline_ok",
        severity: "info",
        message: `Arrives ${Planner.dateTimeLabel(last.arrives)}, ${Planner.durationLabel(marginMin)} before the deadline (${Planner.dateTimeLabel(scenario.deadline)}).`,
      });
    }

    // 4. Stay fit: city, first night, and check-in timing when arriving on check-in day.
    //    A "pre_night" scenario books the night before travel near the first departure,
    //    not a room at the destination.
    const arrivalCity = last.toCity || (scenario.legs[scenario.legs.length - 1] || {}).toCity || last.to;
    const arrivalDate = Planner.dateOf(last.arrives);
    const arrivalClock = Planner.clockOf(last.arrives);
    if (scenario.stayRole === "pre_night") {
      const originCity = scenario.legs[0].fromCity;
      if (stay.city !== originCity) {
        issues.push({
          code: "stay_city_mismatch",
          severity: "conflict",
          message: `${stay.name} is in ${stay.city}, but the pre-trip night must be near the first departure in ${originCity}.`,
        });
      } else {
        issues.push({
          code: "checkin_ok",
          severity: "info",
          message: `Pre-trip night: check in at ${stay.name} (${stay.city}) from ${stay.checkIn} on ${Planner.dayLabel(scenario.checkIn)}${stay.selfCheckIn ? " (self check-in any time)" : ` (desk closes ${stay.checkInClose})`}; first departure ${first.label} leaves ${first.from} at ${Planner.dateTimeLabel(first.departs)}.`,
        });
      }
    } else if (stay.city !== arrivalCity) {
      issues.push({
        code: "stay_city_mismatch",
        severity: "conflict",
        message: `${stay.name} is in ${stay.city}, but the selected route arrives in ${arrivalCity}. Choose a ${arrivalCity} stay or a route to ${stay.city}.`,
      });
    }
    if (scenario.stayRole !== "pre_night" && arrivalDate > scenario.checkIn) {
      issues.push({
        code: "first_night_missed",
        severity: "conflict",
        message: `${last.label} arrives ${Planner.dateTimeLabel(last.arrives)}, after midnight on the first night (${Planner.dayLabel(scenario.checkIn)}). You would pay for that night and barely use it.`,
      });
    } else if (scenario.stayRole !== "pre_night" && arrivalDate === scenario.checkIn && !stay.selfCheckIn && arrivalClock > stay.checkInClose) {
      issues.push({
        code: "late_checkin",
        severity: "conflict",
        message: `Late arrival: ${last.label} arrives ${arrivalClock}, after ${stay.name}'s check-in closes at ${stay.checkInClose}, and it has no self check-in.`,
      });
    } else if (scenario.stayRole !== "pre_night" && arrivalDate === scenario.checkIn) {
      issues.push({
        code: "checkin_ok",
        severity: "info",
        message: `Check-in: ${stay.name} takes arrivals from ${stay.checkIn} to ${stay.checkInClose}${stay.selfCheckIn ? " (self check-in any time)" : ""}; this route arrives at ${arrivalClock}.`,
      });
    }

    // 5. Costs.
    const travelers = Planner.travelersWithBudgets(scenario, budgets);
    const stayQuote = Planner.stayQuote(scenario, stay);
    const transitPerPerson = options.reduce((sum, option) => sum + option.pricePerPerson, 0);
    const transitTotal = transitPerPerson * travelers.length;
    const grandTotal = transitTotal + stayQuote.total;
    const stayShares = Planner.splitShares(stayQuote.total, travelers, splitStrategy);
    const split = travelers.map((traveler, index) => {
      const total = transitPerPerson + stayShares[index];
      const remaining = traveler.budgetPerPerson - total;
      return {
        travelerId: traveler.id,
        label: traveler.label,
        name: Planner.shortLabel(traveler.label),
        budgetPerPerson: traveler.budgetPerPerson,
        budgetLabel: Planner.money(traveler.budgetPerPerson, scenario),
        transit: transitPerPerson,
        transitLabel: Planner.money(transitPerPerson, scenario),
        stayShare: stayShares[index],
        stayShareLabel: Planner.money(stayShares[index], scenario),
        total,
        totalLabel: Planner.money(total, scenario),
        remaining,
        remainingLabel: remaining >= 0 ? `${Planner.money(remaining, scenario)} left` : `${Planner.money(-remaining, scenario)} over budget`,
        overBudget: remaining < 0,
        overBy: remaining < 0 ? -remaining : 0,
        overByLabel: remaining < 0 ? Planner.money(-remaining, scenario) : "",
      };
    });
    // Each traveler's personal budget is a HARD constraint: anyone over budget is a conflict
    // (not a soft warning), so it blocks the lock in the banner, the lock button and finalize_trip.
    const overBudgetRows = split.filter((row) => row.overBudget);
    for (const row of overBudgetRows) {
      issues.push({
        code: "over_budget",
        kind: "budget",
        severity: "conflict",
        message: `${row.label} is ${row.overByLabel} over the ${row.budgetLabel} budget (total ${row.totalLabel}).`,
      });
    }
    if (overBudgetRows.length === 0) {
      issues.push({
        code: "budget_ok",
        severity: "info",
        message: `Every traveler is within budget (total per person: ${split.map((row) => `${row.label} ${row.totalLabel}`).join(", ")}).`,
      });
    }

    const described = options.map((option) => Planner.describeTransitOption(scenario, option));
    const conflicts = issues.filter((issue) => issue.severity === "conflict");
    const warnings = issues.filter((issue) => issue.severity === "warning");

    return {
      ok: true,
      scenarioId: scenario.id,
      title: scenario.title,
      currency: scenario.currency,
      splitStrategy,
      splitStrategyLabel: SplitTripData.STRATEGY_LABELS[splitStrategy],
      legs: described,
      connections,
      deadline: {
        deadline: scenario.deadline,
        deadlineLabel: Planner.dateTimeLabel(scenario.deadline),
        arrives: last.arrives,
        arrivesLabel: Planner.dateTimeLabel(last.arrives),
        marginMin,
        meets: meetsDeadline,
        text: meetsDeadline
          ? `Arrives ${Planner.durationLabel(marginMin)} before the deadline`
          : `Misses the deadline by ${Planner.durationLabel(-marginMin)}`,
      },
      stay: stayQuote,
      costs: {
        transitPerPerson,
        transitPerPersonLabel: Planner.money(transitPerPerson, scenario),
        transitTotal,
        transitTotalLabel: Planner.money(transitTotal, scenario),
        stayTotal: stayQuote.total,
        stayTotalLabel: stayQuote.totalLabel,
        grandTotal,
        grandTotalLabel: Planner.money(grandTotal, scenario),
        travelParty: travelers.length,
      },
      split,
      issues,
      conflicts,
      warnings,
      budgetHardLimit: true,
      customBudgets: travelers.some((traveler) => traveler.customBudget),
      budgetCaps: travelers.map((traveler) => ({
        travelerId: traveler.id,
        label: traveler.label,
        name: Planner.shortLabel(traveler.label),
        budgetPerPerson: traveler.budgetPerPerson,
        budgetLabel: Planner.money(traveler.budgetPerPerson, scenario),
        sampleBudgetPerPerson: traveler.customBudget
          ? scenario.travelers.find((item) => item.id === traveler.id).budgetPerPerson
          : traveler.budgetPerPerson,
        custom: traveler.customBudget,
      })),
      overBudget: overBudgetRows.length > 0,
      overBudgetRows: overBudgetRows.map((row) => ({
        travelerId: row.travelerId,
        label: row.label,
        name: row.name,
        budgetLabel: row.budgetLabel,
        totalLabel: row.totalLabel,
        overBy: row.overBy,
        overByLabel: row.overByLabel,
        text: `${row.name} is ${row.overByLabel} over budget`,
      })),
      canLock: conflicts.length === 0,
    };
  }

  /**
   * Two concrete fixes when a plan breaks the hard personal-budget rule:
   *  1. switch_stay — keep routes and the split strategy, move to a cheaper stay that clears every budget;
   *  2. change_split — keep routes and stay, change how the shared stay cost is split.
   * Returns [] when the plan is not over budget or neither fix clears all conflicts.
   *
   * @param {string} scenarioId the scenario
   * @param {Object} evaluation the result of evaluatePlan for the current draft
   * @return {Array} alternatives with their computed amounts and the args to select_plan
   */
  static buildAlternatives(scenarioId, evaluation, budgets = null) {
    const scenario = Planner.scenario(scenarioId);
    if (!scenario || !evaluation || !evaluation.ok || !evaluation.overBudget) {
      return [];
    }
    const alternatives = [];
    const currentIds = evaluation.legs.map((leg) => leg.id);
    const currentTotals = {};
    for (const row of evaluation.split) {
      currentTotals[row.travelerId] = row.total;
    }

    // 1) Switch stays: same routes, same split strategy, cheapest conflict-free stay.
    let bestStay = null;
    for (const stay of scenario.stays) {
      if (stay.id === evaluation.stay.id) {
        continue;
      }
      const candidate = Planner.evaluatePlan(scenarioId, currentIds, stay.id, evaluation.splitStrategy, budgets);
      if (!candidate.ok || candidate.conflicts.length > 0) {
        continue;
      }
      if (candidate.costs.grandTotal >= evaluation.costs.grandTotal) {
        continue;
      }
      if (!bestStay || candidate.costs.grandTotal < bestStay.costs.grandTotal) {
        bestStay = candidate;
      }
    }
    if (bestStay) {
      const save = evaluation.costs.grandTotal - bestStay.costs.grandTotal;
      const saveLabel = Planner.money(save, scenario);
      const perPerson = bestStay.split.map((row) => `${row.name} ${row.totalLabel}`).join(" · ");
      alternatives.push({
        id: "switch_stay",
        label: `Switch stays · Save ${saveLabel}`,
        detail: `${bestStay.stay.name} instead of ${evaluation.stay.name} · stay ${evaluation.stay.totalLabel} → ${bestStay.stay.totalLabel} · ${perPerson} · split unchanged`,
        save,
        saveLabel,
        stayId: bestStay.stay.id,
        stayName: bestStay.stay.name,
        grandTotalLabel: bestStay.costs.grandTotalLabel,
        perPerson: bestStay.split.map((row) => ({ name: row.name, total: row.total, totalLabel: row.totalLabel })),
        args: {
          transitOptionIds: currentIds.slice(),
          stayId: bestStay.stay.id,
          splitStrategy: evaluation.splitStrategy,
        },
      });
    }

    // 2) Change the split: same routes, same stay, the other split strategy when it clears every budget.
    for (const strategy of SplitTripData.SPLIT_STRATEGIES) {
      if (strategy === evaluation.splitStrategy) {
        continue;
      }
      const candidate = Planner.evaluatePlan(scenarioId, currentIds, evaluation.stay.id, strategy, budgets);
      if (!candidate.ok || candidate.conflicts.length > 0) {
        continue;
      }
      const detail = candidate.split
        .map((row) => {
          const delta = row.total - (currentTotals[row.travelerId] || 0);
          if (delta > 0) {
            return `${row.name} pays ${row.totalLabel} (+${Planner.money(delta, scenario)})`;
          }
          if (delta < 0) {
            return `${row.name} pays ${row.totalLabel} (−${Planner.money(-delta, scenario)})`;
          }
          return `${row.name} pays ${row.totalLabel}`;
        })
        .join(" · ");
      alternatives.push({
        id: "change_split",
        label: "Keep the hotel · Change the split",
        detail: `${detail} · ${candidate.splitStrategyLabel}`,
        save: 0,
        saveLabel: "",
        stayId: evaluation.stay.id,
        stayName: evaluation.stay.name,
        grandTotalLabel: candidate.costs.grandTotalLabel,
        perPerson: candidate.split.map((row) => ({ name: row.name, total: row.total, totalLabel: row.totalLabel })),
        args: {
          transitOptionIds: currentIds.slice(),
          stayId: evaluation.stay.id,
          splitStrategy: strategy,
        },
      });
    }
    return alternatives;
  }

  /**
   * Suggest conflict-free plans that improve on the given one, best first.
   *
   * @param {string} scenarioId the scenario
   * @param {Object} current the result of evaluatePlan for the current draft
   * @param {number} limit how many to return
   * @return {Array} suggestions with their changes
   */
  static suggestPlans(scenarioId, current, limit = 3, budgets = null) {
    const scenario = Planner.scenario(scenarioId);
    if (!scenario) {
      return [];
    }
    const currentIds = current.ok ? current.legs.map((leg) => leg.id).join("+") : "";
    const currentStay = current.ok ? current.stay.id : "";
    const currentStrategy = current.ok ? current.splitStrategy : "equal";
    const currentScore = Planner.scoreEvaluation(current);
    const candidates = [];
    const buildCombos = (legIndex, chosen) => {
      if (legIndex === scenario.legs.length) {
        for (const stay of scenario.stays) {
          for (const strategy of SplitTripData.SPLIT_STRATEGIES) {
            const key = `${chosen.join("+")}|${stay.id}|${strategy}`;
            if (key === `${currentIds}|${currentStay}|${currentStrategy}`) {
              continue;
            }
            const evaluation = Planner.evaluatePlan(scenarioId, chosen.slice(), stay.id, strategy, budgets);
            if (!evaluation.ok || evaluation.conflicts.length > 0) {
              continue;
            }
            const score = Planner.scoreEvaluation(evaluation);
            // Keep only plans that are at least as good on budget fit.
            if (score.overCount > currentScore.overCount) {
              continue;
            }
            if (score.overCount === currentScore.overCount && score.overage > currentScore.overage) {
              continue;
            }
            score.changes = Planner.countChanges(current, evaluation);
            candidates.push({ evaluation, score, key });
          }
        }
        return;
      }
      const leg = scenario.legs[legIndex];
      for (const option of scenario.transitOptions) {
        if (option.legId === leg.id) {
          chosen.push(option.id);
          buildCombos(legIndex + 1, chosen);
          chosen.pop();
        }
      }
    };
    buildCombos(0, []);
    candidates.sort((a, b) => {
      if (a.score.overCount !== b.score.overCount) {
        return a.score.overCount - b.score.overCount;
      }
      if (a.score.overage !== b.score.overage) {
        return a.score.overage - b.score.overage;
      }
      if (a.score.changes !== b.score.changes) {
        return a.score.changes - b.score.changes;
      }
      if (a.score.grandTotal !== b.score.grandTotal) {
        return a.score.grandTotal - b.score.grandTotal;
      }
      return a.key.localeCompare(b.key);
    });
    const unique = [];
    const seen = new Set();
    for (const item of candidates) {
      const signature = `${item.evaluation.legs.map((leg) => leg.id).join("+")}|${item.evaluation.stay.id}|${item.evaluation.splitStrategy}`;
      if (seen.has(signature)) {
        continue;
      }
      seen.add(signature);
      unique.push(item);
      if (unique.length >= limit) {
        break;
      }
    }
    return unique.map((item) => Planner.describeSuggestion(current, item.evaluation, scenario));
  }

  /** How many choices differ between the current plan and a candidate (0 to 3+). */
  static countChanges(current, candidate) {
    if (!current || !current.ok) {
      return 99;
    }
    let changes = 0;
    const beforeLegs = current.legs.map((leg) => leg.id).join("+");
    const afterLegs = candidate.legs.map((leg) => leg.id).join("+");
    if (beforeLegs !== afterLegs) {
      const beforeList = current.legs.map((leg) => leg.id);
      const afterList = candidate.legs.map((leg) => leg.id);
      for (let index = 0; index < Math.max(beforeList.length, afterList.length); index += 1) {
        if (beforeList[index] !== afterList[index]) {
          changes += 1;
        }
      }
    }
    if (current.stay.id !== candidate.stay.id) {
      changes += 1;
    }
    if (current.splitStrategy !== candidate.splitStrategy) {
      changes += 1;
    }
    return changes;
  }

  /** Numeric score of an evaluation for ranking suggestions. */
  static scoreEvaluation(evaluation) {
    if (!evaluation || !evaluation.ok) {
      return { overCount: 99, overage: Number.MAX_SAFE_INTEGER, grandTotal: Number.MAX_SAFE_INTEGER };
    }
    const overage = evaluation.split.reduce((sum, row) => sum + (row.overBudget ? row.overBy : 0), 0);
    return {
      overCount: evaluation.split.filter((row) => row.overBudget).length,
      overage,
      grandTotal: evaluation.costs.grandTotal,
    };
  }

  /** Turn a suggestion evaluation into {changes, summary, ...}. */
  static describeSuggestion(current, suggestion, scenario) {
    const changes = [];
    if (current && current.ok) {
      for (let index = 0; index < suggestion.legs.length; index += 1) {
        const before = current.legs[index];
        const after = suggestion.legs[index];
        if (!before || before.id !== after.id) {
          changes.push(`Route leg ${index + 1}: ${before ? `${before.label} (${before.priceLabel})` : "none"} → ${after.label} (${after.priceLabel})`);
        }
      }
      if (current.stay.id !== suggestion.stay.id) {
        changes.push(`Stay: ${current.stay.name} (${current.stay.totalLabel}) → ${suggestion.stay.name} (${suggestion.stay.totalLabel})`);
      }
      if (current.splitStrategy !== suggestion.splitStrategy) {
        changes.push(`Split: ${current.splitStrategyLabel} → ${suggestion.splitStrategyLabel}`);
      }
    } else {
      changes.push(`Plan: ${suggestion.legs.map((leg) => leg.label).join(" + ")} + ${suggestion.stay.name}`);
    }
    const perPerson = suggestion.split.map((row) => `${row.label} ${row.totalLabel}${row.overBudget ? ` (over by ${Planner.money(row.overBy, scenario)})` : ""}`).join(" · ");
    const summary = `${suggestion.legs.map((leg) => leg.label).join(" + ")} + ${suggestion.stay.name} · total ${suggestion.costs.grandTotalLabel} · ${perPerson} · ${suggestion.deadline.text}`;
    return {
      transitOptionIds: suggestion.legs.map((leg) => leg.id),
      stayId: suggestion.stay.id,
      splitStrategy: suggestion.splitStrategy,
      changes,
      summary,
      totalLabel: suggestion.costs.grandTotalLabel,
      perPersonLabels: suggestion.split.map((row) => `${row.label} ${row.totalLabel}`),
      allWithinBudget: suggestion.split.every((row) => !row.overBudget),
      meetsDeadline: suggestion.deadline.meets,
    };
  }

  /** Default, conflict-free draft for one scenario. */
  static defaultDraft(scenarioId) {
    const defaults = {
      gangneung_weekend: { transitOptionIds: ["ktx_803"], stayId: "harbor_lantern", splitStrategy: "equal" },
      tokyo_osaka_split: { transitOptionIds: ["nozomi_205"], stayId: "shinsekai_guesthouse", splitStrategy: "equal" },
      gwangju_wonju_commute: { transitOptionIds: ["ktx_501", "ktx_709"], stayId: "songjeong_motel", splitStrategy: "equal" },
    };
    const scenario = Planner.scenario(scenarioId);
    if (defaults[scenarioId]) {
      return { ...defaults[scenarioId], transitOptionIds: defaults[scenarioId].transitOptionIds.slice() };
    }
    if (!scenario) {
      return null;
    }
    const transitOptionIds = scenario.legs.map((leg) => scenario.transitOptions.find((option) => option.legId === leg.id).id);
    return { transitOptionIds, stayId: scenario.stays[0].id, splitStrategy: "equal" };
  }

  /** Build a calendar (.ics) file for a plan. Times are floating local times. */
  static buildIcs(scenarioId, transitOptionIds, stayId, strategy, reference, budgets = null) {
    const scenario = Planner.scenario(scenarioId);
    const evaluation = Planner.evaluatePlan(scenarioId, transitOptionIds, stayId, strategy, budgets);
    if (!scenario || !evaluation.ok) {
      return null;
    }
    const first = evaluation.legs[0];
    const startMs = Planner.parseDateTime(first.departs);
    const endMs = Planner.parseDateTime(`${scenario.checkOut}T${evaluation.stay.checkOut}`);
    const stamp = (ms) => {
      const date = new Date(ms);
      const pad = (value) => String(value).padStart(2, "0");
      return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}00`;
    };
    const escape = (text) => String(text).replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
    const uidPart = (reference || "draft").replace(/[^A-Za-z0-9_-]/g, "");
    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//SplitTrip//Open Agentic Group Trip Planner//EN",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      "BEGIN:VEVENT",
      `UID:splittrip-${scenario.id}-${uidPart}@splittrip.example`,
      `DTSTAMP:${stamp(Date.UTC(2027, 0, 1, 0, 0, 0))}`,
      `DTSTART:${stamp(startMs)}`,
      `DTEND:${stamp(endMs)}`,
      `SUMMARY:${escape(`SplitTrip · ${scenario.title}`)}`,
      `LOCATION:${escape(`${first.from} → ${evaluation.stay.name}, ${evaluation.stay.city}`)}`,
      `DESCRIPTION:${escape(Planner.planText(scenario, evaluation, reference))}`,
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      "DESCRIPTION:Departure reminder",
      "TRIGGER:-PT2H",
      "END:VALARM",
      "END:VEVENT",
      "END:VCALENDAR",
      "",
    ];
    return lines.join("\r\n");
  }

  /** Plain-text summary of a plan, used by the .ics description and the copy button. */
  static planText(scenario, evaluation, reference) {
    const lines = [];
    lines.push(`${scenario.title}${reference ? ` · Summary ${reference}` : " · Draft (not locked)"}`);
    for (const leg of evaluation.legs) {
      lines.push(`Route: ${leg.label} · ${leg.from} ${leg.departsLabel} → ${leg.to} ${leg.arrivesLabel} · ${leg.priceLabel} per person`);
    }
    lines.push(`Stay: ${evaluation.stay.name}, ${evaluation.stay.city} · ${evaluation.stay.nights} night(s) × ${evaluation.stay.roomsNeeded} room(s) · ${evaluation.stay.totalLabel}`);
    lines.push(`Total: ${evaluation.costs.grandTotalLabel} (transit ${evaluation.costs.transitTotalLabel} + stay ${evaluation.costs.stayTotalLabel})`);
    for (const row of evaluation.split) {
      lines.push(`${row.label}: ${row.totalLabel} (budget ${row.budgetLabel}, ${row.remainingLabel})`);
    }
    lines.push(evaluation.overBudget
      ? "Budget check: FAILED — every traveler must stay within their personal budget, so this plan cannot be locked."
      : "Budget check: passed — every traveler is within their personal budget.");
    lines.push(`Deadline: ${evaluation.deadline.text}`);
    lines.push(SplitTripData.DATA_NOTE);
    return lines.join("\n");
  }

  /**
   * The one status verdict that the banner, the lock button, finalize_trip and the
   * read-only quote bridge share. A personal-budget overage is always a blocker (hard
   * constraint), never "Ready to lock".
   *
   * @param {Object} evaluation result of Planner.evaluatePlan
   * @return {Object} {state, headline, detail, canLock}
   */
  static verdict(evaluation) {
    if (!evaluation || !evaluation.ok) {
      return {
        state: "error",
        headline: "No plan to check",
        detail: evaluation && evaluation.reason ? ` · ${evaluation.reason}` : "",
        canLock: false,
      };
    }
    const deadlineText = evaluation.deadline.text;
    const totalText = `Total ${evaluation.costs.grandTotalLabel}`;
    const overRows = evaluation.overBudgetRows || [];
    if (overRows.length > 0) {
      const others = evaluation.conflicts.filter((issue) => issue.code !== "over_budget");
      const extra = others.length ? ` · Also ${others.length} other conflict${others.length > 1 ? "s" : ""}` : "";
      return {
        state: "over_budget",
        headline: overRows.map((row) => row.text).join(" · "),
        detail: ` · Personal budget is a hard limit${extra} · ${deadlineText} · ${totalText}`,
        canLock: false,
      };
    }
    if (evaluation.conflicts.length > 0) {
      const count = evaluation.conflicts.length;
      return {
        state: "conflict",
        headline: `Not ready: ${count} conflict${count > 1 ? "s" : ""}`,
        detail: ` · ${deadlineText} · ${totalText}`,
        canLock: false,
      };
    }
    return {
      state: "ready",
      headline: "Ready to lock: no conflicts",
      detail: ` · ${deadlineText} · ${totalText}`,
      canLock: true,
    };
  }

  /**
   * Short shareable result text: the selected plan, per-person shares, each traveler's
   * budget fit and the selected plan name. Used by "Copy result" and "Share summary".
   *
   * @param {Object} scenario the scenario
   * @param {Object} evaluation result of Planner.evaluatePlan
   * @param {string|null} reference locked summary reference, if any
   * @return {string} plain text
   */
  static shareText(scenario, evaluation, reference) {
    const lines = [];
    lines.push(`SplitTrip — ${scenario.title}${reference ? ` · Summary ${reference}` : " · Draft plan"}`);
    lines.push(`Plan: ${evaluation.legs.map((leg) => leg.label).join(" + ")} + ${evaluation.stay.name} (${evaluation.stay.city}) · ${evaluation.splitStrategyLabel}`);
    lines.push(`Total: ${evaluation.costs.grandTotalLabel} (transit ${evaluation.costs.transitPerPersonLabel} × ${evaluation.costs.travelParty} + stay ${evaluation.costs.stayTotalLabel})`);
    for (const row of evaluation.split) {
      const fit = row.overBudget ? `OVER by ${row.overByLabel}` : `within budget, ${row.remainingLabel}`;
      lines.push(`• ${row.label}: ${row.totalLabel} — budget ${row.budgetLabel} · ${fit}`);
    }
    lines.push(evaluation.overBudget
      ? `Budget check: FAILED — ${evaluation.overBudgetRows.map((row) => row.text).join(" · ")}. This plan cannot be locked.`
      : "Budget check: PASSED — every traveler is within their personal budget.");
    if (evaluation.overBudget) {
      const budgets = {};
      for (const cap of evaluation.budgetCaps || []) {
        budgets[cap.travelerId] = cap.budgetPerPerson;
      }
      const alternatives = Planner.buildAlternatives(scenario.id, evaluation, budgets);
      if (alternatives.length) {
        lines.push(`Alternatives: ${alternatives.map((alt) => alt.label).join(" | ")}`);
      }
    }
    lines.push(`Deadline: ${evaluation.deadline.text}`);
    lines.push(SplitTripData.SAMPLE_NOTE);
    return lines.join("\n");
  }
}
