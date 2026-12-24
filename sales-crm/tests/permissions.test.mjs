import * as loadingComponents from './helpers/loadingComponents.mjs'
import * as hierarchy from '../src/utils/hierarchy.js'
import * as apiErrors from '../src/utils/apiErrors.js'
import * as schemas from '../src/validation/formSchemas.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Navigate, Outlet, Route, Routes } from 'react-router'
import { parse } from '@babel/parser'
import { transformSync } from 'rolldown/utils'
import { setImmediate } from 'node:timers/promises'

// Render the real components with controlled account/API data, without a server.
function load(file, name, mocks = {}) {
  const source = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8')
  const ast = parse(source, { sourceType: 'module', plugins: ['jsx'] })
  const code = ast.program.body.map((node) => {
    if (node.type === 'ImportDeclaration') return ''
    if (node.type === 'ExportDefaultDeclaration') return ''
    const declaration = node.declaration || node
    return source.slice(declaration.start, declaration.end)
  }).join('\n')
  const context = vm.createContext({ ...loadingComponents, useAuth: () => ({ user: { id: 'manager', role: 'FOUNDER' } }), ...schemas, ...hierarchy, ...apiErrors, React, ...React, console: { log() {} }, toast: { success() {}, error() {} }, ...mocks })
  vm.runInContext(transformSync(file, code, { jsx: { runtime: 'classic' } }).code, context)
  return vm.runInContext(name, context)
}

const saved = { user: { id: 'test', role: 'SALES_EXECUTIVE' }, token: 'test-token', refreshToken: 'test-refresh', permissions: ['tasks.delete'] }

function account(permissions, failed = false, handleGet = null, handlePut = null) {
  const states = [], effects = [], requests = [], posts = [], puts = []
  const window = new EventTarget()
  let session = { ...saved }
  let index = 0
  const Provider = load('context API/AuthContext.jsx', 'AuthProvider', {
    window, AUTH_CHANGED_EVENT: 'auth-session-changed',
    localStorage: {
      getItem: () => session ? JSON.stringify(session) : null,
      setItem: (key, value) => { session = JSON.parse(value) },
      removeItem: () => { session = null },
    },
    useState(initial) {
      const position = index++
      if (!(position in states)) states[position] = typeof initial === 'function' ? initial() : initial
      return [states[position], (value) => {
        states[position] = typeof value === 'function' ? value(states[position]) : value
      }]
    },
    useEffect: (effect) => effects.push(effect),
    api: { get: async (path) => {
      requests.push(path)
      if (failed) throw new Error('Offline')
      return handleGet ? handleGet() : { data: { data: { user: saved.user, permissions } } }
    }, post: async (path, body) => { posts.push({ path, body }); return { status: 200, data: { success: true } } },
    put: async (path, body) => { puts.push({ path, body }); return handlePut ? handlePut() : { data: { data: body } } } },
  })
  function render() {
    index = 0
    return Provider({ children: null }).props.value
  }
  return { render, requests, effects, posts, puts, window, session: () => session, setSession: (value) => { session = value } }
}

async function readyAccount(permissions) {
  const app = account(permissions)
  app.render()
  app.effects[0]()
  await setImmediate()
  return app.render()
}

test('saved permissions are not trusted; restoring login fetches current permissions', async () => {
  const app = account(['leads.read'])
  const initial = app.render()
  assert.equal(initial.permissionsLoading, true)
  assert.equal(initial.hasPermission('tasks.delete'), false)
  app.effects[0]()
  assert.deepEqual(app.requests, ['/api/auth/me'])
  await setImmediate()
  const current = app.render()
  assert.equal(current.permissionsLoading, false)
  assert.equal(current.hasPermission('leads.read'), true)
  assert.equal(current.hasPermission('tasks.delete'), false)
})

test('failed permission loading denies access and supports retry', async () => {
  const app = account([], true)
  app.render()
  app.effects[0]()
  await setImmediate()
  const current = app.render()
  assert.match(current.permissionsError, /Offline/)
  assert.equal(current.hasPermission('tasks.delete'), false)
  current.reloadPermissions()
  assert.equal(app.render().permissionsLoading, true)
})

