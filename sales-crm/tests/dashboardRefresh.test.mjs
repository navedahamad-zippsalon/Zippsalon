import * as loadingComponents from './helpers/loadingComponents.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { transformSync } from 'rolldown/utils'

const source = readFileSync(new URL('../src/pages/dashboard/DashboardHome.jsx', import.meta.url), 'utf8')
  .replace(/^import .*$/gm, '').replace(/^export default .*$/gm, '')

function find(element, type) {
  if (!React.isValidElement(element)) return null
  if (element.type === type) return element
  for (const child of React.Children.toArray(element.props.children)) {
    const found = find(child, type)
    if (found) return found
  }
  return null
}

// Drive the page's actual hooks and render its output without a browser or API writes.
function pageHarness() {
  const values = [], refs = []
  let index = 0, refIndex = 0, effect, resolve, reject
  const requests = []
  const getDashboard = (range, signal) => {
    requests.push({ range, signal })
    return new Promise((done, fail) => { resolve = done; reject = fail })
  }
  const context = vm.createContext({ ...loadingComponents,
    React, AbortController, console,
    useState: (initial) => {
      const slot = index++
      if (!(slot in values)) values[slot] = initial
      return [values[slot], (value) => { values[slot] = typeof value === 'function' ? value(values[slot]) : value }]
    },
    useRef: (initial) => refs[refIndex++] ||= { current: initial },
    useEffect: (callback) => { effect = callback },
    useAuth: () => ({ user: { role: 'ADMIN' }, hasPermission: () => true }),
    useDashboard: () => ({ getDashboard }),
    toast: { error() {}, success() {} },
    SearchableSelect: 'select',
    LoadingSkeleton: ({ label }) => React.createElement('p', null, label),
    MetricCard: ({ label, value }) => React.createElement('p', null, `${label}: ${value}`),
    Table: () => null,
  })
  vm.runInContext(transformSync('DashboardHome.jsx', source, { jsx: { runtime: 'classic' } }).code, context)
  const Page = vm.runInContext('DashboardHome', context)
  const render = () => { index = 0; refIndex = 0; return Page() }
  return {
    render, requests,
    html: () => renderToStaticMarkup(render()),
    start: () => { render(); return effect() },
    choose: (range) => find(render(), 'select').props.onChange({ target: { value: range } }),
    finish: async (data) => { resolve(data); await new Promise(setImmediate) },
    fail: async () => { reject(new Error('Request failed')); await new Promise(setImmediate) },
  }
}

function result(label, failedSections = []) {
  return {
    pipelineCards: [{ key: 'new', label, value: 12 }], revenueCards: [],
    funnel: [], revenue: [], sources: [{ source: `${label} source`, count: 12 }], insights: [],
    failedSections,
  }
}

test('changing periods hides old figures immediately and failed sections cannot retain them', async () => {
  const page = pageHarness()
  page.start()
  await page.finish(result('Monthly'))
  assert.match(page.html(), /Monthly: 12/)
  assert.match(page.html(), /Monthly source/)
  page.choose('qtd')
  assert.doesNotMatch(page.html(), /Monthly: 12|Monthly source/)
  page.start()
  assert.equal(page.requests.at(-1).range, 'qtd')
  await page.finish({ ...result('Quarterly', ['Lead sources']), sources: null })
  assert.match(page.html(), /Quarterly: 12/)
  assert.match(page.html(), /Unable to load this section/)
  assert.doesNotMatch(page.html(), /Monthly source|Previously loaded values are kept/)
  page.start()
  await page.finish(result('Retried'))
  assert.match(page.html(), /Retried source/)
  assert.doesNotMatch(page.html(), /Unable to load this section/)
})

test('failed same-period refresh clears stale KPI values while preserving successful sections', async () => {
  const page = pageHarness()
  page.start()
  await page.finish(result('Old'))
  page.start()
  await page.finish({ ...result('Fresh', ['KPI cards']), pipelineCards: null, revenueCards: null })
  assert.doesNotMatch(page.html(), /Old: 12/)
  assert.match(page.html(), /Fresh source/)
  assert.match(page.html(), /Unable to load this section/)
})

test('all-section failures show retry feedback, and total request errors hide old results', async () => {
  const page = pageHarness()
  page.start()
  await page.finish({ pipelineCards: null, revenueCards: null, funnel: null, revenue: null, sources: null, insights: null,
    failedSections: ['KPI cards', 'Conversion funnel', 'Revenue versus target', 'Lead sources', 'Sales insights'] })
  assert.match(page.html(), /Unable to load this section/)
  assert.doesNotMatch(page.html(), /Loading dashboard/)
  page.start()
  await page.finish(result('Old'))
  page.start()
  await page.fail()
  assert.match(page.html(), /Request failed/)
  assert.doesNotMatch(page.html(), /Old: 12|Old source|Loading dashboard/)
})

test('a cancelled request cannot overwrite the selected period', async () => {
  const page = pageHarness()
  const cleanup = page.start()
  cleanup()
  await page.finish(result('Cancelled'))
  assert.doesNotMatch(page.html(), /Cancelled: 12|Cancelled source/)
  page.choose('qtd')
  page.start()
  await page.finish(result('Quarterly'))
  assert.match(page.html(), /Quarterly: 12/)
})
