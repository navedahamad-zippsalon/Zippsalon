import * as loadingComponents from './helpers/loadingComponents.mjs'
import * as hierarchy from '../src/utils/hierarchy.js'
import * as apiErrors from '../src/utils/apiErrors.js'
import * as dateFormatting from '../src/utils/formatDate.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import vm from 'node:vm'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { transformSync } from 'rolldown/utils'
import * as schemas from '../src/validation/formSchemas.js'

function load(file, name, mocks = {}) {
  const source = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8')
    .replace(/^import .*$/gm, '').replace(/^export default .*$/gm, '')
  const context = vm.createContext({ ...loadingComponents, React, ...React, ...schemas, ...hierarchy, ...apiErrors, ...dateFormatting, ...mocks })
  vm.runInContext(transformSync(file, source, { jsx: { runtime: 'classic' } }).code, context)
  return vm.runInContext(name, context)
}

function find(element, match) {
  if (!React.isValidElement(element)) return null
  if (match(element)) return element
  for (const child of React.Children.toArray(element.props.children)) {
    const result = find(child, match)
    if (result) return result
  }
  return null
}

const Skeleton = ({ label }) => React.createElement('p', { role: 'status' }, label)
const Table = load('component/Table.jsx', 'Table', { LoadingSkeleton: Skeleton })
const Stage = () => null
const Assignee = () => null
const LeadTable = load('pages/Leads/LeadsTable.jsx', 'LeadTable', {
  Table, FiEdit2: 'svg', LeadStageSelect: Stage, LeadAssigneeSelect: Assignee,
})

test('shared table keeps row headers, cell styles, zero values, and background-refresh rows', () => {
  const columns = [{ key: 'month', label: 'Month', rowHeader: true },
    { key: 'value', label: 'Value', className: 'numeric-cell' }]
  const markup = renderToStaticMarkup(React.createElement(Table, {
    columns, rows: [{ month: 'Jan', value: 0 }], rowKey: 'month', refreshing: true, label: 'Revenue',
  }))
  assert.match(markup, /scope="row"[^>]*>Jan/)
  assert.match(markup, /class="numeric-cell">0/)
  assert.match(markup, /Refreshing records/)
  assert.match(markup, /aria-label="Revenue" aria-busy="true"/)
})

test('shared table shows initial loading, empty results, and retry errors without losing existing rows', () => {
  const columns = [{ key: 'name', label: 'Name' }]
  const initial = renderToStaticMarkup(React.createElement(Table, {
    columns, rows: [], loading: true, loadingLabel: 'Loading users',
  }))
  assert.match(initial, /Loading users/)
  assert.doesNotMatch(initial, /No records found/)
  const empty = renderToStaticMarkup(React.createElement(Table, { columns, rows: [], emptyMessage: 'No matches' }))
  assert.match(empty, /No matches/)
  let retries = 0
  const failed = Table({ columns, rows: [{ id: 'a', name: 'Existing user' }], error: 'Network error', onRetry: () => retries++ })
  const html = renderToStaticMarkup(failed)
  assert.match(html, /Network error/)
  assert.match(html, /Existing user/)
  find(failed, (element) => element.type === 'button').props.onClick()
  assert.equal(retries, 1)
})

