import * as hierarchy from '../src/utils/hierarchy.js'
import * as apiErrors from '../src/utils/apiErrors.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { parse } from '@babel/parser'
import * as schemas from '../src/validation/formSchemas.js'

const lead = {
  salon: ' Salon ', owner: ' Owner ', mobile: '9876543210', email: '', address: '', state: '',
  cityId: '', sourceId: '', priority: 'MEDIUM', expectedRevenue: '', nextFollowup: '',
  painPoints: '', requirements: '', execId: '',
}
const user = { name: ' User ', email: ' user@example.com ', mobile: '', role: 'ADMIN', password: 'password' }
const task = { title: ' Task ', priority: 'MEDIUM', dueDate: '', leadId: '', assigneeId: '' }
const meeting = { leadId: 'lead', date: '2026-11-12', time: '10:30', type: 'GOOGLE_MEET', linkOrLocation: '', notes: '', execId: '' }
const proposal = { leadId: 'lead', planId: '', amount: '10.25', discount: '0', validTill: '', terms: '' }

test('shared person names accept real punctuation and reject markup, numbers, and over 20 characters', () => {
  for (const name of ['Yash', 'Mary Jane', 'Anne-Marie', 'O’Connor', 'A. Kumar', 'यश']) {
    assert.equal(schemas.userSchema(false).safeParse({ ...user, name }).success, true, name)
    assert.equal(schemas.profileSchema().safeParse({ ...user, name }).success, true, name)
  }
  for (const name of ['yash <abxhavshcvashjcba>sacbasdgvcyugsdyuhcba<', 'a'.repeat(21), '12345', 'Yash123', 'A', '<script>alert(1)</script>']) {
    assert.equal(schemas.userSchema(false).safeParse({ ...user, name }).success, false, name)
    assert.equal(schemas.profileSchema().safeParse({ ...user, name }).success, false, name)
    assert.equal(schemas.leadSchema().safeParse({ ...lead, owner: name }).success, false, name)
    assert.equal(schemas.signProposalSchema.safeParse({ signerName: name, signature: 'data:image/png;base64,YQ==' }).success, false, name)
  }
  assert.equal(schemas.userSchema(false).safeParse({ ...user, name: 'a'.repeat(20) }).success, true)
})

test('every ordinary saved text field rejects markup and enforces its own length limit', () => {
  const fields = [
    [schemas.leadSchema(), lead, 'salon', 100], [schemas.leadSchema(), lead, 'address', 500],
    [schemas.leadSchema(), lead, 'state', 80], [schemas.userSchema(false), user, 'region', 80],
    [schemas.leadSchema(), lead, 'painPoints', 2000], [schemas.leadSchema(), lead, 'requirements', 2000],
    [schemas.taskSchema, task, 'title', 120], [schemas.meetingSchema, meeting, 'notes', 2000],
    [schemas.meetingSchema, { ...meeting, type: 'OFFLINE_VISIT' }, 'linkOrLocation', 500],
    [schemas.proposalSchema, proposal, 'terms', 5000], [schemas.noteSchema, {}, 'text', 5000],
    [schemas.activitySchema, { type: 'call' }, 'text', 2000], [schemas.masterSchema(false), { sortOrder: '' }, 'label', 100],
  ]
  for (const [schema, values, field, maximum] of fields) {
    assert.equal(schema.safeParse({ ...values, [field]: 'a'.repeat(maximum) }).success, true, field)
    for (const invalid of ['a'.repeat(maximum + 1), '<img src=x onerror=alert(1)>', '<script>alert(1)</script>', 'javascript:alert(1)', 'data:text/html,test', '\u0000']) {
      assert.equal(schema.safeParse({ ...values, [field]: invalid }).success, false, `${field}: ${invalid.slice(0, 30)}`)
    }
  }
  assert.equal(schemas.noteSchema.safeParse({ text: 'Customer’s request:\nKeep payment terms & follow-up notes.' }).success, true)
})

