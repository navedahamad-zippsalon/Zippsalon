import * as loadingComponents from './helpers/loadingComponents.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { transformSync } from 'rolldown/utils'
import * as hierarchy from '../src/utils/hierarchy.js'

function load(file, name, mocks = {}) {
  const source = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8')
    .replace(/^import .*$/gm, '').replace(/^export default .*$/gm, '')
  const context = vm.createContext({ ...loadingComponents, React, ...React, ...hierarchy, ...mocks })
  vm.runInContext(transformSync(file, source, { jsx: { runtime: 'classic' } }).code, context)
  return vm.runInContext(name, context)
}

function find(element, match) {
  if (!React.isValidElement(element)) return null
  if (match(element)) return element
  for (const child of React.Children.toArray(element.props.children)) {
    const result = find(child, match)
    if (result) return result
  }
  return null
}

test('shared close button and Escape call the same callback without submitting', () => {
  let closed = 0, prevented = 0
  const Modal = load('component/Modal.jsx', 'Modal', {
    useRef: () => ({ current: null }), useId: () => 'modal-title', useEffect() {},
  })
  const tree = Modal({ title: 'Edit record', onClose: () => closed++, children: React.createElement('form') })
  const close = find(tree, (node) => node.props.className === 'shared-modal-close')
  assert.equal(close.props.type, 'button')
  close.props.onClick()
  tree.props.onCancel({ preventDefault: () => prevented++ })
  assert.equal(closed, 2)
  assert.equal(prevented, 1)
  assert.equal(tree.props['aria-labelledby'], 'modal-title')
  assert.equal(find(tree, (node) => node.type === 'header').type, 'header')
  assert.ok(find(tree, (node) => node.props.className === 'shared-modal-body'))
})

test('shared modal opens and cleans up the native dialog, including repeated effect setup', () => {
  let opens = 0, closes = 0, effect
  const dialog = { open: false,
    showModal() { this.open = true; opens++ }, close() { this.open = false; closes++ } }
  const dialogRef = { current: dialog }
  const Modal = load('component/Modal.jsx', 'Modal', {
    useRef: () => ({ current: null }), useId: () => 'modal-title', useEffect: (callback) => { effect = callback },
  })
  const tree = Modal({ title: 'Record', dialogRef, onClose() {} })
  assert.equal(tree.props.ref, dialogRef)
  const cleanup = effect()
  assert.equal(opens, 1)
  effect()
  assert.equal(opens, 1)
  cleanup()
  assert.equal(closes, 1)
  effect()()
  assert.equal(opens, 2)
  assert.equal(closes, 2)
})

const Modal = load('component/Modal.jsx', 'Modal')
for (const [file, name, props, title] of [
  ['Leads/LeadFormModal', 'LeadFormModal', {}, 'Create Lead'],
  ['Leads/LeadDetails', 'LeadDetails', { leadId: 'lead' }, 'Lead information'],
  ['Leads/LeadLostReasonModal', 'LeadLostReasonModal', { lead: { salon: 'Salon' } }, 'Move to Lost'],
  ['meetings/MeetingFormModal', 'MeetingFormModal', {}, 'Schedule Meeting'],
  ['tasks/TaskFormModal', 'TaskFormModal', {}, 'Add Task'],
  ['users/UserFormModal', 'UserFormModal', {}, 'Create User'],
  ['users/RolePermissionsModal', 'RolePermissionsModal', { role: { name: 'ADMIN', permissions: [] }, scopes: [], canEdit: true }, 'Admin'],
  ['proposals/ProposalFormModal', 'ProposalFormModal', {}, 'New Proposal'],
  ['proposals/ProposalDetails', 'ProposalDetails', { proposalId: 'proposal' }, 'Proposal Details'],
]) {
  test(`${name} uses the shared native dialog and one labelled close button`, () => {
    const Component = load(`pages/${file}.jsx`, name, {
      Modal, useAuth: () => ({ user: { role: 'FOUNDER' }, hasPermission: () => true }),
      useLeads: () => ({}), useTasks: () => ({}), useProposals: () => ({ savingIds: [] }),
      SearchableSelect: 'select', LoadingSkeleton: () => null,
    })
    const markup = renderToStaticMarkup(React.createElement(Component, { ...props, onClose() {} }))
    assert.equal((markup.match(/<dialog /g) || []).length, 1)
    assert.equal((markup.match(/aria-label="Close dialog"/g) || []).length, 1)
    assert.ok(markup.includes(title))
    assert.ok(markup.includes('aria-labelledby='))
    assert.ok(markup.includes('shared-modal-body'))
  })
}
