import * as loadingComponents from './helpers/loadingComponents.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import vm from 'node:vm'
import React from 'react'
import { transformSync } from 'rolldown/utils'
import { searchSchema } from '../src/validation/formSchemas.js'

function find(element, predicate) {
  if (!React.isValidElement(element)) return null
  if (predicate(element)) return element
  for (const child of React.Children.toArray(element.props.children)) {
    const match = find(child, predicate)
    if (match) return match
  }
  return null
}

// Exercise the real component with browser popover and select event adapters.
function dropdown(extraProps = {}, layout = {}) {
  const source = readFileSync(new URL('../src/component/SearchableSelect.jsx', import.meta.url), 'utf8')
    .replace(/^import .*$/gm, '').replace('export default SearchableSelect', '')
  const state = [], changes = [], effects = [], listeners = new Map()
  let stateIndex, refIndex, current, focused = '', inheritedDisabled = false
  const refs = [
    { current: { matches: () => inheritedDisabled,
      getBoundingClientRect: () => layout.rect || ({ left: 100, top: 100, bottom: 140, width: 180 }),
      focus: () => { focused = 'button' } } },
    { current: { contains: (target) => target === 'inside', querySelector: () => null,
      showPopover: () => current.menu.props.onToggle({ newState: 'open' }),
      hidePopover: () => current.menu.props.onToggle({ newState: 'closed' }) } },
    { current: { focus: () => { focused = 'input' } } },
    { current: { value: 'a', name: 'cityId', dispatchEvent: (event) => {
      event.target = refs[3].current
      current.native.props.onChange(event)
    } } },
  ]
  const props = {
    value: 'a', name: 'cityId', id: 'city', required: true,
    onChange: (event) => changes.push(event),
    children: [
      React.createElement('option', { value: '', key: 'empty' }, 'No city selected'),
      React.createElement('option', { value: 'a', key: 'a' }, 'Mumbai'),
      React.createElement('option', { value: 'b', key: 'b' }, 'Pune'),
      React.createElement('option', { value: 'c', key: 'c', disabled: true }, 'Inactive city'),
    ], ...extraProps,
  }
  const context = vm.createContext({ ...loadingComponents,
    React, ...React, searchSchema, useEffect: (effect) => effects.push(effect), useId: () => 'choices',
    useState(initial) {
      const index = stateIndex++
      if (!(index in state)) state[index] = initial
      return [state[index], (value) => { state[index] = typeof value === 'function' ? value(state[index]) : value }]
    },
    useRef: () => refs[refIndex++],
    Event: class { constructor(type, options) { this.type = type; this.bubbles = options.bubbles } },
    window: { innerHeight: layout.height || 800, innerWidth: layout.width || 1200,
      addEventListener: (name, handler) => listeners.set(name, handler),
      removeEventListener: (name) => listeners.delete(name) },
  })
  vm.runInContext(transformSync('SearchableSelect.jsx', source, { jsx: { runtime: 'classic' } }).code, context)
  const Component = vm.runInContext('SearchableSelect', context)
  function render() {
    stateIndex = 0
    refIndex = 0
    effects.length = 0
    const tree = Component(props)
    current = {
      tree,
      button: find(tree, (element) => element.props['aria-haspopup'] === 'listbox'),
      menu: find(tree, (element) => element.props.popover === 'auto'),
      input: find(tree, (element) => element.type === 'input'),
      native: find(tree, (element) => element.type === 'select'),
      options: find(tree, (element) => element.props.role === 'listbox'),
      message: find(tree, (element) => element.props.role === 'status'),
    }
    return current
  }
  return { render, changes, props, focused: () => focused,
    runEffects: () => effects.map((effect) => effect()), listeners,
    setInheritedDisabled: () => { inheritedDisabled = true } }
}

function choices(view) { return React.Children.toArray(view.options.props.children).filter((element) => element.props.role === 'option') }
function key(view, value) {
  let prevented = false
  view.input.props.onKeyDown({ key: value, preventDefault: () => { prevented = true }, stopPropagation() {} })
  return prevented
}

function open(app) {
  app.render().button.props.onClick()
  return app.render()
}

