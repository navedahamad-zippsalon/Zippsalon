import * as loadingComponents from './helpers/loadingComponents.mjs'
import * as hierarchy from '../src/utils/hierarchy.js'
import * as apiErrors from '../src/utils/apiErrors.js'
import * as schemas from '../src/validation/formSchemas.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import React from 'react'
import { parse } from '@babel/parser'
import { transformSync } from 'rolldown/utils'

function sourceFile(file) {
  const source = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8')
  const ast = parse(source, { sourceType: 'module', plugins: ['jsx'] })
  return { source, nodes: ast.program.body.map((node) => node.declaration || node) }
}

function handlers(file, name, state) {
  const { source, nodes } = sourceFile(file)
  const component = nodes.find((node) => node.id?.name === name)
  const context = vm.createContext({ ...loadingComponents, ...schemas, ...hierarchy, ...apiErrors, console: { log() {} }, toast: { success() {}, error() {} }, ...state })
  for (const node of component.body.body) {
    if (node.type === 'FunctionDeclaration') {
      context[node.id.name] = vm.runInContext(`(${source.slice(node.start, node.end)})`, context)
    }
  }
  return context
}

function assignmentState(api, allowed = true) {
  const lead = { id: 'lead', salon: 'Salon', stage: { id: 'new' }, exec: { id: 'old', name: 'Old' } }
  const state = {
    user: { id: 'manager', role: 'FOUNDER' }, savingIds: [], refreshCount: 0, hasPermission: () => allowed, api,
    leads: [lead, { id: 'other' }], kanbanColumns: [],
    latestLists: { current: { leads: [lead], kanbanColumns: [], searchQuery: '' } },
    listRequest: { current: null }, boardRequest: { current: null },
  }
  for (const key of ['savingIds', 'leads', 'kanbanColumns', 'refreshCount']) {
    state[`set${key[0].toUpperCase()}${key.slice(1)}`] = (value) => {
      state[key] = typeof value === 'function' ? value(state[key]) : value
    }
  }
  // Closures and the VM must share the same mutable state object.
  const context = vm.createContext(Object.assign(state, schemas, hierarchy, apiErrors))
  const { source, nodes } = sourceFile('context API/LeadContext.jsx')
  for (const node of nodes.find((node) => node.id?.name === 'LeadProvider').body.body) {
    if (node.type === 'FunctionDeclaration') {
      context[node.id.name] = vm.runInContext(`(${source.slice(node.start, node.end)})`, context)
    }
  }
  return context
}

test('assignment sends execId, keeps unrelated rows, and refreshes backend ownership scope', async () => {
  let finish, request
  const state = assignmentState({ put: (path, body) => {
    request = { path, body }
    return new Promise((resolve) => { finish = resolve })
  } })
  const other = state.leads[1]
  const saving = state.assignLead('lead', { id: 'new', name: 'New', email: 'not needed' })
  assert.equal(state.savingIds.includes('lead'), true)
  assert.equal(state.leads[0].exec.id, 'old')
  assert.equal(request.path, '/api/leads/lead/assign')
  assert.equal(JSON.stringify(request.body), '{"execId":"new"}')
  finish({ data: { data: { id: 'lead' } } })
  await saving
  assert.equal(state.leads[0].exec.name, 'New')
  assert.equal(state.leads[1], other)
  assert.equal(state.savingIds.length, 0)
  assert.equal(state.refreshCount, 1)
})

test('failed assignment keeps the previous assignee and releases the pending row', async () => {
  const state = assignmentState({ put: async () => { throw new Error('Denied') } })
  await assert.rejects(state.assignLead('lead', { id: 'new', name: 'New' }), /Denied/)
  assert.equal(state.leads[0].exec.id, 'old')
  assert.equal(state.savingIds.length, 0)
  assert.equal(state.refreshCount, 0)
})

test('assignment is blocked without permission and while the same lead is saving', async () => {
  const state = assignmentState({ put: () => assert.fail('Must not send') }, false)
  await assert.rejects(state.assignLead('lead', { id: 'new' }), /permission/)
  state.hasPermission = () => true
  state.savingIds = ['lead']
  await assert.rejects(state.assignLead('lead', { id: 'new' }), /already being saved/)
})