test('email, mobile, role, and ID rules reject malformed values including saved bad phones', () => {
  for (const email of ['a@b', 'a@@b.com', 'a b@example.com', '<script>@example.com', 'a'.repeat(255) + '@example.com']) {
    assert.equal(schemas.forgotPasswordSchema.safeParse({ email }).success, false, email)
    assert.equal(schemas.userSchema(false).safeParse({ ...user, email }).success, false, email)
  }
  for (const mobile of ['123', '12345678901', '12345abcde', '<script>', 'old-number']) {
    assert.equal(schemas.userSchema(false).safeParse({ ...user, mobile }).success, false, mobile)
  }
  for (const mobile of ['123', '12345abcde', '<script>', 'old-number']) {
    assert.equal(schemas.userSchema(true, mobile).safeParse({ ...user, mobile }).success, false, mobile)
  }
  assert.equal(schemas.userSchema(false).safeParse({ ...user, role: 'INVENTED_ROLE' }).success, false)
  assert.equal(schemas.taskSchema.safeParse({ ...task, leadId: '<script>' }).success, false)
  assert.equal(schemas.taskSchema.safeParse({ ...task, assigneeId: 'x'.repeat(129) }).success, false)
})

test('searches, links, dates, amounts, reports, and CSVs reject invalid boundaries', () => {
  for (const value of ['<script>', 'javascript:alert(1)', 'a'.repeat(101)]) assert.equal(schemas.searchSchema.safeParse(value).success, false)
  assert.equal(schemas.searchSchema.parse('  salon  '), 'salon')
  assert.equal(schemas.meetingSchema.safeParse({ ...meeting, linkOrLocation: 'https://meet.google.com/abc-defg-hij' }).success, true)
  for (const linkOrLocation of ['not a link', 'javascript:alert(1)', 'ftp://example.com']) assert.equal(schemas.meetingSchema.safeParse({ ...meeting, linkOrLocation }).success, false)
  assert.equal(schemas.leadSchema().safeParse({ ...lead, nextFollowup: '2026-11-13T10:30' }).success, true)
  assert.equal(schemas.leadSchema().safeParse({ ...lead, nextFollowup: '2026-02-30T10:30' }).success, false)
  for (const amount of ['1e3', '0x10', '1000000000', '1.001']) assert.equal(schemas.proposalSchema.safeParse({ ...proposal, amount }).success, false)
  assert.equal(schemas.reportEmailSchema.safeParse({ recipients: Array(21).fill('a@example.com').join(',') }).success, false)
  assert.equal(schemas.reportOptionsSchema.safeParse({ type: 'weekly', format: 'pdf', range: '7d' }).success, true)
  assert.equal(schemas.reportOptionsSchema.safeParse({ type: '<script>', format: 'pdf', range: '7d' }).success, false)
  for (const file of [{ name: 'leads.txt', size: 1 }, { name: 'leads.csv', size: 0 }, { name: 'leads.csv', size: 5 * 1024 * 1024 + 1 }]) assert.equal(schemas.csvFileSchema.safeParse(file).success, false)
  assert.equal(schemas.csvTextSchema.safeParse('salon,owner,mobile\n"<script>",Yash,9876543210').success, false)
})