test('dropdown search rejects markup and long text without changing the saved selection', () => {
  const app = dropdown()
  let view = open(app)
  for (const value of ['<script>', 'x'.repeat(101)]) {
    view.input.props.onChange({ target: { value } })
    view = app.render()
    assert.equal(view.input.props['aria-invalid'], true)
    assert.ok(find(view.tree, (element) => element.props.role === 'alert'))
    assert.equal(choices(view).length, 0)
    assert.equal(app.changes.length, 0)
  }
  view.input.props.onChange({ target: { value: 'pune' } })
  view = app.render()
  assert.equal(view.input.props['aria-invalid'], false)
  assert.equal(choices(view).length, 1)
})

for (const [form, field] of [['Meeting', 'execId'], ['Task', 'assigneeId'], ['Proposal', 'leadId']]) {
  test(`${form} create dropdown ignores an empty optional ${field} choice`, () => {
    const currentId = ''
    const app = dropdown({ value: '', children: [
      React.createElement('option', { value: '', key: 'empty' }, 'Select a user or salon'),
      currentId && React.createElement('option', { value: currentId }, 'Current choice'),
      [React.createElement('option', { value: 'active', key: 'active' }, 'Active choice')],
      false, null, undefined, 0, ' ',
    ] })
    const view = open(app)
    assert.deepEqual(choices(view).map((option) => option.props.children), ['Select a user or salon', 'Active choice'])
    choices(view)[1].props.onClick()
    assert.equal(app.changes[0].target.value, 'active')
  })
}

test('an existing current-choice option remains visible when editing', () => {
  const currentId = 'inactive'
  const app = dropdown({ value: currentId, children: [
    React.createElement('option', { value: '', key: 'empty' }, 'Select a user'),
    currentId && React.createElement('option', { value: currentId, key: 'current' }, 'Current user'),
  ] })
  const view = open(app)
  assert.equal(view.button.props.children[0].props.children, 'Current user')
  assert.equal(choices(view).length, 2)
})

test('the closed control has no separate search field; opening shows the complete list inside its popup', () => {
  const app = dropdown()
  const closed = app.render()
  assert.equal(closed.button.props['aria-expanded'], false)
  assert.equal(React.Children.toArray(closed.tree.props.children).some((child) => child.type === 'input'), false)
  assert.ok(find(closed.menu, (child) => child.type === 'input'))
  const opened = open(app)
  assert.equal(opened.button.props['aria-expanded'], true)
  assert.equal(choices(opened).length, 4)
  assert.equal(app.focused(), 'input')
})

test('a short upward menu anchors its bottom edge to the trigger instead of reserving a full-height gap', () => {
  const app = dropdown({ value: 'NEGOTIATION', children: [
    React.createElement('option', { value: 'NEGOTIATION', key: 'negotiation' }, 'NEGOTIATION'),
  ] }, { height: 600, rect: { left: 100, top: 500, bottom: 540, width: 180 } })
  const view = open(app)
  assert.equal(view.menu.props.style.top, 'auto')
  // Viewport bottom (600) - button top (500) + the 4px gap.
  assert.equal(view.menu.props.style.bottom, 104)
  assert.equal(view.menu.props.style.maxHeight, 300)
  assert.equal(choices(view).length, 1)
})

test('filtering an upward menu preserves the anchor as its content becomes shorter or empty', () => {
  const app = dropdown({}, { height: 600, rect: { left: 100, top: 500, bottom: 540, width: 180 } })
  let view = open(app)
  view.input.props.onChange({ target: { value: 'Pune' } })
  view = app.render()
  assert.equal(choices(view).length, 1)
  assert.equal(view.menu.props.style.bottom, 104)
  view.input.props.onChange({ target: { value: 'No match' } })
  view = app.render()
  assert.equal(choices(view).length, 0)
  assert.equal(view.menu.props.style.bottom, 104)
  assert.equal(view.menu.props.style.top, 'auto')
})

test('a downward menu clears the bottom anchor and opens just beneath its button', () => {
  const layout = { height: 600, rect: { left: 100, top: 500, bottom: 540, width: 180 } }
  const app = dropdown({}, layout)
  assert.equal(open(app).menu.props.style.bottom, 104)
  key(app.render(), 'Escape')
  layout.rect = { left: 100, top: 40, bottom: 80, width: 180 }
  const view = open(app)
  assert.equal(view.menu.props.style.top, 84)
  assert.equal(view.menu.props.style.bottom, 'auto')
})

test('menus stay inside a narrow viewport and never receive a negative height', () => {
  const app = dropdown({}, { width: 180, height: 80,
    rect: { left: 150, top: 2, bottom: 78, width: 180 } })
  const style = open(app).menu.props.style
  assert.equal(style.left, 8)
  assert.equal(style.width, 164)
  assert.equal(style.maxHeight, 0)
})

