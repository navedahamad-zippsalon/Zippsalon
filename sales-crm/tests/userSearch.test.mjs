import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { parse } from '@babel/parser'

const source = readFileSync(new URL('../src/context API/UserContext.jsx', import.meta.url), 'utf8')
const ast = parse(source, { sourceType: 'module', plugins: ['jsx'] })
const nodes = ast.program.body.map((node) => node.declaration || node)
const searchFunction = nodes.find((node) => node.id?.name === 'searchUsersAcrossPages')
const provider = nodes.find((node) => node.id?.name === 'UserProvider')
const listEffect = provider.body.body.find((node) => node.type === 'ExpressionStatement' &&
  node.expression.callee?.name === 'useEffect' && source.slice(node.start, node.end).includes('async function getUsers'))
  .expression.arguments[0]

function setup(get) {
  const state = {
    api: { get }, visibleTab: 'users', canReadUsers: true, page: 1,
    searchQuery: 'ranch', refreshCount: 0, searchResults: { current: null },
    listRequest: { current: null }, AbortController, users: [{ id: 'previous' }],
    console: { log() {} }, toast: { error() {} },
  }
  for (const field of ['users', 'meta', 'page', 'isLoading', 'hasLoaded', 'usersError']) {
    state[`set${field[0].toUpperCase()}${field.slice(1)}`] = (value) => { state[field] = value }
  }
  const context = vm.createContext(state)
  context.searchUsersAcrossPages = vm.runInContext(`(${source.slice(searchFunction.start, searchFunction.end)})`, context)
  return { state, search: context.searchUsersAcrossPages,
    run: vm.runInContext(`(${source.slice(listEffect.start, listEffect.end)})`, context) }
}

test('one user search matches partial regions, names, emails, and mobile across API pages', async () => {
  const requests = []
  const rows = [
    { id: 'one', name: 'Priya', email: 'priya@example.com', mobile: '9876543210', region: 'Mumbai' },
    { id: 'two', name: 'Amit', email: 'amit@example.com', mobile: '9123456780', region: 'Ranchi' },
  ]
  const app = setup(async (path, options) => {
    requests.push({ path, ...options.params })
    return { data: { data: [rows[options.params.page - 1]], meta: { totalPages: 2 } } }
  })
  for (const [query, expected] of [['rAnCh', 'two'], ['PRI', 'one'], ['amit@', 'two'], ['9876', 'one']]) {
    const results = await app.search(query, new AbortController().signal)
    assert.deepEqual(Array.from(results, (row) => row.id), [expected])
  }
  assert.ok(requests.every((request) => request.path === '/api/user' && request.limit === 100))
  // q and region together would incorrectly require both conditions to match.
  assert.ok(requests.every((request) => !('q' in request) && !('region' in request)))
})

test('search results keep accurate 10-row pagination without reloading every result page; Clear restores normal paging', async () => {
  const rows = Array.from({ length: 23 }, (_, index) => ({ id: String(index), name: 'User', region: 'Ranchi' }))
  const requests = []
  const app = setup(async (path, options) => {
    requests.push(options.params)
    if (options.params.limit === 10) return { data: { data: [{ id: 'normal' }], meta: { page: 1, total: 50, totalPages: 5 } } }
    return { data: { data: options.params.page === 1 ? rows.slice(0, 12) : rows.slice(12), meta: { totalPages: 2 } } }
  })
  app.run()
  await new Promise(setImmediate)
  assert.equal(app.state.users.length, 10)
  assert.equal(app.state.meta.total, 23)
  assert.equal(app.state.meta.totalPages, 3)
  app.state.page = 3
  app.run()
  await new Promise(setImmediate)
  assert.equal(app.state.users.length, 3)
  assert.equal(app.state.users[0].id, '20')
  assert.equal(requests.length, 2)
  app.state.searchQuery = ''
  app.state.page = 1
  app.run()
  await new Promise(setImmediate)
  assert.equal(app.state.users[0].id, 'normal')
  assert.equal(app.state.meta.total, 50)
  assert.equal(requests.at(-1).limit, 10)
  assert.equal(app.state.searchResults.current, null)
})

test('repeating a search after a save reloads matches and corrects an out-of-range result page', async () => {
  let rows = [{ id: 'match', region: 'Ranchi' }]
  let calls = 0
  const app = setup(async () => { calls += 1; return { data: { data: rows, meta: { totalPages: 1 } } } })
  app.run()
  await new Promise(setImmediate)
  assert.equal(app.state.meta.total, 1)
  rows = [{ id: 'match', region: 'Mumbai' }]
  app.state.refreshCount += 1
  app.state.page = 2
  app.run()
  await new Promise(setImmediate)
  assert.equal(calls, 2)
  assert.equal(app.state.meta.total, 0)
  assert.equal(app.state.page, 1)
  assert.equal(app.state.users.length, 0)
})

test('an aborted user search does not load the next page or replace visible rows', async () => {
  let resolve, calls = 0
  const app = setup(() => { calls += 1; return new Promise((done) => { resolve = done }) })
  const cleanup = app.run()
  cleanup()
  resolve({ data: { data: [{ id: 'old', region: 'Ranchi' }], meta: { totalPages: 5 } } })
  await new Promise(setImmediate)
  assert.equal(calls, 1)
  assert.equal(app.state.users[0].id, 'previous')
  assert.equal(app.state.searchResults.current, null)
})

test('failed later pages show an error instead of presenting incomplete search results', async () => {
  const app = setup(async (path, options) => {
    if (options.params.page === 2) throw new Error('Connection failed')
    return { data: { data: [{ id: 'partial', region: 'Ranchi' }], meta: { totalPages: 2 } } }
  })
  app.run()
  await new Promise(setImmediate)
  assert.equal(app.state.usersError, 'Unable to load users.')
  assert.equal(app.state.users[0].id, 'previous')
  assert.equal(app.state.searchResults.current, null)
})