test('the central check supports exact, any-of, and wildcard permissions', async () => {
  const auth = await readyAccount(['leads.read', 'permissions.read'])
  assert.equal(auth.hasPermission('leads.read'), true)
  assert.equal(auth.hasPermission('leads.create'), false)
  assert.equal(auth.hasPermission(['users.read', 'permissions.read']), true)
  assert.equal(auth.hasPermission(['tasks.read', 'users.read']), false)
  const founder = await readyAccount(['*'])
  assert.equal(founder.hasPermission('leads.create'), true)
  assert.equal(founder.hasPermission([]), false)
})

test('PermissionGate hides denied children and supports an access-denied fallback', async () => {
  const auth = await readyAccount(['leads.read'])
  const Gate = load('component/PermissionGate.jsx', 'PermissionGate', { useAuth: () => auth })
  assert.equal(Gate({ permission: 'leads.read', children: 'Leads' }), 'Leads')
  assert.equal(Gate({ permission: 'leads.create', children: 'New Lead' }), null)
  assert.equal(Gate({ permission: 'leads.create', children: 'New Lead', fallback: 'Denied' }), 'Denied')
})

test('sidebar hides unauthorized items and all empty group headings', async () => {
  for (const permissions of [[], ['leads.read'], ['notifications.read'], ['permissions.read']]) {
    const auth = await readyAccount(permissions)
    const SidebarButton = load('component/layout/SidebarButton.jsx', 'SidebarButton')
    const Sidebar = load('component/layout/Sidebar.jsx', 'Sidebar', {
      useAuth: () => auth, useLocation: () => ({ pathname: '/dashboard' }), useNavigate: () => () => {}, SidebarButton,
    })
    const html = renderToStaticMarkup(React.createElement(Sidebar))
    assert.equal(html.includes('Overview'), permissions.includes('leads.read'))
    assert.equal(html.includes('Engagement'), permissions.includes('notifications.read'))
    assert.equal(html.includes('Administration'), permissions.includes('permissions.read'))
    assert.equal(html.includes('>Leads</button>'), permissions.includes('leads.read'))
    assert.equal(html.includes('>Dashboard</button>'), false)
    assert.equal(html.includes('>Users &amp; Roles</button>'), permissions.includes('permissions.read'))
  }
})

test('header needs both leads.read and leads.create for New Lead, and notification access for the bell', async () => {
  for (const permissions of [[], ['leads.read'], ['leads.create'], ['leads.read', 'leads.create', 'notifications.read']]) {
    const auth = await readyAccount(permissions)
    const PermissionGate = load('component/PermissionGate.jsx', 'PermissionGate', { useAuth: () => auth })
    const Header = load('component/layout/Header.jsx', 'Header', {
      useAuth: () => auth, PermissionGate, useLocation: () => ({ key: 'test' }), useNavigate: () => () => {},
      useNotifications: () => ({ unreadCount: 0 }), GlobalSearch: () => null,
    })
    const html = renderToStaticMarkup(React.createElement(Header))
    assert.equal(html.includes('New Lead'), permissions.includes('leads.read') && permissions.includes('leads.create'))
    assert.equal(html.includes('crm-header-notifications'), permissions.includes('notifications.read'))
  }
})

test('direct URLs do not mount unauthorized modules or their data providers', async () => {
  for (const path of ['leads', 'quality', 'users', 'masters', 'meetings', 'tasks', 'proposals', 'reports', 'leaderboard', 'notifications', '']) {
    const auth = await readyAccount([])
    let mounted = 0
    const module = () => { mounted++; return null }
    const provider = ({ children }) => { mounted++; return children }
    const PermissionGate = load('component/PermissionGate.jsx', 'PermissionGate', { useAuth: () => auth })
    const App = load('App.jsx', 'App', {
      PermissionGate, Navigate, Route, Routes, lazy: () => module,
      LoadingSkeleton: () => null, ProtectedRoute: Outlet, Dashboard: Outlet,
      QualityProvider: provider, DashboardProvider: provider, LeadProvider: provider, UserProvider: provider, MeetingProvider: provider,
      TaskProvider: provider, ProposalProvider: provider, ReportProvider: provider, LeaderboardProvider: provider,
    })
    const html = renderToStaticMarkup(React.createElement(MemoryRouter, { initialEntries: [`/dashboard/${path}`] }, React.createElement(App)))
    assert.match(html, /You do not have permission/)
    assert.equal(mounted, 0, path)
  }
})