for (const [name, schema, good, invalid] of [
  ['login', schemas.loginSchema, { email: 'user@example.com', password: 'x' }, [{ email: '' }, { email: 'bad' }, { email: '<script>@example.com' }, { password: '' }]],
  ['lead', schemas.leadSchema(), lead, [{ salon: '  ' }, { owner: '' }, { mobile: '' }, { mobile: '123456789' }, { email: 'bad' }, { expectedRevenue: '-1' }, { expectedRevenue: 'Infinity' }, { expectedRevenue: '1.001' }, { nextFollowup: 'bad' }]],
  ['create user', schemas.userSchema(false), user, [{ name: ' ' }, { email: 'bad' }, { mobile: '123' }, { role: '' }, { password: '' }, { password: '1234567' }]],
  ['edit user', schemas.userSchema(true), { ...user, password: '' }, [{ password: 'short' }, { mobile: '123' }]],
  ['profile', schemas.profileSchema(), { name: 'User', email: 'user@example.com', mobile: '' }, [{ name: '' }, { email: 'bad' }, { mobile: '+919876543210' }]],
  ['task', schemas.taskSchema, task, [{ title: ' ' }, { dueDate: '2026-02-30' }, { dueDate: 'bad' }]],
  ['meeting', schemas.meetingSchema, meeting, [{ leadId: '' }, { date: '' }, { date: '2026-02-30' }, { time: '' }, { time: '24:00' }]],
  ['proposal', schemas.proposalSchema, proposal, [{ leadId: '' }, { amount: '' }, { amount: '0' }, { amount: 'bad' }, { amount: '10.001' }, { discount: '-1' }, { discount: '11' }, { discount: '0.001' }, { validTill: 'bad' }]],
  ['create master', schemas.masterSchema(false), { label: ' City ', sortOrder: '' }, [{ label: ' ' }, { sortOrder: '-1' }, { sortOrder: '1.5' }, { sortOrder: 'bad' }]],
  ['edit master', schemas.masterSchema(true), { label: 'City', sortOrder: '0' }, [{ sortOrder: '' }]],
  ['note', schemas.noteSchema, { text: ' Note ' }, [{ text: ' ' }, { text: 'x'.repeat(5001) }]],
  ['activity', schemas.activitySchema, { type: 'call', text: ' Called owner ' }, [{ text: '' }, { text: '  ' }]],
  ['lost reason', schemas.lostReasonSchema, { reasonId: 'reason' }, [{ reasonId: '' }]],
  ['report recipients', schemas.reportEmailSchema, { recipients: ' one@example.com, two@example.com ' }, [{ recipients: '' }, { recipients: 'bad' }, { recipients: 'one@example.com,' }]],
]) {
  test(`${name}: accepts valid values and rejects invalid fields`, () => {
    assert.equal(schema.safeParse(good).success, true)
    for (const change of invalid) {
      const result = schema.safeParse({ ...good, ...change })
      assert.equal(result.success, false, JSON.stringify(change))
      assert.ok(result.error.issues[0].message)
    }
  })
}

test('checked output trims text, converts money and preserves optional blanks', () => {
  const checked = schemas.leadSchema().parse(lead)
  assert.equal(checked.salon, 'Salon')
  assert.equal(checked.expectedRevenue, 0)
  assert.equal(checked.email, '')
  assert.equal(schemas.masterSchema(false).parse({ label: ' City ', sortOrder: '' }).sortOrder, undefined)
  assert.equal(schemas.masterSchema(true).parse({ label: 'City', sortOrder: '2' }).sortOrder, 2)
  assert.deepEqual(schemas.reportEmailSchema.parse({ recipients: ' a@example.com, b@example.com ' }).recipients, ['a@example.com', 'b@example.com'])
  assert.equal(schemas.proposalSchema.parse({ ...proposal, discount: '10.25' }).discount, 10.25)
  assert.equal(schemas.proposalSchema.parse({ ...proposal, discount: '' }).discount, 0)
})

test('only unchanged saved mobile numbers bypass the ten-digit rule', () => {
  const old = '+919876543210'
  assert.equal(schemas.leadSchema(old).safeParse({ ...lead, mobile: old }).success, true)
  assert.equal(schemas.leadSchema(old).safeParse({ ...lead, mobile: '+919876543211' }).success, false)
  assert.equal(schemas.leadSchema().safeParse({ ...lead, mobile: old }).success, false)
  assert.equal(schemas.userSchema(true, old).safeParse({ ...user, password: '', mobile: old }).success, true)
  assert.equal(schemas.profileSchema(old).safeParse({ name: 'User', email: 'user@example.com', mobile: old }).success, true)
})

