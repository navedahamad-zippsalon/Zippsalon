import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { parse } from '@babel/parser'
import * as hierarchy from '../src/utils/hierarchy.js'
import { getApiErrorMessage } from '../src/utils/apiErrors.js'
import * as schemas from '../src/validation/formSchemas.js'

const founder = { id: 'founder', role: 'FOUNDER' }
const rep = { id: 'rep', role: 'SALES_EXECUTIVE', region: 'Mumbai' }
const manager = { id: 'manager', role: 'REGIONAL_SALES_MANAGER', region: 'Mumbai' }
const ownLead = { id: 'lead', execId: rep.id, exec: rep, city: { label: 'Mumbai' } }

// Exercise the real handlers with requests replaced by mocks. Nothing is written to the backend.
function handlers(file, component, state) {
  const source = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8')
  const ast = parse(source, { sourceType: 'module', plugins: ['jsx'] })
  let nodes = ast.program.body.map((node) => node.declaration || node)
  if (component) nodes = nodes.find((node) => node.id?.name === component).body.body
  const context = vm.createContext(Object.assign(state, schemas, hierarchy, { getApiErrorMessage }))
  for (const node of nodes) {
    if (node.type === 'FunctionDeclaration' && !node.id.name.endsWith('Provider')) context[node.id.name] = vm.runInContext(`(${source.slice(node.start, node.end)})`, context)
  }
  return context
}

test('lead ownership protects peer and senior records while allowing own and unassigned leads', () => {
  assert.equal(hierarchy.getLeadMutationError(rep, ownLead), '')
  assert.equal(hierarchy.getLeadMutationError(rep, { city: { label: 'Mumbai' } }), '')
  assert.match(hierarchy.getLeadMutationError(rep, { ...ownLead, execId: 'peer' }), /another representative/)
  assert.match(hierarchy.getLeadMutationError(manager, { ...ownLead, exec: { role: 'SALES_HEAD' } }), /senior/)
  assert.equal(hierarchy.getLeadMutationError(founder, { ...ownLead, exec: { role: 'ADMIN' } }), '')
})

test('assignment checks both candidate rank and the regional lead/candidate boundary', () => {
  assert.equal(hierarchy.getLeadAssignmentError(manager, ownLead, rep), '')
  assert.match(hierarchy.getLeadAssignmentError(manager, ownLead, { role: 'SALES_HEAD' }), /senior/)
  assert.match(hierarchy.getLeadAssignmentError(manager, ownLead, { ...rep, region: 'Delhi NCR' }), /region/)
  assert.match(hierarchy.getLeadAssignmentError(manager, { ...ownLead, city: { label: 'Delhi NCR' } }, rep), /region/)
  assert.equal(hierarchy.getLeadAssignmentError(founder, ownLead, { ...rep, region: 'Delhi NCR' }), '')
})

test('user role grants are strictly downward except for Founder; existing peer profiles remain editable', () => {
  assert.equal(hierarchy.canAssignUserRole(manager, 'SALES_EXECUTIVE'), true)
  assert.equal(hierarchy.canAssignUserRole(manager, manager.role), false)
  assert.equal(hierarchy.canAssignUserRole({ role: 'ADMIN' }, 'ADMIN'), false)
  assert.equal(hierarchy.canAssignUserRole(founder, 'FOUNDER'), true)
  assert.equal(hierarchy.canEditUser(manager, { role: 'SALES_HEAD' }), false)
  assert.equal(hierarchy.canEditUser(manager, { role: manager.role }), true)
})

test('only Founder and Admin can assign or edit Quality Checker accounts', () => {
  const checker = { role: 'QUALITY_CHECKER' }
  for (const role of ['FOUNDER', 'ADMIN']) {
    assert.equal(hierarchy.canAssignUserRole({ role }, checker.role), true)
    assert.equal(hierarchy.canEditUser({ role }, checker), true)
  }
  for (const role of ['SALES_HEAD', 'REGIONAL_SALES_MANAGER', 'SALES_EXECUTIVE', 'QUALITY_CHECKER']) {
    assert.equal(hierarchy.canAssignUserRole({ role }, checker.role), false)
    assert.equal(hierarchy.canEditUser({ role }, checker), false)
  }
})

