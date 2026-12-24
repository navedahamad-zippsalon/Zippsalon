// Regression checks for chart conversion: missing values, real zeroes, negative totals, and period order.
// Run with node --test src/utils/chartData.test.js from the project directory.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chartNumber, trendRows } from './chartData.js'

test('chart values distinguish missing data from real zero and support negatives', () => {
  for (const missing of [null, undefined, '', ' ', false, true, {}, [], NaN, Infinity, 'bad']) {
    assert.equal(chartNumber(missing), null)
  }
  assert.equal(chartNumber(0), 0)
  assert.equal(chartNumber('0'), 0)
  assert.equal(chartNumber('-12.5'), -12.5)
})

test('trend conversion preserves period order and leaves gaps in incomplete series', () => {
  const data = {
    labels: ['Jan', 'Feb', 'Mar'],
    series: [
      { key: 'revenue', data: [0, '20', -5] },
      { key: 'target', data: [10, null] },
    ],
  }
  // Keep a copy so the assertion below also checks that chart conversion leaves the API data untouched.
  const before = structuredClone(data)
  assert.deepEqual(trendRows(data), [
    { label: 'Jan', revenue: 0, target: 10 },
    { label: 'Feb', revenue: 20, target: null },
    { label: 'Mar', revenue: -5, target: null },
  ])
  assert.deepEqual(data, before)
  assert.deepEqual(trendRows(undefined), [])
})
