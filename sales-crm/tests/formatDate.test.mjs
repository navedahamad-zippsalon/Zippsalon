import * as loadingComponents from './helpers/loadingComponents.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { transformSync } from 'rolldown/utils'
import { formatDate, formatDateTime } from '../src/utils/formatDate.js'

test('calendar dates use DD-MM-YYYY and keep their saved day without timezone conversion', () => {
  assert.equal(formatDate('2026-01-05'), '05-01-2026')
  assert.equal(formatDate('2026-11-17T00:00:00.000Z'), '17-11-2026')
  assert.equal(formatDate('2026-11-17T23:30:00-08:00'), '17-11-2026')
  assert.equal(formatDate('2024-02-29'), '29-02-2024')
})

test('missing and invalid dates show a readable fallback', () => {
  for (const value of [null, undefined, '', 'invalid', '2026-02-30', '2026-02-29', '2026-13-01']) {
    assert.equal(formatDate(value), '—')
  }
  assert.equal(formatDate(null, 'Not set'), 'Not set')
  assert.equal(formatDateTime('invalid'), '—')
  assert.equal(formatDateTime(null, 'Not provided'), 'Not provided')
})

test('timestamps display the local date and time without changing the saved value', () => {
  const localDate = new Date(2026, 10, 17, 15, 30)
  const savedValue = localDate.toISOString()
  const time = localDate.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })
  assert.equal(formatDateTime(savedValue), `17-11-2026, ${time}`)
  assert.equal(savedValue, localDate.toISOString())
  assert.equal(formatDateTime('2026-01-05'), '05-01-2026')
})

test('notification shows the formatted date while preserving its machine-readable timestamp', () => {
  const source = readFileSync(new URL('../src/pages/notifications/NotificationItem.jsx', import.meta.url), 'utf8')
    .replace(/^import .*$/gm, '').replace(/^export default .*$/gm, '')
  const context = vm.createContext({ ...loadingComponents, React, formatDateTime })
  vm.runInContext(transformSync('NotificationItem.jsx', source, { jsx: { runtime: 'classic' } }).code, context)
  const NotificationItem = vm.runInContext('NotificationItem', context)
  const createdAt = new Date(2026, 10, 17, 15, 30).toISOString()
  const notification = { title: 'Meeting', type: 'MEETING', entityType: 'meeting', createdAt, read: true }
  const markup = renderToStaticMarkup(React.createElement(NotificationItem, { notification }))
  assert.match(markup, /17-11-2026/)
  assert.ok(markup.includes(`dateTime="${createdAt}"`))
  assert.equal(notification.createdAt, createdAt)
})
