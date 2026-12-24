import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { parse } from '@babel/parser'

// Exercise the real context functions with mocked requests, without importing React.
function csvContext(api, options = {}) {
  const source = readFileSync(new URL('../src/context API/LeadContext.jsx', import.meta.url), 'utf8')
  const ast = parse(source, { sourceType: 'module', plugins: ['jsx'] })
  const provider = ast.program.body.find((node) => node.declaration?.id?.name === 'LeadProvider').declaration
  const state = vm.createContext({
    api, FormData, Blob, hasPermission: () => true,
    view: 'list', searchQuery: 'salon', stageFilter: 'stage-1', priorityFilter: 'HIGH',
    refreshCount: 0, ...options,
  })
  state.setRefreshCount = (update) => { state.refreshCount = update(state.refreshCount) }
  for (const node of provider.body.body) {
    if (node.type === 'FunctionDeclaration' && ['uploadLeadsCsv', 'downloadLeadsCsv'].includes(node.id.name)) {
      state[node.id.name] = vm.runInContext(`(${source.slice(node.start, node.end)})`, state)
    }
  }
  return state
}

test('CSV import sends a file with no JSON header and refreshes after partial success', async () => {
  const result = { imported: 2, skipped: 1, errors: [{ row: 3, message: 'Invalid mobile' }] }
  const state = csvContext({ post: async (path, body, config) => {
    assert.equal(path, '/api/leads/import')
    assert.ok(body instanceof FormData)
    assert.equal(await body.get('file').text(), 'salon,owner,mobile')
    assert.equal(config.headers['Content-Type'], undefined)
    return { data: { data: result } }
  } })
  assert.equal(await state.uploadLeadsCsv(new Blob(['salon,owner,mobile'])), result)
  assert.equal(state.refreshCount, 1)
})

test('failed CSV import leaves the current data refresh count unchanged', async () => {
  const state = csvContext({ post: async () => { throw new Error('Missing columns') } })
  await assert.rejects(state.uploadLeadsCsv(new Blob(['bad'])), /Missing columns/)
  assert.equal(state.refreshCount, 0)
})

test('CSV export uses current filters, omits pagination, and returns the blob', async () => {
  const file = new Blob(['salon,owner,mobile'])
  const state = csvContext({ get: async (path, config) => {
    assert.equal(path, '/api/leads/export')
    assert.equal(config.responseType, 'blob')
    assert.deepEqual({ ...config.params }, { format: 'csv', q: 'salon', stage: 'stage-1', priority: 'HIGH' })
    assert.equal(config.params.page, undefined)
    return { data: file }
  } })
  assert.equal(await state.downloadLeadsCsv(), file)
})

test('Kanban CSV export excludes hidden list filters', async () => {
  const state = csvContext({ get: async (path, config) => {
    assert.equal(config.params.q, 'salon')
    assert.equal(config.params.stage, undefined)
    assert.equal(config.params.priority, undefined)
    return { data: new Blob() }
  } }, { view: 'kanban' })
  await state.downloadLeadsCsv()
})

test('CSV export displays the backend error from a blob response', async () => {
  const state = csvContext({ get: async () => {
    throw { response: { data: new Blob([JSON.stringify({ message: 'Export denied' })]) } }
  } })
  await assert.rejects(state.downloadLeadsCsv(), /Export denied/)
})

test('CSV operations enforce their permissions before sending requests', async () => {
  const state = csvContext({}, { hasPermission: () => false })
  await assert.rejects(state.uploadLeadsCsv(new Blob()), /permission/)
  await assert.rejects(state.downloadLeadsCsv(), /permission/)
})