test('user forms accept the Quality Checker role for create and edit', () => {
  const values = { name: 'Quality Checker', email: 'qc@example.com', mobile: '9876543210',
    role: 'QUALITY_CHECKER', region: '', password: 'Password123!' }
  assert.equal(schemas.userSchema(false).safeParse(values).success, true)
  assert.equal(schemas.userSchema(true).safeParse({ ...values, password: '' }).success, true)
})

test('forbidden assignment and stage mutations do not send requests', async () => {
  const state = handlers('context API/LeadContext.jsx', 'LeadProvider', {
    user: rep, hasPermission: () => true, leads: [{ ...ownLead, execId: 'peer' }], kanbanColumns: [],
    api: { put: () => assert.fail('Forbidden mutations must not reach the API') },
  })
  await assert.rejects(state.assignLead('lead', rep), /another representative/)
  await assert.rejects(state.changeLeadStage('lead', 'won'), /another representative/)
})

test('assignment preserves server owner role and region instead of reducing it to a name', async () => {
  let saved
  const state = handlers('context API/LeadContext.jsx', 'LeadProvider', {
    user: founder, hasPermission: () => true, leads: [ownLead], kanbanColumns: [], savingIds: [],
    setSavingIds() {}, setRefreshCount() {},
    api: { put: async () => ({ data: { data: { exec: { ...manager, name: 'Server name' } } } }) },
  })
  state.applyLead = (value) => { saved = value }
  await state.assignLead('lead', { ...manager, name: 'Dropdown name' })
  assert.equal(saved.exec.role, manager.role)
  assert.equal(saved.exec.region, 'Mumbai')
  assert.equal(saved.exec.name, 'Server name')
})

test('report options accept lost-reason and enforce exactly ten recipients', () => {
  assert.equal(schemas.reportOptionsSchema.safeParse({ type: 'lost-reason', format: 'xlsx', range: 'mtd' }).success, true)
  const recipients = Array.from({ length: 10 }, (_, index) => `person${index}@example.com`)
  assert.equal(schemas.reportEmailSchema.safeParse({ recipients: recipients.join(',') }).success, true)
  assert.equal(schemas.reportEmailSchema.safeParse({ recipients: [...recipients, 'extra@example.com'].join(',') }).success, false)
})

test('frontline users cannot download or email executive reports even through direct handlers', async () => {
  const messages = []
  const state = handlers('pages/reports/ReportActions.jsx', 'ReportActions', {
    type: 'executive-performance', canUseExecutiveReport: false, canDownload: true, canEmail: true,
    downloading: false, sending: false, toast: { error: (message) => messages.push(message) },
    downloadReport: () => assert.fail('Must not request a management report'),
    emailReport: () => assert.fail('Must not email a management report'),
  })
  await state.handleDownload()
  await state.handleEmail({ preventDefault() {} })
  assert.equal(messages.length, 2)
  assert.ok(messages.every((message) => message.includes('management')))
})

test('lost-reason email reaches the API with the correct type and recipient array', async () => {
  let sent
  const state = handlers('pages/reports/ReportActions.jsx', 'ReportActions', {
    type: 'lost-reason', format: 'pdf', range: 'mtd', recipients: 'manager@example.com',
    canUseExecutiveReport: false, canEmail: true, sending: false, setSending() {},
    toast: { error: (message) => assert.fail(message), success() {} },
    emailReport: async (values) => { sent = values },
  })
  await state.handleEmail({ preventDefault() {} })
  assert.equal(sent.type, 'lost-reason')
  assert.equal(sent.recipients[0], 'manager@example.com')
})

