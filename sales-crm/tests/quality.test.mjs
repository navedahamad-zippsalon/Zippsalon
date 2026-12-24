import * as loadingComponents from './helpers/loadingComponents.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { parse } from '@babel/parser'
import { transformSync } from 'rolldown/utils'
import { canSendToQc, qcStatusLabel, approvalStatusLabel } from '../src/utils/qc.js'
import { noteSchema } from '../src/validation/formSchemas.js'
import { getLeadMutationError } from '../src/utils/hierarchy.js'

const sales = { id: 'sales', role: 'SALES_EXECUTIVE' }
const lead = { id: 'lead', salon: 'Test Salon', status: 'ACTIVE', exec: { id: sales.id }, stage: { label: 'Won' } }

test('Send to QC requires the assigned owner, active Won stage and no active submission', () => {
  assert.equal(canSendToQc(sales, lead), true)
  assert.equal(canSendToQc(sales, { ...lead, qcLocked: true }), false)
  assert.equal(canSendToQc({ ...sales, id: 'other' }, lead), false)
  assert.equal(canSendToQc({ ...sales, role: 'QUALITY_CHECKER' }, lead), false)
  assert.equal(canSendToQc(sales, { ...lead, status: 'ARCHIVED' }), false)
  assert.equal(canSendToQc(sales, { ...lead, stage: { label: 'Negotiation' } }), false)
  for (const status of ['PENDING', 'APPROVED']) assert.equal(canSendToQc(sales, { ...lead, qcSubmissions: [{ status }] }), false)
  assert.equal(canSendToQc(sales, { ...lead, qcSubmissions: [{ status: 'DECLINED' }] }), true)
})

// Render the actual shared detail layout, replacing only hooks and child tabs.
function detailsComponent(tab, readOnly, locked = false) {
  const file = 'src/pages/Leads/LeadDetails.jsx'
  const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
  const ast = parse(source, { sourceType: 'module', plugins: ['jsx'] })
  const node = ast.program.body.find((item) => item.type === 'FunctionDeclaration' && item.id.name === 'LeadDetails')
  let index = 0
  const state = [{ ...lead, qcLocked: locked }, tab, false, '', 0]
  const tabView = (props) => React.createElement('p', null, props.readOnly ? 'Readonly tab' : 'Editable tab')
  const context = vm.createContext({ ...loadingComponents,
    React, canSendToQc, qcStatusLabel, useAuth: () => ({ user: sales, hasPermission: () => true }),
    useLeads: () => ({}), useEffect() {}, useRef: () => ({ current: null }),
    useState: () => [state[index++], () => {}], getLeadMutationError,
    Modal: ({ children }) => React.createElement('section', null, children),
    LeadOverview: (props) => React.createElement('p', null, props.onEdit || props.onStageChange ? 'Edit controls' : 'Readonly overview'),
    LeadChecklist: tabView, LeadTimeline: tabView, LeadNotes: tabView, LeadDocuments: tabView,
  })
  const code = transformSync(file, source.slice(node.start, node.end), { jsx: { runtime: 'classic' } }).code
  vm.runInContext(code, context)
  const Component = vm.runInContext('LeadDetails', context)
  return renderToStaticMarkup(React.createElement(Component, {
    leadId: lead.id, readOnly, onEdit() {}, onStageChange() {}, onSendToQc() {},
  }))
}

test('QC reuses all lead tabs without edit, stage or submission actions even with broad permissions', () => {
  for (const tab of ['Overview', 'Checklist', 'Timeline', 'Notes']) {
    const html = detailsComponent(tab, true)
    assert.match(html, /Read-only submission/)
    assert.doesNotMatch(html, /Edit controls|Editable tab|Send to QC/)
    assert.match(html, tab === 'Overview' ? /Readonly overview/ : /Readonly tab/)
  }
  assert.match(detailsComponent('Overview', false), /Edit controls/)
  assert.match(detailsComponent('Overview', false), /Send to QC/)
  for (const tab of ['Overview', 'Checklist', 'Timeline', 'Notes']) {
    assert.doesNotMatch(detailsComponent(tab, false, true), /Edit controls|Editable tab|Send to QC/)
  }
})