test('passwords keep spaces and normal punctuation while rejecting markup and excess length', () => {
  const checked = schemas.userSchema(false).parse({ ...user, password: ' abcdef ' })
  assert.equal(checked.password, ' abcdef ')
  assert.equal(schemas.loginSchema.parse({ email: 'user@example.com', password: ' ' }).password, ' ')
  assert.equal(schemas.userSchema(false).parse({ ...user, password: ' P@ss!#&123 ' }).password, ' P@ss!#&123 ')
  for (const password of ['<script>alert(1)</script>', 'javascript:alert(1)', 'x'.repeat(129)]) {
    assert.equal(schemas.userSchema(false).safeParse({ ...user, password }).success, false)
    assert.equal(schemas.loginSchema.safeParse({ email: user.email, password }).success, false)
  }
})

test('signature rules enforce PNG, strict size boundary and safe malformed-base64 handling', () => {
  assert.equal(schemas.signatureFileSchema.safeParse({ type: 'image/png', size: 2 * 1024 * 1024 - 1 }).success, true)
  for (const file of [{ type: 'image/jpeg', size: 1 }, { type: 'image/png', size: 2 * 1024 * 1024 }]) {
    assert.equal(schemas.signatureFileSchema.safeParse(file).success, false)
  }
  const schema = schemas.signProposalSchema
  assert.equal(schema.safeParse({ signerName: 'User', signature: 'data:image/png;base64,YQ==' }).success, true)
  for (const signature of ['', 'data:image/jpeg;base64,YQ==', 'data:image/png;base64,%%%']) {
    assert.equal(schema.safeParse({ signerName: 'User', signature }).success, false)
  }
  assert.equal(schema.safeParse({ signerName: ' ', signature: 'data:image/png;base64,YQ==' }).success, false)
  assert.equal(schema.safeParse({ signerName: 'User', signature: `data:image/png;base64,${Buffer.alloc(2 * 1024 * 1024).toString('base64')}` }).success, false)
})

// Exercise the actual form handlers, including their API boundaries.
function submitHandler(file, component, name, state) {
  const source = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8')
  const ast = parse(source, { sourceType: 'module', plugins: ['jsx'] })
  const parent = ast.program.body.find((node) => node.id?.name === component)
  const handler = parent.body.body.find((node) => node.id?.name === name)
  state.toast = { error: (message) => { state.error = message }, success() {} }
  state.console = { log() {} }
  state.currentUser = { id: 'manager', role: 'FOUNDER' }
  state.readOnly ??= false
  return vm.runInContext(`(${source.slice(handler.start, handler.end)})`, vm.createContext(Object.assign(state, schemas, hierarchy, apiErrors)))
}

test('login blocks invalid data then sends checked values', async () => {
  let sent
  const state = { email: 'bad', password: 'x', setIsSubmitting() {}, login: async (values) => { sent = values }, navigate() {} }
  const submit = submitHandler('pages/auth/Login.jsx', 'Login', 'handleSubmit', state)
  await submit({ preventDefault() {} })
  assert.equal(sent, undefined)
  assert.ok(state.error)
  state.email = ' user@example.com '
  await submit({ preventDefault() {} })
  assert.equal(sent.email, 'user@example.com')
})

test('user submit rejects the reported name before calling save', async () => {
  let calls = 0
  const state = { isSaving: false, pending: false, isEditing: false, user: null,
    form: { ...user, name: 'yash <abxhavshcvashjcba>sacbasdgvcyugsdyuhcba<' },
    setIsSaving() {}, formRef: { current: null }, onSave: async () => calls++ }
  await submitHandler('pages/users/UserFormModal.jsx', 'UserFormModal', 'handleSubmit', state)({ preventDefault() {} })
  assert.equal(calls, 0)
  assert.ok(state.error)
})

test('user edits preserve password omission and validate mobile without HTML rules', async () => {
  let sent
  const state = { isSaving: false, pending: false, isEditing: true, user: { mobile: '+919876543210' }, form: { ...user, mobile: '123', password: '' },
    setIsSaving() {}, formRef: { current: null }, onSave: async (values) => { sent = values } }
  const submit = submitHandler('pages/users/UserFormModal.jsx', 'UserFormModal', 'handleSubmit', state)
  await submit({ preventDefault() {} })
  assert.equal(sent, undefined)
  state.form.mobile = '+919876543210'
  await submit({ preventDefault() {} })
  assert.equal(sent.name, 'User')
  assert.equal(Object.hasOwn(sent, 'password'), false)
  assert.equal(sent.mobile, '+919876543210')
})

