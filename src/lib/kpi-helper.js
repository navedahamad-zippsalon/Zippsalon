// KPI builder utility for ZippSalon Founder Dashboard
import { toPlainNumber } from "./date-helpers.js";

/**
 * Builds a standardized KPI card object.
 * 
 * @param {Object} options
 * @param {string} options.key - Unique key (e.g. "revenue_today", "mrr")
 * @param {string} options.label - Human readable label (e.g. "Today's Revenue")
 * @param {number|Decimal} options.value - Primary value (converted to plain number)
 * @param {string} [options.unit="count"] - Unit: INR, count, percent, months, days, score, rating
 * @param {number|Decimal|null} [options.prev] - Previous period value for delta
 * @param {boolean} [options.higherIsBetter=true] - Whether an increase is good (false for churn, burn rate, bugs)
 * @param {number[]} [options.spark] - Optional 7-point sparkline array
 * @returns {Object} Standard KPI object
 */
export function buildKpi({
  key,
  label,
  value,
  unit = "count",
  prev = null,
  higherIsBetter = true,
  spark = undefined,
}) {
  const numValue = toPlainNumber(value);

  let delta = undefined;
  if (prev !== null && prev !== undefined) {
    const numPrev = toPlainNumber(prev);

    let pct = 0;
    if (numPrev === 0) {
      pct = numValue > 0 ? 100 : 0;
    } else {
      pct = Math.round(((numValue - numPrev) / Math.abs(numPrev)) * 1000) / 10;
    }

    const direction = numValue > numPrev ? "up" : numValue < numPrev ? "down" : "flat";

    let sentiment = "neutral";
    if (direction === "up") {
      sentiment = higherIsBetter ? "good" : "bad";
    } else if (direction === "down") {
      sentiment = higherIsBetter ? "bad" : "good";
    }

    delta = {
      pct,
      direction,
      sentiment,
    };
  }

  const result = {
    key,
    label,
    value: numValue,
    unit,
  };

  if (delta !== undefined) {
    result.delta = delta;
  }

  if (Array.isArray(spark)) {
    result.spark = spark.map((v) => toPlainNumber(v));
  }

  return result;
}