test('discount checks use percentage of amount without changing monetary payload fields', async () => {
  assert.equal(hierarchy.getDiscountPercent(1000, 100), 10)
  assert.equal(hierarchy.DISCOUNT_LIMITS.SALES_EXECUTIVE, 10)
  assert.equal(hierarchy.DISCOUNT_LIMITS.REGIONAL_SALES_MANAGER, 20)
  let message
  const state = handlers('pages/proposals/ProposalFormModal.jsx', 'ProposalFormModal', {
    canSave: true, saving: false, savingIds: [], proposalId: null, ready: true,
    form: { leadId: 'lead', planId: '', amount: '1000', discount: '110', validTill: '', terms: '' },
    exceedsDiscountLimit: true, discountLimit: 10, toast: { error: (value) => { message = value } },
    createProposal: () => assert.fail('Excess discount must not reach the API'),
  })
  await state.handleSubmit({ preventDefault() {} })
  assert.match(message, /10%/)
})

test('leaderboard sends region=all explicitly and keeps the server region metadata', async () => {
  let params
  const state = handlers('context API/LeaderboardContext.jsx', null, {
    api: { get: async (path, config) => {
      assert.equal(path, '/api/leaderboard')
      params = config.params
      return { data: { data: [], meta: { myRank: 3, region: config.params.region } } }
    } },
  })
  assert.equal((await state.getLeaderboard('mtd')).region, 'all')
  assert.equal(params.region, 'all')
  assert.equal((await state.getLeaderboard('mtd', undefined, 'Delhi NCR')).region, 'Delhi NCR')
  assert.equal(params.region, 'Delhi NCR')
})

test('user edits trim or clear region while omitting unchanged role and empty password', async () => {
  let sent
  const state = handlers('pages/users/UserFormModal.jsx', 'UserFormModal', {
    currentUser: manager, user: rep, isEditing: true, isSaving: false, pending: false,
    form: { name: 'Riya', email: 'riya@example.com', mobile: '', role: rep.role, region: ' Mumbai ', password: '' },
    setIsSaving() {}, formRef: { current: null }, toast: { error: (message) => assert.fail(message) },
    onSave: async (values) => { sent = values },
  })
  await state.handleSubmit({ preventDefault() {} })
  assert.equal(sent.region, 'Mumbai')
  assert.equal('role' in sent, false)
  assert.equal('password' in sent, false)
  state.form.region = ''
  await state.handleSubmit({ preventDefault() {} })
  assert.equal(sent.region, null)
})

test('user creation blocks equal or senior roles before contacting the backend', async () => {
  const state = handlers('context API/UserContext.jsx', 'UserProvider', {
    user: manager, hasPermission: () => true,
    api: { post: () => assert.fail('A forbidden grant must not reach the API') },
  })
  await assert.rejects(state.createUser({ role: manager.role }), /equal or higher/)
  await assert.rejects(state.createUser({ role: 'ADMIN' }), /equal or higher/)
})

test('governance codes provide clear messages while retaining server details for other failures', () => {
  assert.match(getApiErrorMessage({ response: { status: 403, data: { code: 'ERR_CANNOT_REASSIGN_SENIOR_LEAD' } } }), /senior/)
  assert.match(getApiErrorMessage({ response: { status: 400, data: { code: 'ERR_TERRITORY_MISMATCH' } } }), /region/)
  assert.match(getApiErrorMessage({ response: { data: { code: 'ERR_DISCOUNT_LIMIT_EXCEEDED', maxAllowedDiscount: 10, requiredRole: 'REGIONAL_SALES_MANAGER' } } }), /10%.*REGIONAL_SALES_MANAGER/)
  assert.match(getApiErrorMessage({ response: { status: 404 } }), /outside your access/)
  assert.equal(getApiErrorMessage({ response: { status: 409, data: { message: 'Email is already registered' } } }), 'Email is already registered')
})
