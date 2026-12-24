import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import React from 'react'
import { transformSync } from 'rolldown/utils'

function find(element, match) {
  if (!React.isValidElement(element)) return null
  if (match(element)) return element
  for (const child of React.Children.toArray(element.props.children)) {
    const result = find(child, match)
    if (result) return result
  }
  return null
}

// Exercise the layout's state and keyboard handlers without API requests.
function layout(desktop) {
  const states = [], refs = [], effects = [], listeners = new Map()
  let stateIndex = 0, refIndex = 0
  const document = {
    activeElement: null,
    addEventListener: (name, handler) => listeners.set(name, handler),
    removeEventListener: (name) => listeners.delete(name),
  }
  const context = vm.createContext({
    React, Suspense: 'Suspense', Outlet: 'Outlet', Sidebar: 'Sidebar', Header: 'Header',
    LoadingSkeleton: 'LoadingSkeleton', SearchProvider: 'SearchProvider', NotificationProvider: 'NotificationProvider',
    document,
    useSyncExternalStore: () => desktop,
    useEffect: (effect) => effects.push(effect),
    useRef: () => refs[refIndex++] ||= { current: null },
    useState(initial) {
      const index = stateIndex++
      if (!(index in states)) states[index] = initial
      return [states[index], (value) => { states[index] = typeof value === 'function' ? value(states[index]) : value }]
    },
  })
  const source = readFileSync(new URL('../src/pages/dashboard/Dashboard.jsx', import.meta.url), 'utf8')
    .replace(/^import .*$/gm, '').replace(/^export default .*$/gm, '')
  vm.runInContext(transformSync('Dashboard.jsx', source, { jsx: { runtime: 'classic' } }).code, context)
  const render = () => {
    stateIndex = refIndex = 0
    effects.length = 0
    return vm.runInContext('Dashboard()', context)
  }
  return { render, refs, effects, document, listeners, resize: (value) => { desktop = value } }
}

const sidebar = (tree) => find(tree, (node) => node.type === 'Sidebar')
const header = (tree) => find(tree, (node) => node.type === 'Header')

test('desktop sidebar closes completely and logo toggle reopens it; mobile starts closed', () => {
  const app = layout(true)
  let tree = app.render()
  assert.equal(sidebar(tree).props.open, true)
  sidebar(tree).props.onClose()
  tree = app.render()
  assert.equal(sidebar(tree).props.open, false)
  header(tree).props.onToggleSidebar()
  assert.equal(sidebar(app.render()).props.open, true)
  app.resize(false)
  tree = app.render()
  assert.equal(sidebar(tree).props.open, false)
  header(tree).props.onToggleSidebar()
  tree = app.render()
  assert.equal(sidebar(tree).props.mobile, true)
  assert.equal(find(tree, (node) => node.props.className === 'dashboard-content').props.inert, true)
  sidebar(tree).props.onNavigate()
  assert.equal(sidebar(app.render()).props.open, false)
  app.resize(true)
  assert.equal(sidebar(app.render()).props.open, true)
})

test('mobile drawer traps keyboard focus, closes with Escape and restores the logo focus', () => {
  const app = layout(false)
  header(app.render()).props.onToggleSidebar()
  let tree = app.render()
  const button = () => ({ getClientRects: () => [1], focus() { app.document.activeElement = this } })
  const first = button(), last = button(), logo = button()
  app.refs[0].current = { querySelectorAll: () => [first, last] }
  app.refs[1].current = logo
  const cleanup = app.effects[0]()
  assert.equal(app.document.activeElement, first)
  const key = (key, shiftKey = false) => app.listeners.get('keydown')({ key, shiftKey, preventDefault() {} })
  key('Tab', true)
  assert.equal(app.document.activeElement, last)
  key('Tab')
  assert.equal(app.document.activeElement, first)
  key('Escape')
  cleanup()
  tree = app.render()
  assert.equal(sidebar(tree).props.open, false)
  assert.equal(app.document.activeElement, logo)
  assert.equal(app.listeners.size, 0)
  header(tree).props.onToggleSidebar()
  tree = app.render()
  find(tree, (node) => node.props.className === 'sidebar-backdrop').props.onClick()
  assert.equal(sidebar(app.render()).props.open, false)
})
