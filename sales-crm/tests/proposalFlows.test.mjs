import * as hierarchy from '../src/utils/hierarchy.js'
import * as apiErrors from '../src/utils/apiErrors.js'
import * as schemas from '../src/validation/formSchemas.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { setImmediate } from 'node:timers/promises'
import { parse } from '@babel/parser'
import { getProposalStatusOptions } from '../src/pages/proposals/proposalHelpers.js'

// Run the real functions with mocked requests so no proposal is changed on the server.
function functionsFrom(path, componentName, state) {
  const source = readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8')
  const ast = parse(source, { sourceType: 'module', plugins: ['jsx'] })
  let nodes = ast.program.body.map((node) => node.declaration || node)
  if (componentName) nodes = nodes.find((node) => node.id?.name === componentName).body.body
  const context = vm.createContext(Object.assign(state, schemas, hierarchy, apiErrors))
  for (const node of nodes) {
    if (node.type === 'FunctionDeclaration' && node.id.name !== 'ProposalProvider') {
      context[node.id.name] = vm.runInContext(`(${source.slice(node.start, node.end)})`, context)
    }
  }
  return context
}

test('summary reads top-level KPI values and sends the selected range', async () => {
  const body = { success: true, sent: 8, signed: 4, awaiting: 3, pipelineValue: 330000 }
  const state = functionsFrom('context API/ProposalContext.jsx', null, { api: {
    get: async (path, config) => {
      assert.equal(path, '/api/proposals/stats')
      assert.equal(config.params.range, 'month')
      return { data: body }
    },
  } })
  assert.equal(await state.getProposalStats('month'), body)
})

for (const channel of ['email', 'whatsapp']) {
  test(`${channel} send preserves the updated proposal and delivery information through the popup`, async () => {
    const saved = { id: 'proposal-1', status: 'SENT', sentAt: '2026-11-12T10:00:00Z' }
    const body = { success: true, data: saved,
      ...(channel === 'whatsapp' ? { whatsappLink: 'https://wa.me/919876543210?text=test' } : { sentTo: 'test@example.com' }),
    }
    const apiContext = functionsFrom('context API/ProposalContext.jsx', null, { api: {
      post: async (path, values) => {
        assert.equal(path, '/api/proposals/proposal-1/send')
        assert.equal(values.channel, channel)
        return { data: body }
      },
    } })
    const state = functionsFrom('pages/proposals/ProposalDetails.jsx', 'ProposalDetails', {
      proposalId: 'proposal-1', proposal: { id: 'proposal-1', status: 'DRAFT' },
      loading: false, busy: [], savingIds: [], URL,
      sendProposal: apiContext.sendProposal,
      setBusy() {}, setSavingIds() {}, setSignature() {}, setSignerName() {},
      window: { location: { assign: (url) => { state.redirectUrl = url } } },
      setProposal: (value) => { state.proposal = value },
      onChanged: (value) => { state.changed = value },
      toast: { success() {}, error: (message) => assert.fail(message) },
    })
    const result = await apiContext.sendProposal('proposal-1', channel)
    assert.equal(result, body)
    await state.handleSend(channel)
    assert.equal(state.proposal.status, 'SENT')
    assert.equal(state.changed.sentAt, saved.sentAt)
    assert.equal(state.redirectUrl, channel === 'whatsapp' ? body.whatsappLink : undefined)
  })
}

function formState(options = {}) {
  const state = functionsFrom('pages/proposals/ProposalFormModal.jsx', 'ProposalFormModal', {
    exceedsDiscountLimit: false, discountLimit: 100, canSave: true, saving: false, savingIds: [], proposalId: null, ready: true,
    form: { leadId: 'lead-1', planId: '', amount: '100', discount: '0', validTill: '', terms: '' },
    editing: false, canReadPlans: true, record: null, leads: [{ id: 'lead-1', salon: 'Salon' }], plans: [],
    formRef: { current: null }, setSavingIds() {}, setSaving() {}, console: { log() {} },
    toast: { error: (message) => { state.error = message } },
    proposalErrorMessage: async (error) => error.message,
    createProposal: async (values) => { state.created = values; return { id: 'new' } },
    updateProposal: async (id, values) => { state.updated = values; return { id } },
    onSaved: (value) => { state.saved = value }, ...options,
  })
  return state
}

for (const [amount, discount] of [['0', '0'], ['-1', '0'], ['100', '101'], ['100', '-1'], ['bad', '0']]) {
  test(`form blocks invalid amount ${amount} and discount ${discount}`, async () => {
    const state = formState()
    state.form.amount = amount
    state.form.discount = discount
    await state.handleSubmit({ preventDefault() {} })
    assert.ok(state.error)
    assert.equal(state.created, undefined)
    assert.equal(state.updated, undefined)
  })
}

test('creating accepts a discount equal to amount and includes the selected salon', async () => {
  const state = formState()
  state.form.discount = '100'
  await state.handleSubmit({ preventDefault() {} })
  assert.equal(state.created.amount, 100)
  assert.equal(state.created.discount, 100)
  assert.equal(state.created.leadId, 'lead-1')
  assert.equal(state.saved.id, 'new')
})

test('editing omits leadId and preserves the original salon and inaccessible plan', async () => {
  const record = { id: 'existing', leadId: 'lead-1', lead: { id: 'lead-1', salon: 'Original' }, planId: 'plan-1' }
  const state = formState({ editing: true, proposalId: record.id, record, canReadPlans: false })
  await state.handleSubmit({ preventDefault() {} })
  assert.equal(Object.hasOwn(state.updated, 'leadId'), false)
  assert.equal(Object.hasOwn(state.updated, 'planId'), false)
  assert.equal(state.saved.lead, record.lead)
  assert.equal(state.saved.leadId, record.leadId)
  assert.equal(state.saved.planId, record.planId)
})