test('an allowed direct URL mounts its module', async () => {
  const auth = await readyAccount(['leads.read'])
  let mounted = 0
  const PermissionGate = load('component/PermissionGate.jsx', 'PermissionGate', { useAuth: () => auth })
  const App = load('App.jsx', 'App', {
    PermissionGate, Navigate, Route, Routes, lazy: () => () => { mounted++; return null },
    LoadingSkeleton: () => null, ProtectedRoute: Outlet, Dashboard: Outlet,
    QualityProvider: ({ children }) => children, LeadProvider: ({ children }) => children,
    DashboardProvider: ({ children }) => children, UserProvider: ({ children }) => children,
    MeetingProvider: ({ children }) => children, TaskProvider: ({ children }) => children,
    ProposalProvider: ({ children }) => children, ReportProvider: ({ children }) => children,
    LeaderboardProvider: ({ children }) => children,
  })
  renderToStaticMarkup(React.createElement(MemoryRouter, { initialEntries: ['/dashboard/leads'] }, React.createElement(App)))
  assert.equal(mounted, 1)
})


test('search hides unauthorized groups even if the response contains their records', async () => {
  for (const permissions of [['search.use', 'leads.read'], ['search.use', 'users.read'], ['search.use']]) {
    const auth = await readyAccount(permissions)
    const states = ['test', {
      leads: [{ id: 'lead', title: 'Lead result', subtitle: 'Salon' }],
      salons: [{ id: 'salon', title: 'Salon result', subtitle: 'Salon' }],
      executives: [{ id: 'exec', title: 'Executive result', subtitle: 'Employee' }],
    }, true, false, '', 0]
    let index = 0
    const Search = load('component/GlobalSearch.jsx', 'GlobalSearch', {
      useAuth: () => auth, useSearch: () => ({}), useNavigate: () => () => {},
      useState: () => [states[index++], () => {}], useEffect() {},
    })
    const html = renderToStaticMarkup(React.createElement(Search))
    assert.equal(html.includes('Lead result'), permissions.includes('leads.read'))
    assert.equal(html.includes('Salon result'), permissions.includes('leads.read'))
    assert.equal(html.includes('Executive result'), permissions.includes('users.read'))
  }
})

test('Lead form only loads master options when permitted', async () => {
  const source = readFileSync(new URL('../src/context API/LeadContext.jsx', import.meta.url), 'utf8')
  const ast = parse(source, { sourceType: 'module', plugins: ['jsx'] })
  const provider = ast.program.body.find((node) => node.declaration?.id?.name === 'LeadProvider').declaration
  const callback = provider.body.body.flatMap((node) => node.declarations || []).find((node) => node.id.name === 'loadLeadForm').init
  for (const canReadMasters of [false, true]) {
    const requests = []
    const context = vm.createContext({ ...loadingComponents, ...schemas, ...hierarchy, ...apiErrors, canReadMasters, useCallback: (fn) => fn,
      api: { get: async (path) => {
        requests.push(path)
        return { data: { data: path.includes('/api/leads/') ? { id: 'lead' } : [] } }
      } },
    })
    const loadForm = vm.runInContext(source.slice(callback.start, callback.end), context)
    const data = await loadForm('lead')
    assert.equal(data.lead.id, 'lead')
    assert.equal(requests.includes('/api/masters/cities'), canReadMasters)
    assert.equal(requests.includes('/api/masters/sources'), canReadMasters)
  }
})

test('saving a lead without master access does not clear its city or source', async () => {
  const source = readFileSync(new URL('../src/pages/Leads/LeadFormModal.jsx', import.meta.url), 'utf8')
  const ast = parse(source, { sourceType: 'module', plugins: ['jsx'] })
  const component = ast.program.body.find((node) => node.id?.name === 'LeadFormModal')
  const handler = component.body.body.find((node) => node.id?.name === 'handleSubmit')
  let submitted, relations
  const context = vm.createContext({ ...loadingComponents, ...schemas, ...hierarchy, ...apiErrors,
    isLoading: false, isSaving: false, pending: false, loadError: '', canReadMasters: false,
    isEditing: true, canAssign: false, originalMobile: '9876543210',
    form: { salon: 'Salon', owner: 'Owner', mobile: '9876543210', email: '', address: '', state: '',
      priority: 'MEDIUM', expectedRevenue: '', nextFollowup: '', painPoints: '', requirements: '', cityId: 'old-city', sourceId: 'old-source' },
    setSaveError() {}, setIsSaving() {}, dialogRef: { current: null },
    onSave: async (values, selected) => { submitted = values; relations = selected },
  })
  const submit = vm.runInContext(`(${source.slice(handler.start, handler.end)})`, context)
  await submit({ preventDefault() {} })
  assert.equal('cityId' in submitted, false)
  assert.equal('cityName' in submitted, false)
  assert.equal('sourceId' in submitted, false)
  assert.equal(Object.keys(relations).length, 0)
})


