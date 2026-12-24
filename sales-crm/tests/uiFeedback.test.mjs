import * as schemas from '../src/validation/formSchemas.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { setImmediate } from 'node:timers'
import React from 'react'
import { parse } from '@babel/parser'
import { transformSync } from 'rolldown/utils'

function sourceFile(file) {
  const source = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8')
  const ast = parse(source, { sourceType: 'module', plugins: ['jsx'] })
  return { source, nodes: ast.program.body.map((node) => node.declaration || node) }
}

function load(file, name, mocks) {
  const { source, nodes } = sourceFile(file)
  const component = nodes.find((node) => node.id?.name === name)
  const context = vm.createContext({ ...schemas, React, ...mocks })
  vm.runInContext(transformSync(file, source.slice(component.start, component.end), { jsx: { runtime: 'classic' } }).code, context)
  return vm.runInContext(name, context)
}

test('list filters reset pagination, preserve search, and reach the API together', async () => {
  const { source, nodes } = sourceFile('context API/LeadContext.jsx')
  const statements = nodes.find((node) => node.id?.name === 'LeadProvider').body.body
  const state = {
    page: 4, searchQuery: 'salon', view: 'list', canReadLeads: true,
    stageFilter: '', priorityFilter: '', listRequest: { current: null },
    AbortController, console: { log() {} },
  }
  let request
  state.api = { get: async (path, options) => { request = { path, ...options }; return { data: { data: [], meta: { total: 0 } } } } }
  for (const field of ['page', 'stageFilter', 'priorityFilter', 'isLoading', 'leadsError', 'leads', 'hasLeadsLoaded', 'meta']) {
    state[`set${field[0].toUpperCase()}${field.slice(1)}`] = (value) => { state[field] = value }
  }
  const context = vm.createContext(Object.assign(state, schemas))
  const filter = statements.find((node) => node.id?.name === 'filterLeads')
  vm.runInContext(`(${source.slice(filter.start, filter.end)})`, context)('stage-id', 'HIGH')
  assert.equal(state.page, 1)
  assert.equal(state.searchQuery, 'salon')
  const effect = statements.find((node) => node.expression?.callee?.name === 'useEffect' && source.slice(node.start, node.end).includes('async function getLeads()')).expression.arguments[0]
  const run = vm.runInContext(`(${source.slice(effect.start, effect.end)})`, context)
  run()
  await new Promise(setImmediate)
  assert.equal(request.path, '/api/leads')
  assert.deepEqual({ ...request.params }, { page: 1, limit: 10, q: 'salon', stage: 'stage-id', priority: 'HIGH' })
  request = null
  state.view = 'kanban'
  run()
  assert.equal(request, null, 'table requests stay inactive while the board is open')
})

test('save forms use plain HTML forms with Zod handling validation', () => {
  for (const file of ['auth/Login', 'auth/ForgotPassword', 'auth/ResetPassword',
    'users/UserFormModal', 'profile/MyProfile', 'Leads/LeadFormModal',
    'Leads/LeadNotes', 'Leads/LeadTimeline', 'Leads/LeadLostReasonModal',
    'tasks/TaskFormModal', 'meetings/MeetingFormModal', 'proposals/ProposalFormModal',
    'proposals/ProposalDetails', 'master/Master', 'reports/ReportActions']) {
    const source = readFileSync(new URL(`../src/pages/${file}.jsx`, import.meta.url), 'utf8')
    assert.doesNotMatch(source, /ValidatedForm/)
    assert.match(source, /<form noValidate/)
    assert.match(source, /\.safeParse\(/)
  }
})

test('lead phone validation rejects invalid new values and preserves an unchanged saved international number', async () => {
  const { source, nodes } = sourceFile('pages/Leads/LeadFormModal.jsx')
  const handler = nodes.find((node) => node.id?.name === 'LeadFormModal').body.body.find((node) => node.id?.name === 'handleSubmit')
  let calls = 0, error = ''
  const state = {
    isLoading: false, isSaving: false, pending: false, loadError: '', isEditing: false,
    originalMobile: '', canReadMasters: false, canAssign: false, dialogRef: { current: null },
    console: { log() {} }, toast: { error(value) { error = value } }, setIsSaving() {},
    form: { salon: 'Salon', owner: 'Owner', mobile: '123456789', email: '', address: '', state: '',
      priority: 'MEDIUM', expectedRevenue: '', nextFollowup: '', painPoints: '', requirements: '' },
    onSave: async () => calls++,
  }
  const submit = vm.runInContext(`(${source.slice(handler.start, handler.end)})`, vm.createContext(Object.assign(state, schemas)))
  for (const mobile of ['123456789', '12345678901', '12345abcde', '+919876543210']) {
    state.form.mobile = mobile
    await submit({ preventDefault() {} })
    assert.match(error, /10-digit/)
  }
  assert.equal(calls, 0)
  state.form.mobile = '9876543210'
  await submit({ preventDefault() {} })
  assert.equal(calls, 1)
  state.isEditing = true
  state.form.mobile = state.originalMobile = '+919876543210'
  await submit({ preventDefault() {} })
  assert.equal(calls, 2)
})

test('one toaster follows the active native dialog and returns to the page when closed', () => {
  const effects = [], portals = [], body = {}, details = {}, form = {}
  let target = body, dialogs = [], observeChange, disconnected = false
  const mocks = { document: { body, querySelectorAll: () => dialogs }, accessDenied: null }
  const { source } = sourceFile('App.jsx')
  for (const match of source.matchAll(/<([A-Z]\w*)/g)) mocks[match[1]] = match[1]
  Object.assign(mocks, {
    useState: () => [target, (update) => { target = update(target) }],
    useEffect: (effect) => effects.push(effect),
    createPortal: (element, container) => { portals.push({ element, container }); return null },
    MutationObserver: class {
      constructor(callback) { observeChange = callback }
      observe() {}
      disconnect() { disconnected = true }
    },
  })
  const App = load('App.jsx', 'App', mocks)
  App()
  const cleanup = effects[0]()
  assert.equal(portals.at(-1).container, body)
  dialogs = [details, form]
  observeChange()
  App()
  assert.equal(portals.at(-1).container, form)
  dialogs = [details]
  observeChange()
  App()
  assert.equal(portals.at(-1).container, details)
  dialogs = []
  observeChange()
  App()
  assert.equal(portals.at(-1).container, body)
  const options = portals.at(-1).element.props.toastOptions
  assert.equal(options.success.style.background, '#15803d')
  assert.equal(options.error.style.background, '#b91c1c')
  cleanup()
  assert.ok(disconnected)
})

