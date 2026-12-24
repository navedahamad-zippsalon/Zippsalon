import ButtonContent from '../../component/ButtonContent'
import { DISCOUNT_LIMITS, getDiscountPercent } from '../../utils/hierarchy'
import { proposalSchema } from '../../validation/formSchemas'
import toast from 'react-hot-toast'

import SearchableSelect from '../../component/SearchableSelect'
import PermissionGate from '../../component/PermissionGate'
import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../../context API/AuthContext'
import { useProposals } from '../../context API/ProposalContext'
import Modal from '../../component/Modal'
import LoadingSkeleton from '../../component/LoadingSkeleton'
import { proposalErrorMessage } from './proposalHelpers'

// One form creates a proposal or edits the full record of an existing draft.
function ProposalFormModal({ proposalId, onClose, onSaved }) {
  const formRef = useRef(null)
  const { user, hasPermission } = useAuth()
  const { getProposal, getProposalLeads, getProposalPlans, createProposal, updateProposal, savingIds, setSavingIds } = useProposals()
  const editing = Boolean(proposalId)
  const canSave = hasPermission(editing ? 'proposals.update' : 'proposals.create')
  const canReadLeads = hasPermission('leads.read')
  const canReadPlans = hasPermission('masters.read')
  const [form, setForm] = useState({ leadId: '', planId: '', amount: '', discount: '0', validTill: '', terms: '' })
  const discountLimit = DISCOUNT_LIMITS[user?.role] ?? 0
  const discountPercent = getDiscountPercent(form.amount, form.discount)
  const exceedsDiscountLimit = discountPercent > discountLimit + 0.000001
  const [record, setRecord] = useState(null)
  const [leads, setLeads] = useState([])
  const [plans, setPlans] = useState([])
  const [loading, setLoading] = useState(true)
  const [ready, setReady] = useState(false)
  const [saving, setSaving] = useState(false)
  const [loadError, setLoadError] = useState('')

  const [retry, setRetry] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    async function loadForm() {
      setLoading(true)
      setReady(false)
      setLoadError('')
      try {
        if (!editing && !canReadLeads) throw new Error('Lead selection requires leads.read permission.')
        const [leadOptions, planOptions, proposal] = await Promise.all([
          canReadLeads ? getProposalLeads(controller.signal) : Promise.resolve([]),
          canReadPlans ? getProposalPlans(controller.signal) : Promise.resolve([]),
          editing ? getProposal(proposalId, controller.signal) : Promise.resolve(null),
        ])
        if (controller.signal.aborted) return
        if (proposal && proposal.status !== 'DRAFT') throw new Error('Only draft proposals can be edited.')
        setLeads(leadOptions)
        setPlans(planOptions)
        setRecord(proposal)
        if (proposal) {
          setForm({
            leadId: proposal.leadId || proposal.lead?.id || '',
            planId: proposal.planId || proposal.plan?.id || '',
            amount: proposal.amount ?? '', discount: proposal.discount ?? '0',
            validTill: proposal.validTill?.slice(0, 10) || '', terms: proposal.terms || '',
          })
        }
        setReady(true)
      } catch (error) {
        if (!controller.signal.aborted) {
          const message = await proposalErrorMessage(error, 'Unable to load the proposal form.')
          if (!controller.signal.aborted) { setLoadError(message)
                                          toast.error(message, { id: 'ProposalFormModal-setLoadError' }) }
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    loadForm()
    return () => controller.abort()
  }, [editing, proposalId, canReadLeads, canReadPlans, getProposal, getProposalLeads, getProposalPlans, retry])

  function changeField(event) {
    const { name, value } = event.target
    setForm((current) => ({ ...current, [name]: value }))
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (!canSave || saving || savingIds.includes(proposalId || 'create') || !ready) return

    const validation = proposalSchema.safeParse(form)
    if (!validation.success) {
      toast.error(validation.error.issues[0].message)
      return
    }
    if (exceedsDiscountLimit) {
      toast.error(`Your discount limit is ${discountLimit}%. Ask a manager to handle a larger discount.`)
      return
    }
    const { amount, discount, validTill, terms } = validation.data
    const values = { amount, discount, validTill: validTill || null, terms: terms || null }
    // A proposal keeps its original salon when editing.
    if (!editing) values.leadId = form.leadId
    if (canReadPlans) values.planId = form.planId || null
    const key = proposalId || 'create'
    if (savingIds.includes(key)) return
    setSavingIds((current) => [...current, key])
    setSaving(true)
    try {
      const result = editing ? await updateProposal(proposalId, values) : await createProposal(values)
      const saved = { ...record, id: proposalId, status: record?.status || 'DRAFT', ...values,
        lead: editing ? record?.lead : leads.find((lead) => lead.id === form.leadId),
        plan: form.planId ? plans.find((plan) => plan.id === form.planId) || record?.plan : null,
        ...result }
      if (!saved.id) throw new Error('The server did not return the saved proposal ID.')
      onSaved(saved, !editing)
      if (formRef.current) onClose()
    } catch (error) {
      toast.error(await proposalErrorMessage(error, 'Unable to save proposal.'))
    } finally {
      setSavingIds((current) => current.filter((id) => id !== key))
      setSaving(false)
    }
  }

  return (
    <Modal title={editing ? 'Edit Draft Proposal' : 'New Proposal'} onClose={onClose} >
      {loading && <LoadingSkeleton variant="form" label="Loading proposal form" />}
      {!loading && loadError && <div className="proposal-error" role="alert">
        <p>{loadError}</p><button type="button" className="proposal-button" onClick={() => setRetry((count) => count + 1)}>Retry</button>
      </div>}
      {!loading && ready && <form noValidate ref={formRef} onSubmit={handleSubmit}>

        <p>Your discount limit: {discountLimit}%. Current discount: {discountPercent.toFixed(2)}%.</p>
        {exceedsDiscountLimit && <p role="alert">This discount exceeds your limit. A manager with sufficient authority must handle it.</p>}
        <fieldset className="proposal-fields" disabled={!canSave}>
          <label>Lead / Salon *
            <SearchableSelect name="leadId" value={form.leadId} onChange={changeField} disabled={editing || !canReadLeads} >
              <option value="">Choose a salon</option>
              {form.leadId && !leads.some((lead) => lead.id === form.leadId) && <option value={form.leadId}>{record?.lead?.salon || 'Current salon'}</option>}
              {leads.map((lead) => <option key={lead.id} value={lead.id}>{lead.salon}</option>)}
            </SearchableSelect>
          </label>
          <PermissionGate permission="masters.read"><label>Plan
            <SearchableSelect name="planId" value={form.planId} onChange={changeField} disabled={!canReadPlans}>
              <option value="">No plan selected</option>
              {form.planId && !plans.some((plan) => plan.id === form.planId) && <option value={form.planId}>{record?.plan?.label || 'Current plan'}</option>}
              {plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.label}</option>)}
            </SearchableSelect>
          </label></PermissionGate>
          <div className="proposal-form-row">
            <label>Amount *<input type="number" name="amount" value={form.amount} onChange={changeField} /></label>
            <label>Discount<input type="number" name="discount" value={form.discount} onChange={changeField} /></label>
          </div>
          <label>Valid until<input type="date" name="validTill" value={form.validTill} onChange={changeField} /></label>
          <label>Terms<textarea name="terms" rows={4} value={form.terms} onChange={changeField} /></label>
        </fieldset>
        <footer className="proposal-form-actions">
          <button type="button" className="proposal-button" onClick={onClose}>Cancel</button>
          <button type="submit" className="proposal-primary" disabled={saving || savingIds.includes(proposalId || 'create') || !canSave} aria-busy={Boolean(saving)}><ButtonContent loading={saving} label="Saving">Save Draft</ButtonContent></button>
        </footer>
      </form>}
    </Modal>
  )
}

export default ProposalFormModal
