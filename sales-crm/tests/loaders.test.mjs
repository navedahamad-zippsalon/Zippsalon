import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { transformSync } from 'rolldown/utils'
import { Loader, ButtonContent, LoadingSection } from './helpers/loadingComponents.mjs'

function load(file, name, mocks = {}) {
  const source = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8')
    .replace(/^import .*$/gm, '').replace(/^export default .*$/gm, '')
  const context = vm.createContext({ React, ...React, Loader, ButtonContent, LoadingSection, ...mocks })
  vm.runInContext(transformSync(file, source, { jsx: { runtime: 'classic' } }).code, context)
  return vm.runInContext(name, context)
}

test('button loader preserves the label space and provides an accessible status', () => {
  const idle = renderToStaticMarkup(React.createElement(ButtonContent, { loading: false }, 'Send WhatsApp'))
  assert.match(idle, /Send WhatsApp/)
  assert.doesNotMatch(idle, /role="status"/)
  const busy = renderToStaticMarkup(React.createElement(ButtonContent, {
    loading: true, label: 'Opening WhatsApp',
  }, 'Send WhatsApp'))
  assert.match(busy, /class="invisible">Send WhatsApp/)
  assert.match(busy, /role="status"/)
  assert.match(busy, /class="sr-only">Opening WhatsApp/)
  assert.match(busy, /motion-reduce:animate-none/)
  assert.doesNotMatch(busy, /<dialog/)
})

test('section refresh retains its content and confines the overlay to a relative parent', () => {
  const html = renderToStaticMarkup(React.createElement(LoadingSection, {
    loading: true, label: 'Refreshing leads',
  }, React.createElement('p', null, 'Existing lead')))
  assert.match(html, /class="relative /)
  assert.match(html, /aria-busy="true"/)
  assert.match(html, /Existing lead/)
  assert.match(html, /pointer-events-none absolute inset-0/)
  assert.match(html, /Refreshing leads/)
  assert.doesNotMatch(html, /<dialog/)
})

test('table uses a skeleton for first load and an overlay with retained rows for refresh', () => {
  const Table = load('component/Table.jsx', 'Table', {
    LoadingSkeleton: () => React.createElement('span', { 'data-skeleton': true }),
  })
  const props = { columns: [{ key: 'name', label: 'Name' }], rows: [{ id: 'one', name: 'Existing lead' }] }
  const initial = renderToStaticMarkup(React.createElement(Table, { ...props, loading: true, refreshing: true }))
  assert.match(initial, /data-skeleton/)
  assert.doesNotMatch(initial, /role="status"/)
  const refresh = renderToStaticMarkup(React.createElement(Table, { ...props, refreshing: true }))
  assert.match(refresh, /Existing lead/)
  assert.match(refresh, /role="status"/)
  assert.doesNotMatch(refresh, /data-skeleton/)
})

test('screen loader uses a native modal and restores scrolling after cleanup', () => {
  let effect, opens = 0, closes = 0, prevented = false, portalTarget
  const body = { style: { overflow: 'auto' } }
  const dialog = {
    open: false,
    showModal() { this.open = true; opens++ },
    close() { this.open = false; closes++ },
  }
  const ScreenLoader = load('component/Loader.jsx', 'Loader', {
    useRef: () => ({ current: dialog }), useEffect: (callback) => { effect = callback },
    document: { body }, createPortal: (element, target) => { portalTarget = target; return element },
  })
  const tree = ScreenLoader({ variant: 'screen', label: 'Logging out' })
  assert.equal(tree.type, 'dialog')
  assert.equal(portalTarget, body)
  assert.match(tree.props.className, /bg-black\/50.*backdrop-blur-sm/)
  tree.props.onCancel({ preventDefault() { prevented = true } })
  assert.equal(prevented, true)
  const cleanup = effect()
  assert.equal(opens, 1)
  assert.equal(body.style.overflow, 'hidden')
  cleanup()
  assert.equal(closes, 1)
  assert.equal(body.style.overflow, 'auto')
  effect()()
  assert.equal(opens, 2)
  assert.equal(body.style.overflow, 'auto')
})

test('WhatsApp send shows a spinner only inside its button and keeps other actions idle', () => {
  const proposal = { id: 'one', status: 'SENT', lead: { salon: 'Salon' }, amount: 100 }
  const Details = load('pages/proposals/ProposalDetails.jsx', 'ProposalDetails', {
    useAuth: () => ({ hasPermission: () => true }),
    useProposals: () => ({ savingIds: ['one'] }),
    useState: (initial) => [initial === null ? proposal : initial === true ? false : Array.isArray(initial) ? ['whatsapp'] : initial, () => {}],
    useEffect() {},
    Modal: ({ children }) => React.createElement('div', null, children),
    SearchableSelect: () => null, SignatureField: () => null,
    formatDate: () => '', formatMoney: () => '100', getProposalStatusOptions: () => ['SENT'],
  })
  const html = renderToStaticMarkup(React.createElement(Details, { proposalId: 'one' }))
  assert.equal((html.match(/role="status"/g) || []).length, 1)
  assert.match(html, /class="sr-only">Opening WhatsApp/)
  assert.doesNotMatch(html, /Working\.\.\./)
  assert.doesNotMatch(html, /class="sr-only">Sending email/)
  assert.doesNotMatch(html, /pointer-events-none absolute inset-0/)
})
