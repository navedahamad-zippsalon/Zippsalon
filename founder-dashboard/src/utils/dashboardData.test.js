// Regression checks for the KPI shapes DashboardHome accepts, including grouped and malformed input.
// Run with node --test src/utils/dashboardData.test.js from the project directory.
import assert from 'node:assert/strict'
import test from 'node:test'
import { normalizeDashboardKpis } from './dashboardData.js'

// Representative KPI fixtures let the assertions check that labels, values, units, and keys survive conversion.
const revenue = { key: 'revenue_today', label: 'Revenue', value: 482000, unit: 'INR' }
const mrr = { key: 'mrr', label: 'MRR', value: 4200000, unit: 'INR' }

test('preserves a flat list of KPI records', () => {
  assert.deepEqual(normalizeDashboardKpis([revenue, mrr]), [revenue, mrr])
})

test('flattens grouped KPI objects without losing metric fields', () => {
  assert.deepEqual(normalizeDashboardKpis({ today: [revenue], growth: [mrr], platform: [] }), [revenue, mrr])
})

test('uses the object key for keyed KPI records', () => {
  assert.deepEqual(normalizeDashboardKpis({ revenue_today: { label: 'Revenue', value: 482000, unit: 'INR' } }), [revenue])
})

test('ignores absent or malformed entries', () => {
  for (const payload of [undefined, null, '', 42, {}, { today: null }]) {
    assert.deepEqual(normalizeDashboardKpis(payload), [])
  }
  assert.deepEqual(normalizeDashboardKpis([null, revenue, 'invalid']), [revenue])
})
