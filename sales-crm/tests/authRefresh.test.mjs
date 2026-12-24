import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import axios from 'axios'
import { setImmediate } from 'node:timers/promises'

const savedSession = {
  user: { id: 'user-a', role: 'SALES_EXECUTIVE' }, token: 'old-access',
  refreshToken: 'old-refresh', permissions: ['leads.read'],
}
const newTokens = { accessToken: 'new-access', refreshToken: 'new-refresh' }

function deferred() {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

function response(config, status = 200) {
  const result = { config, status, statusText: '', headers: {}, data: { success: status === 200 } }
  if (status >= 400) throw new axios.AxiosError('Request rejected', 'ERR_BAD_REQUEST', config, null, result)
  return result
}

// Use real Axios interceptors with a fake backend; no real tokens or network calls.
function setup({ session = savedSession, handleRequest, handleRefresh } = {}) {
  const storage = new Map([['auth', JSON.stringify(session)]])
  const requests = [], refreshes = [], events = []
  const window = new EventTarget()
  window.addEventListener('auth-session-changed', () => events.push('changed'))
  const source = readFileSync(new URL('../src/Api/api.js', import.meta.url), 'utf8')
    .replace(/^import .*$/gm, '')
    .replace('import.meta.env.VITE_API_URL', "'https://example.test'")
    .replaceAll('export const ', 'const ')
    .replace('export default api', '')
  const context = vm.createContext({
    window, Event, console: { log() {} }, toast: { error() {} },
    localStorage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => storage.delete(key),
    },
    axios: {
      create: (options) => axios.create({ ...options, adapter: async (config) => {
        requests.push(config)
        return handleRequest ? handleRequest(config) : response(config, config.headers.Authorization === 'Bearer new-access' ? 200 : 401)
      } }),
      post: async (path, body, options) => {
        refreshes.push({ path, body, options })
        return handleRefresh ? handleRefresh() : { data: { data: newTokens } }
      },
    },
  })
  vm.runInContext(source, context)
  return {
    api: vm.runInContext('api', context), requests, refreshes, events,
    session: () => JSON.parse(storage.get('auth') || 'null'),
    setSession: (value) => value ? storage.set('auth', JSON.stringify(value)) : storage.delete('auth'),
  }
}

test('401 renews both tokens and retries the original request with the new access token', async () => {
  const app = setup()
  const result = await app.api.get('/api/tasks')
  assert.equal(result.status, 200)
  assert.equal(app.refreshes.length, 1)
  assert.equal(app.refreshes[0].path, '/api/auth/refresh')
  assert.equal(app.refreshes[0].body.refreshToken, 'old-refresh')
  assert.equal(app.refreshes[0].options.baseURL, 'https://example.test')
  assert.equal(app.session().token, 'new-access')
  assert.equal(app.session().refreshToken, 'new-refresh')
  assert.deepEqual(app.session().user, savedSession.user)
  assert.deepEqual(app.session().permissions, savedSession.permissions)
  assert.equal(app.requests.length, 2)
  assert.equal(app.requests[1].headers.Authorization, 'Bearer new-access')
  assert.equal(app.events.length, 1)
})

test('simultaneous 401 responses share one refresh request', async () => {
  const pending = deferred()
  const app = setup({ handleRefresh: () => pending.promise })
  const first = app.api.get('/api/tasks'), second = app.api.get('/api/meetings')
  await setImmediate()
  assert.equal(app.refreshes.length, 1)
  pending.resolve({ data: { data: newTokens } })
  const results = await Promise.all([first, second])
  assert.equal(results.every((item) => item.status === 200), true)
  assert.equal(app.requests.length, 4)
})

test('a delayed old-token 401 uses the already renewed token without another refresh', async () => {
  const late = deferred()
  const app = setup({ handleRequest: async (config) => {
    if (config.url === '/api/late' && !config._retry) await late.promise
    return response(config, config.headers.Authorization === 'Bearer new-access' ? 200 : 401)
  } })
  const delayed = app.api.get('/api/late')
  await app.api.get('/api/tasks')
  late.resolve()
  assert.equal((await delayed).status, 200)
  assert.equal(app.refreshes.length, 1)
})

