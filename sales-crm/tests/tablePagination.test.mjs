import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { parse } from '@babel/parser'
import * as schemas from '../src/validation/formSchemas.js'

function readSource(path) {
  const source = readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8')
  const ast = parse(source, { sourceType: 'module', plugins: ['jsx'] })
  return { source, nodes: ast.program.body.map((node) => node.declaration || node) }
}

for (const [name, folder] of [['Meeting', 'meetings'], ['Task', 'tasks'], ['Proposal', 'proposals']]) {
  test(`${name}: context sends search, filters and pagination to the list endpoint`, async () => {
    const { source, nodes } = readSource(`context API/${name}Context.jsx`)
    const fn = nodes.find((node) => node.id?.name === `get${name}s`)
    let request
    let body = { data: [{ id: 'match' }], meta: { total: 21, totalPages: 3 } }
    const context = vm.createContext({ api: { get: async (path, options) => {
      request = { path, ...options }
      return { data: body }
    } } })
    const getList = vm.runInContext(`(${source.slice(fn.start, fn.end)})`, context)
    const filters = { page: 2, limit: 10, q: 'salon', status: 'DONE' }
    const signal = new AbortController().signal
    const result = await getList(filters, signal)
    assert.equal(request.path, `/api/${folder}`)
    assert.equal(request.params, filters)
    assert.equal(request.signal, signal)
    assert.equal(result.records, body.data)
    assert.equal(result.total, 21)
    assert.equal(result.pages, 3)
    body = { data: [], total: 0, pages: 0 }
    assert.equal((await getList(filters, signal)).pages, 1)
    body = { data: { TODO: [] } }
    await assert.rejects(getList(filters, signal), /does not contain a list/)
  })

  test(`${name}: page retains submitted search and ignores an aborted response`, async () => {
    const { source, nodes } = readSource(`pages/${folder}/${name}s.jsx`)
    const component = nodes.find((node) => node.id?.name === `${name}s`)
    const statements = component.body.body
    const effect = statements.find((node) => node.type === 'ExpressionStatement' &&
      node.expression.callee?.name === 'useEffect' &&
      source.slice(node.start, node.end).includes(`await get${name}s(`)).expression.arguments[0]
    let resolve, request
    const state = {
      canRead: true, page: 2, search: '  next salon  ', searchQuery: 'submitted salon',
      statusFilter: 'DONE', status: 'DRAFT', leadId: 'lead',
      listRequest: { current: null }, AbortController, console,
      records: [{ id: 'existing' }], refreshCount: 0,
      [`get${name}s`]: (filters) => {
        request = filters
        return new Promise((done) => { resolve = done })
      },
    }
    for (const field of ['page', 'searchQuery', 'paging', 'records', 'meetings', 'tasks', 'hasLoaded', 'loading', 'error', 'refreshCount']) {
      state[`set${field[0].toUpperCase()}${field.slice(1)}`] = (value) => {
        state[field] = typeof value === 'function' ? value(state[field]) : value
      }
    }
    const context = vm.createContext(Object.assign(state, schemas))
    const runEffect = vm.runInContext(`(${source.slice(effect.start, effect.end)})`, context)
    const cleanup = runEffect()
    assert.equal(request.page, 2)
    assert.equal(request.limit, 10)
    assert.equal(request.q, 'submitted salon')
    assert.equal(request.status, name === 'Proposal' ? 'DRAFT' : 'DONE')
    cleanup()
    resolve({ records: [{ id: 'stale' }], total: 1, pages: 1 })
    await new Promise(setImmediate)
    assert.equal(state.records[0].id, 'existing')
    assert.equal(state.hasLoaded, undefined)

    // A reduced total after deletion returns the user to the last valid page.
    runEffect()
    resolve({ records: [], total: 10, pages: 1 })
    await new Promise(setImmediate)
    assert.equal(state.page, 1)

    const search = statements.find((node) => node.id?.name === 'handleSearch')
    const submit = vm.runInContext(`(${source.slice(search.start, search.end)})`, context)
    state.refreshList = () => { state.refreshCount += 1 }
    state.page = 3
    submit({ preventDefault() {} })
    assert.equal(state.page, 1)
    assert.equal(state.searchQuery, 'next salon')
    assert.equal(state.refreshCount, 1)
    let error
    state.toast = { error: (message) => { error = message } }
    for (const invalid of ['<script>alert(1)</script>', 'x'.repeat(101)]) {
      state.search = invalid
      submit({ preventDefault() {} })
      assert.ok(error)
      assert.equal(state.searchQuery, 'next salon')
      assert.equal(state.refreshCount, 1)
    }
  })
}