test('lead table preserves open/edit callbacks and row-specific stage and assignee controls', () => {
  const lead = { id: 'lead-a', salon: 'Salon', owner: 'Yash', score: 0, expectedRevenue: 0, priority: 'HIGH' }
  const opened = [], edited = []
  const onStageChange = () => {}, onAssign = () => {}
  const table = LeadTable({ leads: [lead], onOpen: (id) => opened.push(id), onEdit: (id) => edited.push(id),
    onStageChange, onAssign, stageDisabled: (row) => row.id === lead.id })
  assert.equal(table.type, Table)
  assert.equal(table.props.columns.length, 12)
  const tree = Table(table.props)
  find(tree, (element) => element.props.className === 'lead-name-button').props.onClick()
  find(tree, (element) => element.props['aria-label'] === 'Edit Salon').props.onClick()
  assert.deepEqual(opened, ['lead-a'])
  assert.deepEqual(edited, ['lead-a'])
  for (const [component, callback, name] of [[Stage, onStageChange, 'onStageChange'], [Assignee, onAssign, 'onAssign']]) {
    const control = find(tree, (element) => element.type === component)
    assert.equal(control.props.lead, lead)
    assert.equal(control.props.disabled, true)
    assert.equal(control.props[name], callback)
  }
  assert.match(renderToStaticMarkup(tree), /leads-number">0/)
})

test('read-only lead table hides actions and shows stage, assignee, date, and location fallbacks', () => {
  const table = LeadTable({ leads: [{ id: 'lead-a', salon: 'Salon', stage: { label: 'New' },
    exec: { name: 'Yash' }, city: { label: 'Pune' }, state: 'Maharashtra', nextFollowup: '2026-11-13T10:30:00Z' }], onOpen() {} })
  assert.equal(table.props.columns.length, 11)
  const tree = Table(table.props)
  assert.equal(find(tree, (element) => element.type === Stage || element.type === Assignee), null)
  const html = renderToStaticMarkup(tree)
  assert.match(html, /Pune, Maharashtra/)
  assert.match(html, /New/)
  assert.match(html, /Yash/)
  assert.match(html, /13-11-2026/)
  assert.equal(find(tree, (element) => element.type === 'time').props.dateTime, '2026-11-13T10:30:00Z')
  assert.doesNotMatch(html, />Actions</)
})

function usersPage(permissions, overrides = {}) {
  const user = { id: 'user-a', name: 'Yash', email: 'yash@example.com', role: 'ADMIN', isActive: true }
  const state = [null, false, ''], calls = []
  let index = 0
  const data = { users: [user], isLoading: false, hasLoaded: true, usersError: '', visibleTab: 'users',
    isUserSaving: () => false, page: 1, meta: { total: 2, page: 1, totalPages: 2 }, searchQuery: '',
    setPage: (page) => calls.push(['page', page]),
    setUserActive: async (...values) => calls.push(['active', ...values]), ...overrides }
  const Form = () => null
  const Page = load('pages/users/UsersRoles.jsx', 'UsersRoles', {
    Table, FiEdit2: 'svg', UserFormModal: Form, RolesPermissions: () => null,
    useAuth: () => ({ user: { id: 'manager', role: 'FOUNDER' }, hasPermission: (key) => permissions.includes(key) }), useUsers: () => data,
    useState(initial) {
      const position = index++
      if (!(position in state)) state[position] = initial
      return [state[position], (value) => { state[position] = value }]
    },
    confirmAction: async () => true, console: { log() {} }, toast: { success() {}, error() {} },
  })
  return { user, data, calls, Form, render() { index = 0; return Page() } }
}

test('user table preserves Edit, confirmed activation, and page navigation callbacks', async () => {
  const app = usersPage(['users.read', 'users.update', 'users.delete'])
  let page = app.render()
  const table = find(page, (element) => element.type === Table)
  const tree = Table(table.props)
  find(tree, (element) => element.props['aria-label'] === 'Edit Yash').props.onClick()
  page = app.render()
  assert.equal(find(page, (element) => element.type === app.Form).props.user.id, 'user-a')
  await find(tree, (element) => element.props['aria-label'] === 'Deactivate Yash').props.onClick()
  assert.deepEqual(app.calls[0], ['active', 'user-a', false])
  find(page, (element) => element.type === 'button' && element.props.children === 'Next').props.onClick()
  assert.deepEqual(app.calls[1], ['page', 2])
})

test('Users has one search box for name, email, mobile, and region', () => {
  const app = usersPage(['users.read'])
  const page = app.render()
  const html = renderToStaticMarkup(page)
  assert.match(html, /Name, email, mobile, or region/)
  assert.equal((html.match(/type="search"/g) || []).length, 1)
  assert.doesNotMatch(html, /Apply region|Clear region|user-region-filter/)
})

test('user table keeps rows during refresh and preserves pending and read-only permissions', () => {
  const app = usersPage(['users.read', 'users.delete'], { isLoading: true, isUserSaving: () => true })
  const table = find(app.render(), (element) => element.type === Table)
  assert.equal(table.props.loading, false)
  const tree = Table(table.props)
  assert.match(renderToStaticMarkup(tree), /Yash/)
  assert.equal(find(tree, (element) => element.props['aria-label'] === 'Deactivate Yash').props.disabled, true)
  assert.equal(find(tree, (element) => element.props['aria-label'] === 'Edit Yash'), null)
  const readOnly = usersPage(['users.read'])
  assert.equal(find(readOnly.render(), (element) => element.type === Table).props.columns.length, 5)
  const empty = usersPage(['users.read'], { users: [], searchQuery: 'nobody' })
  assert.equal(find(empty.render(), (element) => element.type === Table).props.emptyMessage, 'No team members match your search.')
})

test('dashboard revenue keeps currency, target percentage, and zero-target fallback in shared cells', () => {
  const columns = load('pages/dashboard/DashboardHome.jsx', 'revenueColumns')
  const html = renderToStaticMarkup(React.createElement(Table, { columns, rows: [
    { month: 'Jan', revenue: 50, target: 100 }, { month: 'Feb', revenue: 0, target: 0 },
  ], rowKey: 'month' }))
  assert.match(html, /50%/)
  assert.match(html, /₹50/)
  assert.match(html, /—/)
  assert.match(html, /scope="row"[^>]*>Jan/)
})

test('dashboard revenue consumes closed and the backend attainment percentage', () => {
  const columns = load('pages/dashboard/DashboardHome.jsx', 'revenueColumns')
  const html = renderToStaticMarkup(React.createElement(Table, { columns, rows: [
    { month: 'Mar', closed: 420000, target: 500000, attainmentPercent: 84.1 },
    { month: 'Apr', closed: 0, target: 500000, attainmentPercent: 0 },
  ], rowKey: 'month' }))
  assert.match(html, /4,20,000/)
  assert.match(html, /84.1%/)
  assert.match(html, /0%/)
  assert.doesNotMatch(html, /NaN/)
})

test('only the shared Table component owns HTML table markup across the project', () => {
  function tableFiles(folder) {
    return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
      const path = new URL(entry.name + (entry.isDirectory() ? '/' : ''), folder)
      if (entry.isDirectory()) return tableFiles(path)
      return entry.name.endsWith('.jsx') && /<table\b/.test(readFileSync(path, 'utf8')) ? [path.pathname] : []
    })
  }
  const files = tableFiles(new URL('../src/', import.meta.url))
  assert.equal(files.length, 1)
  assert.match(files[0], /component\/Table\.jsx$/)
})