test('meeting and task handlers stop invalid dates before saving', async () => {
  for (const [file, component, name, form] of [
    ['pages/meetings/MeetingFormModal.jsx', 'MeetingFormModal', 'saveMeeting', { ...meeting, date: '' }],
    ['pages/tasks/TaskFormModal.jsx', 'TaskFormModal', 'handleSubmit', { ...task, dueDate: 'bad' }],
  ]) {
    let calls = 0
    const state = { form, saving: false, pending: false, canSave: true, ready: true, loadingOptions: false, optionsError: '', onSave: async () => calls++ }
    await submitHandler(file, component, name, state)({ preventDefault() {} })
    assert.equal(calls, 0)
    assert.ok(state.error)
  }
})

test('note and activity handlers reject whitespace then submit trimmed text', async () => {
  for (const activity of [false, true]) {
    let sent
    const state = { text: ' ', type: 'call', isLoading: false, isSaving: false, leadId: 'lead', editingId: null, savingIds: [],
      setSavingIds() {}, setIsSaving() {}, setText() {}, setEditingId() {}, setNotes() {}, setActivities() {}, onActivitySaved() {},
      addLeadNote: async (id, text) => { sent = text; return { id: 'saved' } },
      addLeadActivity: async (id, values) => { sent = values.text; return { id: 'saved' } } }
    const submit = submitHandler(`pages/Leads/${activity ? 'LeadTimeline' : 'LeadNotes'}.jsx`, activity ? 'LeadTimeline' : 'LeadNotes', activity ? 'saveActivity' : 'saveNote', state)
    await submit({ preventDefault() {} })
    assert.equal(sent, undefined)
    assert.ok(state.error)
    state.text = ' Valid text '
    await submit({ preventDefault() {} })
    assert.equal(sent, 'Valid text')
  }
})

test('valid meeting and task payloads preserve optional relation handling', async () => {
  for (const isMeeting of [false, true]) {
    let sent
    const state = {
      form: isMeeting ? { ...meeting } : { ...task }, saving: false, pending: false, canSave: true, ready: true,
      loadingOptions: false, optionsError: '', editing: false, canReadUsers: false, canReadLeads: false,
      setSaving() {}, setError() {}, leads: [], users: [], meeting: null, task: null,
      dialogRef: { current: null }, onSave: async (values) => { sent = values },
    }
    const submit = submitHandler(isMeeting ? 'pages/meetings/MeetingFormModal.jsx' : 'pages/tasks/TaskFormModal.jsx',
      isMeeting ? 'MeetingFormModal' : 'TaskFormModal', isMeeting ? 'saveMeeting' : 'handleSubmit', state)
    await submit({ preventDefault() {} })
    assert.ok(sent)
    assert.equal(Object.hasOwn(sent, isMeeting ? 'execId' : 'assigneeId'), false)
    if (isMeeting) assert.equal(sent.leadId, 'lead')
    else { assert.equal(sent.title, 'Task'); assert.equal(sent.dueDate, null) }
  }
})

test('master handler validates order and leaves automatic ordering to the API', async () => {
  let sent
  const state = {
    canManage: true, isSaving: false, label: ' City ', sortOrder: '-1', editingId: null,
    selectedType: 'cities', formVersion: { current: 0 }, savingIds: [], setSavingIds() {}, currentType: { current: 'other' },
    api: { post: async (path, values) => { sent = values; return { data: { data: { id: 'city', ...values } } } } },
  }
  const submit = submitHandler('pages/master/Master.jsx', 'Masters', 'saveMaster', state)
  await submit({ preventDefault() {} })
  assert.equal(sent, undefined)
  state.sortOrder = ''
  await submit({ preventDefault() {} })
  assert.equal(sent.label, 'City')
  assert.equal(Object.hasOwn(sent, 'sortOrder'), false)
})