test('renewal and expiry events synchronize React state and reload permissions', async () => {
  const app = account(['leads.read'])
  app.render()
  const cleanup = app.effects[1]()
  app.effects[0]()
  await setImmediate()
  assert.equal(app.render().hasPermission('leads.read'), true)

  app.setSession({ ...saved, token: 'renewed-access', refreshToken: 'renewed-refresh' })
  app.window.dispatchEvent(new Event('auth-session-changed'))
  const renewing = app.render()
  assert.equal(renewing.token, 'renewed-access')
  assert.equal(renewing.refreshToken, 'renewed-refresh')
  assert.equal(renewing.permissionsLoading, true)
  assert.equal(renewing.hasPermission('leads.read'), false)
  app.effects.at(-2)()
  await setImmediate()
  assert.equal(app.render().hasPermission('leads.read'), true)

  app.setSession(null)
  app.window.dispatchEvent(new Event('auth-session-changed'))
  const expired = app.render()
  assert.equal(expired.isAuthenticated, false)
  assert.equal(expired.hasPermission('leads.read'), false)
  cleanup()
})

test('an older account response cannot overwrite rotated tokens', async () => {
  let resolve
  const pending = new Promise((done) => { resolve = done })
  const app = account(['leads.read'], false, () => pending)
  app.render()
  const cleanup = app.effects[1]()
  app.effects[0]()
  app.setSession({ ...saved, token: 'renewed-access', refreshToken: 'renewed-refresh' })
  app.window.dispatchEvent(new Event('auth-session-changed'))
  resolve({ data: { data: { user: saved.user, permissions: ['leads.read'] } } })
  await setImmediate()
  assert.equal(app.session().token, 'renewed-access')
  assert.equal(app.session().refreshToken, 'renewed-refresh')
  assert.equal(app.render().permissionsLoading, true)
  cleanup()
})

test('logout revokes the latest rotated refresh token and clears the session', async () => {
  const app = account([])
  const auth = app.render()
  app.setSession({ ...saved, token: 'renewed-access', refreshToken: 'renewed-refresh' })
  await auth.logout()
  assert.equal(app.posts[0].path, '/api/auth/logout')
  assert.equal(app.posts[0].body.refreshToken, 'renewed-refresh')
  assert.equal(app.session(), null)
  assert.equal(app.render().isAuthenticated, false)
})


test('profile editing requires users.update even when called directly', async () => {
  const app = account([])
  app.render()
  app.effects[0]()
  await setImmediate()
  await assert.rejects(app.render().updateMyProfile({ name: 'Changed', email: 'a@example.test', mobile: '' }), /permission/)
  assert.equal(app.puts.length, 0)
})

test('profile save sends only personal fields and updates shared user details', async () => {
  const app = account(['users.update'])
  app.render()
  app.effects[0]()
  await setImmediate()
  await app.render().updateMyProfile({ name: ' New Name ', email: ' new@example.test ', mobile: ' 1234567890 ', role: 'FOUNDER', password: 'never-submit', isActive: false })
  assert.equal(app.puts[0].path, '/api/user/test')
  assert.deepEqual(Object.keys(app.puts[0].body).sort(), ['email', 'mobile', 'name'])
  assert.equal(app.puts[0].body.name, 'New Name')
  assert.equal(app.render().user.name, 'New Name')
  assert.equal(app.session().user.email, 'new@example.test')
  assert.equal(app.session().user.role, 'SALES_EXECUTIVE')
  assert.equal(app.session().token, 'test-token')
})