test('assignee options include every active-user page and skip requests without user access', async () => {
  const { source, nodes } = sourceFile('context API/LeadContext.jsx')
  const component = nodes.find((node) => node.id?.name === 'LeadProvider')
  const effect = component.body.body.find((node) => node.type === 'ExpressionStatement' &&
    node.expression.callee?.name === 'useEffect' && source.slice(node.start, node.end).includes('async function loadAssignees'))
    .expression.arguments[0]
  const calls = []
  let users
  const state = vm.createContext({ ...loadingComponents, ...schemas, ...hierarchy, ...apiErrors,
    canReadLeads: true, canAssignLeads: true, canReadUsers: true, AbortController,
    setAssigneesLoading() {}, setAssigneesError() {}, setAssignees: (value) => { users = value },
    api: { get: async (path, options) => {
      calls.push({ path, ...options.params })
      return { data: { data: [{ id: `user-${options.params.page}` }], meta: { totalPages: 2 } } }
    } },
  })
  const run = vm.runInContext(`(${source.slice(effect.start, effect.end)})`, state)
  run()
  await new Promise(setImmediate)
  assert.equal(users.length, 2)
  assert.deepEqual(calls.map((call) => call.page), [1, 2])
  assert.ok(calls.every((call) => call.path === '/api/user' && call.status === 'active'))
  state.canReadUsers = false
  run()
  assert.equal(calls.length, 2)
})

test('popup saves profile fields first and reports partial assignment failure', async () => {
  const calls = []
  const state = handlers('pages/Leads/Leads.jsx', 'Leads', {
    editingLeadId: 'lead', currentDetailsId: { current: null },
    updateLead: async (id, values) => calls.push({ id, values }),
    assignLead: async () => { throw new Error('Assignment denied') },
    setSuccessMessage: () => assert.fail('Must not show success'),
  })
  await assert.rejects(state.saveLead({ salon: 'Edited' }, {}, { id: 'new' }), /details saved, but assignment failed/)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].values.salon, 'Edited')
  assert.equal('execId' in calls[0].values, false)
})

