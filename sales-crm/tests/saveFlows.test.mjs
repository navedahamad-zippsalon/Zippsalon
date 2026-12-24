import * as hierarchy from '../src/utils/hierarchy.js'
import * as apiErrors from '../src/utils/apiErrors.js'
import * as schemas from '../src/validation/formSchemas.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { setImmediate } from 'node:timers/promises'
import { parse } from '@babel/parser'

// Exercise the real page handlers with delayed API responses, without a backend.
function handlers(file, componentName, state) {
  const source = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8')
  const ast = parse(source, { sourceType: 'module', plugins: ['jsx'] })
  const component = ast.program.body.map((node) => node.declaration || node)
    .find((node) => node.type === 'FunctionDeclaration' && node.id.name === componentName)
  assert.ok(component, `Missing component ${componentName}`)
  state.console = { log() {} }
  state.user = { id: 'manager', role: 'FOUNDER' }
  state.toast = {
    success: (message) => { state.lastToast = { type: 'success', message } },
    error: (message) => { state.lastToast = { type: 'error', message } },
  }
  state.readOnly ??= false
  const context = vm.createContext(Object.assign(state, schemas, hierarchy, apiErrors))
  for (const node of component.body.body) {
    if (node.type === 'FunctionDeclaration') {
      context[node.id.name] = vm.runInContext(`(${source.slice(node.start, node.end)})`, context)
    }
  }
  return context
}

function stateSetters(state, fields) {
  for (const field of fields) {
    state[`set${field[0].toUpperCase()}${field.slice(1)}`] = (update) => {
      state[field] = typeof update === 'function' ? update(state[field]) : update
    }
  }
  return state
}