test('profile handler checks changed mobile before sending trimmed values', async () => {
  let sent
  const state = { canEdit: true, isEditing: true, isSaving: false, isLoggingOut: false, profile: { mobile: '9876543210' },
    form: { name: ' User ', email: ' user@example.com ', mobile: '123' }, setIsSaving() {}, setProfile() {}, setForm() {}, setIsEditing() {},
    updateMyProfile: async (values) => { sent = values; return values } }
  const submit = submitHandler('pages/profile/MyProfile.jsx', 'MyProfile', 'saveProfile', state)
  await submit({ preventDefault() {} })
  assert.equal(sent, undefined)
  state.form.mobile = ''
  await submit({ preventDefault() {} })
  assert.equal(sent.name, 'User')
  assert.equal(sent.email, 'user@example.com')
  assert.equal(sent.mobile, '')
})

test('lost reason handler stops empty selections and saves selected reasons', async () => {
  let sent
  const state = { isSaving: false, reasonId: '', dialogRef: { current: null }, onSave: async (value) => { sent = value } }
  const submit = submitHandler('pages/Leads/LeadLostReasonModal.jsx', 'LeadLostReasonModal', 'handleSubmit', state)
  await submit({ preventDefault() {} })
  assert.equal(sent, undefined)
  state.reasonId = 'reason'
  await submit({ preventDefault() {} })
  assert.equal(sent, 'reason')
})

test('report email rejects empty recipients before requesting the API', async () => {
  let sent
  const state = { sending: false, canEmail: true, recipients: '', type: 'weekly', range: '7d', format: 'pdf', setSending() {},
    emailReport: async (values) => { sent = values } }
  const submit = submitHandler('pages/reports/ReportActions.jsx', 'ReportActions', 'handleEmail', state)
  await submit({ preventDefault() {} })
  assert.equal(sent, undefined)
  state.recipients = 'one@example.com, two@example.com'
  await submit({ preventDefault() {} })
  assert.deepEqual(Array.from(sent.recipients), ['one@example.com', 'two@example.com'])
})

test('signing rejects malformed signature data without throwing or sending', async () => {
  let calls = 0, invalid = false
  const state = { signerName: 'User', signature: 'data:image/png;base64,%%%', setSignatureInvalid: (value) => { invalid = value }, runAction: async () => calls++ }
  await submitHandler('pages/proposals/ProposalDetails.jsx', 'ProposalDetails', 'handleSign', state)({ preventDefault() {} })
  assert.equal(calls, 0)
  assert.equal(invalid, true)
  assert.ok(state.error)
})

test('migrated form fields define no HTML validation attributes', () => {
  const files = ['auth/Login', 'Leads/LeadFormModal', 'users/UserFormModal', 'profile/MyProfile', 'tasks/TaskFormModal', 'meetings/MeetingFormModal',
    'proposals/ProposalFormModal', 'master/Master', 'Leads/LeadNotes', 'Leads/LeadTimeline', 'Leads/LeadLostReasonModal', 'reports/ReportActions', 'proposals/ProposalDetails']
  for (const file of files) {
    const source = readFileSync(new URL(`../src/pages/${file}.jsx`, import.meta.url), 'utf8')
    const ast = parse(source, { sourceType: 'module', plugins: ['jsx'] })
    function visit(node) {
      if (!node || typeof node !== 'object') return
      if (node.type === 'JSXOpeningElement' && ['input', 'textarea', 'SearchableSelect'].includes(node.name.name)) {
        for (const attribute of node.attributes) {
          assert.equal(['required', 'pattern', 'minLength', 'maxLength', 'min', 'max', 'step'].includes(attribute.name?.name), false, `${file}: ${attribute.name?.name}`)
        }
      }
      for (const value of Object.values(node)) {
        if (Array.isArray(value)) value.forEach(visit)
        else if (value && typeof value === 'object') visit(value)
      }
    }
    visit(ast.program)
  }
})