test('profile save preserves newly rotated tokens and cannot restore a logged-out session', async () => {
  let app
  app = account(['users.update'], false, null, () => {
    app.setSession({ ...saved, token: 'rotated-access', refreshToken: 'rotated-refresh' })
    return { data: { data: {} } }
  })
  app.render()
  app.effects[0]()
  await setImmediate()
  await app.render().updateMyProfile({ name: 'New Name', email: 'new@example.test', mobile: '' })
  assert.equal(app.session().token, 'rotated-access')
  assert.equal(app.session().refreshToken, 'rotated-refresh')

  const expired = account(['users.update'], false, null, () => {
    expired.setSession(null)
    return { data: { data: {} } }
  })
  expired.render()
  expired.effects[0]()
  await setImmediate()
  await assert.rejects(expired.render().updateMyProfile({ name: 'New Name', email: 'new@example.test', mobile: '' }), /session has changed/)
  assert.equal(expired.session(), null)
})

test('profile page supports Edit, Cancel, Save, and preserves entered values on failure', async () => {
  const original = { id: 'test', name: 'Original', email: 'old@example.test', mobile: '', role: 'ADMIN', isActive: true }
  const states = [original, { name: original.name, email: original.email, mobile: '' }, false, '', 0, false, false, false]
  let index = 0, fail = true, saveCalls = 0
  const notices = []
  const Profile = load('pages/profile/MyProfile.jsx', 'MyProfile', {
    useNavigate: () => () => {},
    useEffect() {},
    useState() {
      const position = index++
      return [states[position], value => { states[position] = typeof value === 'function' ? value(states[position]) : value }]
    },
    useAuth: () => ({ hasPermission: () => true, getMyProfile: async () => original,
      updateMyProfile: async values => { saveCalls++; if (fail) throw new Error('Save failed'); return { ...values } } }),
    LoadingSkeleton: () => null, ValidatedForm: 'form', FiEdit2: 'svg',
    toast: { success: (message) => notices.push({ type: 'success', message }), error: (message) => notices.push({ type: 'error', message }) },
  })
  function render() { index = 0; return Profile() }
  function find(element, match) {
    if (!React.isValidElement(element)) return null
    if (match(element)) return element
    for (const child of React.Children.toArray(element.props.children)) {
      const result = find(child, match)
      if (result) return result
    }
    return null
  }
  let page = render()
  assert.equal(page.type, 'main')
  assert.ok(find(page, el => el.type === 'input' && el.props.name === 'name').props.readOnly)
  // Edit must stay outside the form: React must not turn the clicked button
  // into a submit button during the browser's default click handling.
  assert.equal(find(find(page, el => el.type === 'form'), el => el.type === 'button' && React.Children.toArray(el.props.children).some(child => typeof child === 'string' && child.trim() === 'Edit')), null)
  find(page, el => el.type === 'button' && React.Children.toArray(el.props.children).some(child => typeof child === 'string' && child.trim() === 'Edit')).props.onClick()
  page = render()
  assert.equal(saveCalls, 0)
  assert.equal(notices.length, 0)
  assert.equal(find(page, el => el.type === 'input' && el.props.name === 'name').props.readOnly, false)
  find(page, el => el.type === 'input' && el.props.name === 'name').props.onChange({ target: { name: 'name', value: 'New Name' } })
  page = render()
  assert.equal(saveCalls, 0)
  assert.equal(find(page, el => el.type === 'button' && el.props.type === 'submit').props.type, 'submit')
  await find(page, el => el.type === 'form').props.onSubmit({ preventDefault() {} })
  assert.equal(saveCalls, 1)
  assert.equal(states[5], true)
  assert.equal(states[1].name, 'New Name')
  assert.equal(notices.at(-1).type, 'error')
  assert.match(notices.at(-1).message, /Save failed/)
  fail = false
  page = render()
  await find(page, el => el.type === 'form').props.onSubmit({ preventDefault() {} })
  assert.equal(states[0].name, 'New Name')
  assert.equal(states[5], false)
  assert.equal(notices.at(-1).type, 'success')
  assert.match(notices.at(-1).message, /successfully/)
  page = render()
  find(page, el => el.type === 'button' && React.Children.toArray(el.props.children).some(child => typeof child === 'string' && child.trim() === 'Edit')).props.onClick()
  page = render()
  find(page, el => el.type === 'input' && el.props.name === 'name').props.onChange({ target: { name: 'name', value: 'Discard this' } })
  page = render()
  find(page, el => el.type === 'button' && el.props.children === 'Cancel').props.onClick()
  assert.equal(states[1].name, 'New Name')
  assert.equal(states[5], false)
})