function loadComponent(file, name, mocks) {
  const { source, nodes } = sourceFile(file)
  const code = nodes.filter((node) => node.type !== 'ImportDeclaration' && node.type !== 'ExportDefaultDeclaration')
    .map((node) => source.slice(node.start, node.end)).join('\n')
  const context = vm.createContext({ ...loadingComponents, useAuth: () => ({ user: { id: 'manager', role: 'FOUNDER' } }), ...schemas, ...hierarchy, ...apiErrors, React, ...React, AbortController, Modal: 'modal', SearchableSelect: 'select', console: { log() {} }, toast: { success() {}, error() {} }, ...mocks })
  vm.runInContext(transformSync(file, code, { jsx: { runtime: 'classic' } }).code, context)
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

test('shared dropdown preserves an inactive assignee and returns the selected active user', () => {
  const active = { id: 'new', name: 'New' }
  let selected
  const Select = loadComponent('pages/Leads/LeadAssigneeSelect.jsx', 'LeadAssigneeSelect', {
    useLeads: () => ({ assignees: [active], assigneesLoading: false, assigneesError: '' }),
  })
  const select = Select({ lead: { salon: 'Salon', exec: { id: 'old', name: 'Inactive' } },
    onAssign: (lead, user) => { selected = user } })
  assert.equal(select.props.value, 'old')
  assert.equal(find(select, (el) => el.type === 'option' && el.props.value === 'old').props.children, 'Inactive')
  select.props.onChange({ target: { value: 'new' } })
  assert.equal(selected, active)
})

for (const allowed of [true, false]) {
  test(`edit popup ${allowed ? 'sends changed' : 'omits unauthorized'} assignment separately from profile values`, async () => {
    const states = [], effects = []
    let index = 0, sent
    const assignee = { id: 'new', name: 'New' }
    const Form = loadComponent('pages/Leads/LeadFormModal.jsx', 'LeadFormModal', {
      useState(initial) {
        const position = index++
        if (!(position in states)) states[position] = initial
        return [states[position], (value) => { states[position] = typeof value === 'function' ? value(states[position]) : value }]
      },
      useEffect: (effect) => effects.push(effect),
      useRef: () => ({ current: { showModal() {}, close() {} } }),
      useAuth: () => ({ hasPermission: (key) => key !== 'leads.assign' || allowed }),
      useLeads: () => ({ assignees: [assignee], assigneesLoading: false, assigneesError: '',
        loadLeadForm: async () => ({ cities: [], sources: [], lead: {
          salon: 'Salon', owner: 'Owner', mobile: '1234567890', exec: { id: 'old', name: 'Old' },
        } }),
      }),
      LoadingSkeleton: () => null, PermissionGate: () => null, LeadAssigneeSelect: 'assignee-select',
      ValidatedForm: 'form', 
    })
    const props = { leadId: 'lead', onClose() {}, onSave: async (...args) => { sent = args } }
    function render() { index = 0; return Form(props) }
    render()
    effects[0]()
    await new Promise(setImmediate)
    let form = render()
    const select = find(form, (el) => el.type === 'assignee-select')
    if (allowed) {
      assert.equal(select.props.lead.execId, 'old')
      select.props.onAssign({}, assignee)
      form = render()
    } else {
      assert.equal(select, null)
    }
    await find(form, (el) => el.type === 'form').props.onSubmit({ preventDefault() {} })
    assert.equal('execId' in sent[0], false)
    assert.equal(sent[2], allowed ? assignee : undefined)
  })
}

test('create form sends a Masters city ID, rejects unknown IDs, and preserves assignment', async () => {
  const states = [], effects = []
  let index = 0, sent, message
  const assignee = { id: 'new', name: 'New' }
  const city = { id: 'city-1', label: 'Mumbai' }
  const Form = loadComponent('pages/Leads/LeadFormModal.jsx', 'LeadFormModal', {
    useState(initial) {
      const position = index++
      if (!(position in states)) states[position] = initial
      return [states[position], (value) => { states[position] = typeof value === 'function' ? value(states[position]) : value }]
    },
    useEffect: (effect) => effects.push(effect),
    useRef: () => ({ current: { showModal() {}, close() {} } }),
    useAuth: () => ({ hasPermission: () => true }),
    useLeads: () => ({ assignees: [assignee], assigneesLoading: false, assigneesError: '',
      loadLeadForm: async () => ({ cities: [city], sources: [], lead: null }),
    }),
    LoadingSkeleton: () => null, PermissionGate: 'permission-gate', LeadAssigneeSelect: 'assignee-select',
    ValidatedForm: 'form', toast: { error: (value) => { message = value } },
  })
  const props = { onClose() {}, onSave: async (...args) => { sent = args } }
  function render() { index = 0; return Form(props) }
  function change(name, value) {
    find(render(), (el) => el.props.name === name).props.onChange({ target: { name, value } })
  }
  render()
  effects[0]()
  await new Promise(setImmediate)
  change('salon', 'Salon')
  change('owner', 'Owner')
  change('mobile', '9876543210')
  const cityInput = find(render(), (el) => el.props.name === 'cityId')
  assert.equal(cityInput.type, 'select')
  change('cityId', city.id)
  find(render(), (el) => el.type === 'assignee-select').props.onAssign({}, assignee)
  await find(render(), (el) => el.type === 'form').props.onSubmit({ preventDefault() {} })
  assert.equal(sent[0].cityId, city.id)
  assert.equal('cityName' in sent[0], false)
  assert.equal(sent[1].city.id, city.id)
  assert.equal(sent[2], assignee)
  assert.equal('execId' in sent[0], false)

  sent = undefined
  change('cityId', 'Unknown city')
  await find(render(), (el) => el.type === 'form').props.onSubmit({ preventDefault() {} })
  assert.equal(sent, undefined)
  assert.ok(message)

  for (const invalid of ['<script>alert(1)</script>', 'x'.repeat(129)]) {
    sent = undefined
    change('cityId', invalid)
    await find(render(), (el) => el.type === 'form').props.onSubmit({ preventDefault() {} })
    assert.equal(sent, undefined)
    assert.ok(message)
  }

  change('cityId', '')
  await find(render(), (el) => el.type === 'form').props.onSubmit({ preventDefault() {} })
  assert.equal(sent[0].cityId, null)
})

test('create saves the lead before assigning the selected user', async () => {
  const calls = []
  const state = handlers('pages/Leads/Leads.jsx', 'Leads', {
    editingLeadId: null,
    createLead: async (values) => { calls.push({ action: 'create', values }); return { id: 'created-lead' } },
    assignLead: async (id, user) => { calls.push({ action: 'assign', id, user }) },
  })
  const assignee = { id: 'user-1', name: 'User' }
  await state.saveLead({ salon: 'Salon' }, {}, assignee)
  assert.deepEqual(calls.map((call) => call.action), ['create', 'assign'])
  assert.equal(calls[1].id, 'created-lead')
  assert.equal(calls[1].user, assignee)
  calls.length = 0
  await state.saveLead({ salon: 'Salon' })
  assert.deepEqual(calls.map((call) => call.action), ['create'])
})

test('create reports failed assignment as partial success so the form can close without a duplicate', async () => {
  let message, creates = 0
  const state = handlers('pages/Leads/Leads.jsx', 'Leads', {
    editingLeadId: null,
    createLead: async () => { creates++; return { id: 'created-lead' } },
    assignLead: async () => { throw new Error('Assignment denied') },
    toast: { error: (value) => { message = value }, success: () => assert.fail('Must not claim full success') },
  })
  await state.saveLead({ salon: 'Salon' }, {}, { id: 'user-1' })
  assert.equal(creates, 1)
  assert.match(message, /Lead created, but assignment failed/)
})