function deferred() {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

function meetingsState(api) {
  const state = stateSetters({
    meetings: [{ id: 'a', status: 'SCHEDULED' }, { id: 'b', status: 'SCHEDULED' }],
    savingIds: [], loading: false, refreshCount: 0, listRequest: { current: null },
    message: '', hasLoaded: true, api, canUpdate: true, hasPermission: () => true,
  }, ['meetings', 'savingIds', 'loading', 'refreshCount', 'message', 'messageType', 'hasLoaded'])
  return handlers('pages/meetings/Meetings.jsx', 'Meetings', state)
}

test('a status save keeps the table intact and only marks its own record pending', async () => {
  const request = deferred()
  const state = meetingsState({ put: () => request.promise })
  const other = state.meetings[1]
  const saving = state.changeStatus(state.meetings[0], 'COMPLETED')
  assert.equal(state.savingIds.includes('a'), true)
  assert.equal(state.savingIds.includes('status:a'), true)
  assert.equal(state.savingIds.includes('delete:a'), false)
  assert.equal(state.savingIds.includes('b'), false)
  assert.equal(state.loading, false)
  assert.equal(state.meetings[0].status, 'SCHEDULED')
  request.resolve({})
  await saving
  assert.equal(state.meetings[0].status, 'COMPLETED')
  assert.equal(state.lastToast.type, 'success')
  assert.equal(state.meetings[1], other)
  assert.equal(state.refreshCount, 1)
  assert.equal(state.savingIds.length, 0)
})

test('two rows can save independently and one completion does not unlock the other', async () => {
  const first = deferred(), second = deferred()
  const state = meetingsState({ put: (path) => path.includes('/a/') ? first.promise : second.promise })
  const savingA = state.changeStatus(state.meetings[0], 'COMPLETED')
  const savingB = state.changeStatus(state.meetings[1], 'NO_SHOW')
  first.resolve({})
  await savingA
  assert.equal(state.savingIds.includes('b'), true)
  second.resolve({})
  await savingB
  assert.equal(state.meetings[0].status, 'COMPLETED')
  assert.equal(state.meetings[1].status, 'NO_SHOW')
})

test('a rejected status change preserves data and clears the pending record', async () => {
  const state = meetingsState({ put: async () => { throw new Error('Offline') } })
  const original = state.meetings[0]
  await state.changeStatus(original, 'COMPLETED')
  assert.equal(state.meetings[0], original)
  assert.equal(state.savingIds.length, 0)
  assert.match(state.lastToast.message, /Offline/)
  assert.equal(state.lastToast.type, 'error')
})

test('cancelled deletion makes no request or toast; confirmed deletion toasts after the response', async () => {
  const request = deferred()
  let calls = 0
  const state = meetingsState({ delete: () => { calls++; return request.promise } })
  state.confirmAction = async () => false
  await state.deleteMeeting(state.meetings[0])
  assert.equal(calls, 0)
  assert.equal(state.lastToast, undefined)
  state.confirmAction = async () => true
  const deleting = state.deleteMeeting(state.meetings[0])
  await setImmediate()
  assert.equal(calls, 1)
  assert.equal(state.lastToast, undefined)
  request.resolve({})
  await deleting
  assert.equal(state.meetings.some((meeting) => meeting.id === 'a'), false)
  assert.equal(state.lastToast.type, 'success')
})

test('editing an assignee merges its label while refreshing backend matches', async () => {
  const state = meetingsState({ put: async () => ({ data: { data: { id: 'a' } } }) })
  state.selectedMeeting = state.meetings[0]
  const other = state.meetings[1]
  await state.handleSave({ execId: 'new' }, { exec: { id: 'new', name: 'New executive' } })
  assert.equal(state.meetings[0].exec.name, 'New executive')
  assert.equal(state.meetings[0].status, 'SCHEDULED')
  assert.equal(state.meetings[1], other)
  assert.equal(state.refreshCount, 1)
})

test('an overlapping older read is cancelled and restarted without removing rows', () => {
  const state = meetingsState({})
  let aborted = false
  state.listRequest.current = { abort: () => { aborted = true } }
  const original = state.meetings
  state.cancelOldRead()
  assert.equal(aborted, true)
  assert.equal(state.meetings, original)
  assert.equal(state.refreshCount, 1)
  state.cancelOldRead()
  assert.equal(state.refreshCount, 2)
})

test('a form closed during saving cannot close a later popup', async () => {
  const request = deferred()
  let closed = 0
  const state = stateSetters({
    saving: false, pending: false, canSave: true, ready: true, editing: true,
    canReadUsers: false, form: { date: '2026-11-06', time: '10:00', type: 'GOOGLE_MEET', linkOrLocation: '', notes: '', leadId: 'lead', execId: '' },
    meeting: { id: 'a' }, users: [], leads: [], dialogRef: { current: {} },
    onSave: () => request.promise, onClose: () => { closed += 1 }, error: '',
  }, ['saving', 'error'])
  handlers('pages/meetings/MeetingFormModal.jsx', 'MeetingFormModal', state)
  const saving = state.saveMeeting({ preventDefault() {} })
  state.dialogRef.current = null
  request.resolve()
  await saving
  assert.equal(closed, 0)
  assert.equal(state.saving, false)
})

test('task status updates preserve every unrelated task', async () => {
  const other = { id: 'b', status: 'TODO', title: 'Other task' }
  const state = stateSetters({
    tasks: [{ id: 'a', status: 'TODO' }, other], savingIds: [], canUpdate: true,
    loading: false, message: '', actionError: '', refreshCount: 0, listRequest: { current: null },
    updateTaskStatus: async () => ({ data: { completedAt: '2026-11-06' } }),
  }, ['tasks', 'savingIds', 'loading', 'message', 'actionError', 'refreshCount'])
  handlers('pages/tasks/Tasks.jsx', 'Tasks', state)
  await state.changeStatus(state.tasks[0], 'DONE')
  assert.equal(state.tasks[0].status, 'DONE')
  assert.equal(state.tasks[0].completedAt, '2026-11-06')
  assert.equal(state.tasks[1], other)
})

test('a lead move updates the source/destination counts without touching another column', () => {
  const lead = { id: 'a', stage: { id: 'new' } }
  const unrelated = { stage: { id: 'other' }, count: 0, leads: [] }
  const columns = [
    { stage: { id: 'new' }, count: 1, leads: [lead] },
    { stage: { id: 'won' }, count: 0, leads: [] }, unrelated,
  ]
  const state = stateSetters({
    leads: [lead], kanbanColumns: columns, meta: { total: 1 }, kanbanTotal: 1,
    latestLists: { current: { leads: [lead], kanbanColumns: columns, searchQuery: '' } },
    listRequest: { current: null }, boardRequest: { current: null },
  }, ['leads', 'kanbanColumns', 'meta', 'kanbanTotal'])
  handlers('context API/LeadContext.jsx', 'LeadProvider', state)
  state.applyLead({ id: 'a', stage: { id: 'won' }, score: 100 })
  assert.equal(state.kanbanColumns[0].count, 0)
  assert.equal(state.kanbanColumns[1].count, 1)
  assert.equal(state.kanbanColumns[1].leads[0].score, 100)
  assert.equal(state.kanbanColumns[2], unrelated)
})

test('finishing one user save keeps a different user pending and never stores the submitted password', async () => {
  const state = stateSetters({
    users: [{ id: 'a', name: 'Before' }, { id: 'b', name: 'Other' }],
    savingIds: ['b'], latestList: { current: { users: [{ id: 'a' }], searchQuery: '' } },
    listRequest: { current: null }, hasPermission: () => true,
    api: { put: async () => ({ data: { data: { id: 'a' } } }) },
  }, ['users', 'savingIds'])
  handlers('context API/UserContext.jsx', 'UserProvider', state)
  await state.updateUser('a', { name: 'After', password: 'submitted-password' })
  assert.equal(state.users[0].name, 'After')
  assert.equal('password' in state.users[0], false)
  assert.equal(state.savingIds.includes('b'), true)
})