test('a QC lock takes priority over sales ownership and administrator rank', () => {
  for (const role of ['SALES_EXECUTIVE', 'SALES_HEAD', 'ADMIN', 'FOUNDER']) {
    assert.match(getLeadMutationError({ id: 'sales', role }, { ...lead, qcLocked: true }), /locked/)
  }
  assert.equal(getLeadMutationError(sales, { ...lead, qcLocked: false }), '')
})

function decisionHandlers(state) {
  const source = readFileSync(new URL('../src/pages/quality/Quality.jsx', import.meta.url), 'utf8')
  const ast = parse(source, { sourceType: 'module', plugins: ['jsx'] })
  const component = ast.program.body.find((node) => node.type === 'FunctionDeclaration' && node.id.name === 'Quality')
  const context = vm.createContext({ ...loadingComponents, noteSchema, ...state })
  for (const node of component.body.body) {
    if (['canDecide', 'saveDecision'].includes(node.id?.name)) context[node.id.name] = vm.runInContext(`(${source.slice(node.start, node.end)})`, context)
  }
  return context
}

test('QC decisions block self review, invalid decline reasons and double saves', async () => {
  let requests = 0
  let finish
  const saved = new Promise((resolve) => { finish = resolve })
  const state = decisionHandlers({
    user: { id: 'checker' }, hasPermission: () => true, savingRef: { current: false },
    setSaving() {}, setDeclining() {}, setReason() {}, setRevision() {},
    toast: { error() {}, success() {} }, decideSubmission: async () => { requests++; await saved },
    getApiErrorMessage: () => 'Failed',
  })
  const row = { id: 'submission', status: 'PENDING', salesExecId: 'sales', submittedById: 'sales' }
  await state.saveDecision({ ...row, salesExecId: 'checker' }, 'approve')
  await state.saveDecision(row, 'decline', ' ')
  assert.equal(requests, 0)
  const first = state.saveDecision(row, 'approve')
  await state.saveDecision(row, 'approve')
  assert.equal(requests, 1)
  finish()
  await first
  assert.equal(state.savingRef.current, false)
})

test('Quality hides reviewer columns and offers onboarding only after Founder approval', () => {
  function component(file, name, mocks) {
    const source = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8')
    const ast = parse(source, { sourceType: 'module', plugins: ['jsx'] })
    const node = ast.program.body.find((item) => item.type === 'FunctionDeclaration' && item.id.name === name)
    const context = vm.createContext({ ...loadingComponents, React, ...mocks })
    vm.runInContext(transformSync(file, source.slice(node.start, node.end), { jsx: { runtime: 'classic' } }).code, context)
    return vm.runInContext(name, context)
  }
  const Table = component('component/Table.jsx', 'Table', { LoadingSkeleton: () => null })
  for (const founderStatus of ['PENDING', 'APPROVED', 'DECLINED']) {
    const row = { id: 'submission', salonId: 'salon', salon: 'Test', status: 'APPROVED', acquisition: { founderStatus, onboardingStage: 'WAITING' } }
    const Quality = component('pages/quality/Quality.jsx', 'Quality', {
      useAuth: () => ({ user: { id: 'checker', role: 'QUALITY_CHECKER' }, hasPermission: () => true }),
      useQuality: () => ({}), useEffect() {}, useRef: () => ({ current: false }),
      useState: (initial) => [Array.isArray(initial) ? [row] : initial?.total === 0 ? { total: 1, totalPages: 1,
        onboardingStages: [{ value: 'WAITING', label: 'Waiting' }, { value: 'KYC_PENDING', label: 'KYC Pending' }] } : initial === true ? false : initial, () => {}],
      Table, Pagination: () => null, SearchableSelect: ({ children, ...props }) => React.createElement('select', props, children),
      approvalStatusLabel, formatDateTime: () => '',
    })
    const html = renderToStaticMarkup(React.createElement(Quality))
    assert.doesNotMatch(html, /Reviewed by|>Reviewed</)
    assert.equal(html.includes('Onboarding stage for Test'), founderStatus === 'APPROVED')
    assert.match(html, new RegExp(founderStatus === 'APPROVED' ? 'Approved by Founder' : founderStatus === 'PENDING' ? 'Awaiting Founder' : 'Stopped'))
  }
})