test('a rejected refresh token clears the saved session and notifies React', async () => {
  const app = setup({ handleRefresh: () => response({}, 401) })
  await assert.rejects(app.api.get('/api/tasks'))
  assert.equal(app.session(), null)
  assert.equal(app.events.length, 1)
  assert.equal(app.refreshes.length, 1)
})

test('network and server failures preserve the session so renewal can be retried', async () => {
  for (const status of [undefined, 500, 429]) {
    const app = setup({ handleRefresh: () => {
      if (status) return response({}, status)
      throw new Error('Network unavailable')
    } })
    await assert.rejects(app.api.get('/api/tasks'))
    assert.equal(app.session().refreshToken, 'old-refresh')
    assert.equal(app.events.length, 0)
  }
})

test('login, logout, refresh, and an explicit new-login account check do not start renewal', async () => {
  for (const path of ['/api/auth/login', '/api/auth/logout', '/api/auth/refresh', '/api/auth/me']) {
    const app = setup()
    await assert.rejects(app.api.get(path, { skipAuthRefresh: path === '/api/auth/me' }))
    assert.equal(app.refreshes.length, 0)
    assert.equal(app.session().token, 'old-access')
  }
})

test('permission-denied 403 responses do not trigger token refresh', async () => {
  const app = setup({ handleRequest: (config) => response(config, 403) })
  await assert.rejects(app.api.get('/api/tasks'))
  assert.equal(app.refreshes.length, 0)
  assert.equal(app.session().token, 'old-access')
})

test('a repeated 401 stops after one retry and clears the expired session', async () => {
  const app = setup({ handleRequest: (config) => response(config, 401) })
  await assert.rejects(app.api.get('/api/tasks'))
  assert.equal(app.requests.length, 2)
  assert.equal(app.refreshes.length, 1)
  assert.equal(app.session(), null)
})

test('an expired session without a refresh token returns to login', async () => {
  const app = setup({ session: { ...savedSession, refreshToken: null } })
  await assert.rejects(app.api.get('/api/tasks'))
  assert.equal(app.refreshes.length, 0)
  assert.equal(app.session(), null)
})

test('an in-flight refresh cannot restore a logged-out session or overwrite a new login', async () => {
  for (const replacement of [null, { ...savedSession, user: { id: 'user-b' }, token: 'other-access', refreshToken: 'other-refresh' }]) {
    const pending = deferred()
    const app = setup({ handleRefresh: () => pending.promise })
    const request = app.api.get('/api/tasks')
    const rejected = assert.rejects(request)
    await setImmediate()
    app.setSession(replacement)
    pending.resolve({ data: { data: newTokens } })
    await rejected
    assert.deepEqual(app.session(), replacement)
    assert.equal(app.events.length, 0)
  }
})

test('a late rejected refresh does not clear a newer login', async () => {
  const pending = deferred()
  const app = setup({ handleRefresh: () => pending.promise })
  const rejected = assert.rejects(app.api.get('/api/tasks'))
  await setImmediate()
  app.setSession({ ...savedSession, token: 'other-access', refreshToken: 'other-refresh' })
  try { response({}, 401) } catch (error) { pending.reject(error) }
  await rejected
  assert.equal(app.session().token, 'other-access')
  assert.equal(app.events.length, 0)
})

test('cancelled requests do not trigger refresh or retry', async () => {
  const controller = new AbortController()
  const app = setup({ handleRequest: (config) => { controller.abort(); return response(config, 401) } })
  await assert.rejects(app.api.get('/api/tasks', { signal: controller.signal }))
  assert.equal(app.refreshes.length, 0)
})

test('invalid refresh responses never replace saved tokens', async () => {
  for (const data of [{}, { accessToken: {}, refreshToken: 'new' }, { accessToken: 'new', refreshToken: '' }]) {
    const app = setup({ handleRefresh: async () => ({ data: { data } }) })
    await assert.rejects(app.api.get('/api/tasks'), /missing session details/)
    assert.equal(app.session().token, 'old-access')
    assert.equal(app.events.length, 0)
  }
})