test('failed saves keep the form open and preserve entered values', async () => {
  let closed = false
  const state = formState({ createProposal: async () => { throw new Error('Unable to save') }, onClose: () => { closed = true } })
  await state.handleSubmit({ preventDefault() {} })
  assert.equal(state.error, 'Unable to save')
  assert.equal(closed, false)
  assert.equal(state.form.amount, '100')
})

test('status options exclude backward moves and require the signature form for SIGNED', () => {
  assert.deepEqual(getProposalStatusOptions('DRAFT'), ['DRAFT', 'SENT', 'VIEWED', 'NEGOTIATION'])
  assert.deepEqual(getProposalStatusOptions('SENT'), ['SENT', 'VIEWED', 'NEGOTIATION'])
  assert.deepEqual(getProposalStatusOptions('VIEWED'), ['VIEWED', 'NEGOTIATION'])
  assert.deepEqual(getProposalStatusOptions('NEGOTIATION'), ['NEGOTIATION'])
  assert.deepEqual(getProposalStatusOptions('SIGNED'), ['SIGNED'])
  assert.deepEqual(getProposalStatusOptions('UNKNOWN'), [])
})

test('table handler blocks backward transitions even if called directly', async () => {
  const state = functionsFrom('pages/proposals/Proposals.jsx', 'Proposals', {
    hasPermission: () => true, savingIds: [], getProposalStatusOptions,
    updateProposal: () => assert.fail('A backward transition must not reach the API'),
  })
  await state.changeStatus({ id: 'proposal-1', status: 'SENT' }, 'DRAFT')
  await state.changeStatus({ id: 'proposal-1', status: 'SENT' }, 'SIGNED')
})

test('summary reload requests a fresh URL after a proposal is created', async () => {
  let now = 1000
  let pipelineValue = 100
  const cachedResponses = new Map()
  const state = functionsFrom('context API/ProposalContext.jsx', null, {
    Date: { now: () => now },
    api: { get: async (path, { params }) => {
      const key = `${path}?${new URLSearchParams(params)}`
      if (!cachedResponses.has(key)) cachedResponses.set(key, { success: true, pipelineValue })
      return { data: cachedResponses.get(key) }
    } },
  })
  assert.equal((await state.getProposalStats('all')).pipelineValue, 100)
  pipelineValue = 250
  now = 2000
  assert.equal((await state.getProposalStats('all')).pipelineValue, 250)
})

test('successful create notifies the page and requests a new summary without clearing rows', async () => {
  const existing = { id: 'existing', amount: 50 }
  const page = functionsFrom('pages/proposals/Proposals.jsx', 'Proposals', {
    records: [existing], statsVersion: 0, refreshCount: 0,
    listRequest: { current: null }, setLoading() {}, toast: { success() {} },
  })
  page.setStatsVersion = (update) => { page.statsVersion = update(page.statsVersion) }
  page.setRefreshCount = (update) => { page.refreshCount = update(page.refreshCount) }
  page.setRecords = (update) => { page.records = update(page.records) }
  const form = formState({ onSaved: page.handleSaved })
  await form.handleSubmit({ preventDefault() {} })
  assert.equal(page.statsVersion, 1)
  assert.equal(page.refreshCount, 1)
  assert.equal(page.records[0], existing)

  // The counter from the page must reach the summary effect.
  const source = readFileSync(new URL('../src/pages/proposals/Proposals.jsx', import.meta.url), 'utf8')
  assert.match(source, /<ProposalStats refreshCount=\{statsVersion\}/)
})

test('summary refresh keeps cards visible and ignores an older response after saving', async () => {
  const source = readFileSync(new URL('../src/pages/proposals/ProposalStats.jsx', import.meta.url), 'utf8')
  const ast = parse(source, { sourceType: 'module', plugins: ['jsx'] })
  const component = ast.program.body.find((node) => node.id?.name === 'ProposalStats')
  const effect = component.body.body.find((node) => node.expression?.callee?.name === 'useEffect').expression
  assert.ok(effect.arguments[1].elements.some((node) => node.name === 'refreshCount'))
  const requests = []
  const state = vm.createContext({ ...schemas, ...hierarchy, ...apiErrors,
    AbortController, range: 'month', stats: { pipelineValue: 100 }, hasLoaded: true,
    getProposalStats: (range, signal) => new Promise((resolve) => { requests.push({ range, signal, resolve }) }),
  })
  for (const field of ['stats', 'hasLoaded', 'loading', 'error']) {
    state[`set${field[0].toUpperCase()}${field.slice(1)}`] = (value) => { state[field] = value }
  }
  const load = vm.runInContext(`(${source.slice(effect.arguments[0].start, effect.arguments[0].end)})`, state)
  const cancelOldRequest = load()
  assert.equal(state.hasLoaded, true)
  assert.equal(state.stats.pipelineValue, 100)
  cancelOldRequest()
  load()
  requests[1].resolve({ pipelineValue: 250 })
  await setImmediate()
  assert.equal(state.stats.pipelineValue, 250)
  requests[0].resolve({ pipelineValue: 100 })
  await setImmediate()
  assert.equal(state.stats.pipelineValue, 250)
  assert.equal(state.loading, false)
  assert.equal(requests[1].range, 'month')
})