test('typing filters case-insensitively without changing or saving the current selection', () => {
  const app = dropdown()
  open(app).input.props.onChange({ target: { value: '  pUnE  ' } })
  const view = app.render()
  assert.deepEqual(choices(view).map((option) => option.props.children), ['Pune'])
  assert.equal(view.native.props.value, 'a')
  assert.equal(view.button.props.children[0].props.children, 'Mumbai')
  assert.equal(app.changes.length, 0)
})

test('choosing dispatches the real select change with its name, closes, and restores the full list on reopening', () => {
  const app = dropdown()
  open(app).input.props.onChange({ target: { value: 'Pune' } })
  choices(app.render())[0].props.onClick()
  assert.equal(app.changes.length, 1)
  assert.equal(app.changes[0].type, 'change')
  assert.equal(app.changes[0].bubbles, true)
  assert.equal(app.changes[0].target.name, 'cityId')
  assert.equal(app.changes[0].target.value, 'b')
  assert.equal(app.render().button.props['aria-expanded'], false)
  assert.equal(app.focused(), 'button')
  assert.equal(choices(open(app)).length, 4)
})

test('no matches keeps native options and the current required selection', () => {
  const app = dropdown()
  open(app).input.props.onChange({ target: { value: 'No such city' } })
  const view = app.render()
  assert.equal(choices(view).length, 0)
  assert.equal(view.message.props.children, 'No matching options')
  assert.equal(view.native.props.value, 'a')
  assert.equal(view.native.props.required, true)
  assert.equal(React.Children.count(view.native.props.children), 4)
  assert.equal(key(view, 'Enter'), true)
  assert.equal(app.changes.length, 0)
})

test('arrow keys and Enter select; Escape dismisses without saving or closing a parent dialog', () => {
  const app = dropdown()
  key(open(app), 'ArrowDown')
  key(app.render(), 'ArrowDown')
  key(app.render(), 'Enter')
  assert.equal(app.changes[0].target.value, 'b')
  open(app)
  assert.equal(key(app.render(), 'Escape'), true)
  assert.equal(app.render().button.props['aria-expanded'], false)
  assert.equal(app.changes.length, 1)
})

test('disabled controls, disabled fieldsets, and inactive options cannot select or save', () => {
  const disabled = dropdown({ disabled: true })
  assert.equal(open(disabled).button.props['aria-expanded'], false)
  const fieldset = dropdown()
  fieldset.setInheritedDisabled()
  assert.equal(open(fieldset).button.props['aria-expanded'], false)
  const app = dropdown()
  const option = choices(open(app)).find((item) => item.props.children === 'Inactive city')
  assert.equal(option.props.disabled, true)
  option.props.onClick()
  assert.equal(app.changes.length, 0)
})

test('dropdown leaves validation to Zod and empty-value choices still reset a filter', () => {
  const app = dropdown({ value: '' })
  const view = open(app)
  assert.equal(view.native.props.onInvalid, undefined)
  choices(view)[0].props.onClick()
  assert.equal(app.changes[0].target.value, '')
})

test('scrolling choices keeps the popup open; page scrolling and resize close it', () => {
  const app = dropdown()
  open(app)
  app.runEffects()
  app.listeners.get('scroll')({ type: 'scroll', target: 'inside' })
  assert.equal(app.render().button.props['aria-expanded'], true)
  app.listeners.get('resize')({ type: 'resize', target: {} })
  assert.equal(app.render().button.props['aria-expanded'], false)
  open(app)
  const cleanups = app.runEffects()
  app.listeners.get('scroll')({ type: 'scroll', target: 'outside' })
  assert.equal(app.render().button.props['aria-expanded'], false)
  cleanups.forEach((cleanup) => cleanup?.())
  assert.equal(app.listeners.size, 0)
})

test('all page dropdowns use the shared searchable dropdown', () => {
  function check(folder) {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const path = new URL(`${entry.name}${entry.isDirectory() ? '/' : ''}`, folder)
      if (entry.isDirectory()) check(path)
      else if (entry.name.endsWith('.jsx')) assert.doesNotMatch(readFileSync(path, 'utf8'), /<select\b/)
    }
  }
  check(new URL('../src/pages/', import.meta.url))
})
