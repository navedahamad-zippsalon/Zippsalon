import { buildKpi } from "./kpi-helper.js";
import { getIstParts, getPastMonths, getMonthRange, istRange } from "./date-helpers.js";

// Keep the existing KPI shape, but preserve unknown values as null for the UI.

export function founderKpi(options) {
  const card = buildKpi(options);
  if (options.value === null || options.value === undefined) {
    card.value = null;
  }
  // Growth relative to zero is undefined; do not label any positive value +100%.
  if (options.prev === 0 || options.value === null || options.value === undefined) {
    delete card.delta;
  }
  return card;
}

export function roundMoney(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

// Prisma DATE-only columns represent calendar days, not timestamp instants.
// At 01:00 IST the UTC date is still yesterday; use the IST calendar date explicitly.

export function calendarDate(now = new Date()) {
  const {
    year,
    month,
    day
  } = getIstParts(now);
  return new Date(Date.UTC(year, month - 1, day));
}

// Percentage = matching records / eligible records * 100. No denominator means
// there is no measurable rate; return null instead of claiming 0% performance.

export function percentage(part, whole) {
  if (whole === 0) {
    return null;
  }
  return Math.round(part / whole * 1000) / 10;
}

// NPS uses the 0-10 survey scale: promoters 9-10, detractors 0-6, passives 7-8.
// Score = (promoters - detractors) / valid responses * 100, ranging from -100 to 100.

export function calculateNps(responses) {
  let promoters = 0;
  let detractors = 0;
  let validResponses = 0;
  for (const response of responses) {
    if (!Number.isInteger(response.score) || response.score < 0 || response.score > 10) {
      continue;
    }
    validResponses++;
    if (response.score >= 9) {
      promoters++;
    }
    if (response.score <= 6) {
      detractors++;
    }
  }
  return percentage(promoters - detractors, validResponses);
}

export function requireCount(value, name, maximum = 36) {
  if (!Number.isInteger(value) || value < 1 || value > maximum) {
    const error = new Error(`${name} must be an integer between 1 and ${maximum}`);
    error.status = 400;
    throw error;
  }
}

// Historical charts have the same oldest-to-newest IST month boundaries.

export function monthlyWindow(count = 6, now = new Date()) {
  requireCount(count, "months");
  const months = getPastMonths(count, now);
  const start = getMonthRange(months[0]).start;
  return {
    months,
    start,
    end: now
  };
}

// Actual results stop now, excluding future bookings/events later today.
// Compare to the same elapsed part of the previous reporting window.

export function founderRange(range = "today", now = new Date()) {
  if (!["today", "7d", "30d", "qtd", "all"].includes(range)) {
    const error = new Error("range must be today, 7d, 30d, qtd or all");
    error.status = 400;
    throw error;
  }
  const dates = istRange(range, now);
  const elapsed = now.getTime() - dates.start.getTime();
  const previousElapsedEnd = dates.prevStart.getTime() + elapsed;
  dates.prevEnd = new Date(Math.min(dates.prevEnd.getTime(), previousElapsedEnd));
  dates.end = now;
  return dates;
}
