import ButtonContent from '../../component/ButtonContent'
import { useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { useAuth } from '../../context API/AuthContext'
import { useQuality } from '../../context API/QualityContext'
import { ReadOnlyLeadProvider } from '../../context API/LeadContext'
import LeadDetails from '../Leads/LeadDetails'
import Table from '../../component/Table'
import Pagination from '../../component/Pagination'
import Modal from '../../component/Modal'
import LoadingSkeleton from '../../component/LoadingSkeleton'
import SearchableSelect from '../../component/SearchableSelect'
import confirmAction from '../../component/confirmAction'
import { formatDateTime } from '../../utils/formatDate'
import { getApiErrorMessage } from '../../utils/apiErrors'
import { approvalStatusLabel } from '../../utils/qc'
import { noteSchema } from '../../validation/formSchemas'
import './Quality.css'

function Quality() {
  const { user, hasPermission } = useAuth()
  const { getSubmissions, getSubmission, decideSubmission, changeOnboardingStage } = useQuality()
  const [filters, setFilters] = useState({ page: 1, status: 'ALL', q: '' })
  const [search, setSearch] = useState('')
  const [rows, setRows] = useState([])
  const [meta, setMeta] = useState({ total: 0, totalPages: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [selectedId, setSelectedId] = useState(null)
  const [selected, setSelected] = useState(null)
  const [detailError, setDetailError] = useState('')
  const [detailRetry, setDetailRetry] = useState(0)
  const [declining, setDeclining] = useState(null)
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState('')
  const savingRef = useRef(false)

  // Load one server page. Cancel old reads when filters change or the page closes.
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      setLoading(true)
      setError('')
      try {
        const result = await getSubmissions(filters, controller.signal)
        if (!controller.signal.aborted) {
          setRows(result.data)
          setMeta(result.meta)
          const lastPage = Math.max(1, result.meta.totalPages)
          if (filters.page > lastPage) setFilters((current) => ({ ...current, page: lastPage }))
        }
      } catch (failure) {
        if (!controller.signal.aborted) setError(getApiErrorMessage(failure, 'Unable to load the Quality queue.'))
      } finally { if (!controller.signal.aborted) setLoading(false) }
    }
    load()
    return () => controller.abort()
  }, [filters, revision, getSubmissions])

  useEffect(() => {
    if (!selectedId) return
    const controller = new AbortController()
    async function load() {
      setSelected(null)
      setDetailError('')
      try {
        const result = await getSubmission(selectedId, controller.signal)
        if (!controller.signal.aborted) setSelected(result)
      } catch (failure) {
        if (!controller.signal.aborted) setDetailError(getApiErrorMessage(failure, 'Unable to open the submission.'))
      }
    }
    load()
    return () => controller.abort()
  }, [selectedId, detailRetry, getSubmission])

  function canDecide(row, permission) {
    return row.status === 'PENDING' && row.submittedById !== user?.id && row.salesExecId !== user?.id && hasPermission(permission)
  }

  // Keep a single save in flight and leave failed decisions available for retry.
  async function saveDecision(row, decision, declineReason) {
    if (savingRef.current || !canDecide(row, decision === 'approve' ? 'qc.approve' : 'qc.decline')) return
    if (decision === 'decline') {
      const checked = noteSchema.safeParse({ text: declineReason })
      if (!checked.success || checked.data.text.length > 2000) {
        toast.error('Enter a plain-text decline reason of up to 2000 characters.')
        return
      }
      declineReason = checked.data.text
    }
    savingRef.current = true
    setSaving(row.id)
    try {
      await decideSubmission(row.id, decision, declineReason)
      setDeclining(null)
      setReason('')
      setRevision((value) => value + 1)
      toast.success(decision === 'approve' ? 'Lead approved and sent for Founder review.' : 'Lead declined. Sales can correct and resubmit it.')
    } catch (failure) {
      toast.error(getApiErrorMessage(failure, 'Unable to save the QC decision.'))
      if (failure.response?.status === 409) { setDeclining(null); setRevision((value) => value + 1) }
    } finally { savingRef.current = false; setSaving('') }
  }

  async function approve(row) {
    if (saving || !await confirmAction({ title: 'Send to Founder?', text: `Send ${row.salon} to the Founder for review?`, confirmText: 'Send to Founder' })) return
    await saveDecision(row, 'approve')
  }

  function closeDetails() {
    setSelectedId(null)
    setSelected(null)
  }

  async function saveOnboardingStage(row, stage) {
    if (savingRef.current || !stage) return
    if (!await confirmAction({ title: 'Update onboarding stage?', text: `Move ${row.salon} to the next onboarding stage?`, confirmText: 'Update stage' })) return
    if (savingRef.current) return
    savingRef.current = true
    setSaving(row.id)
    try {
      await changeOnboardingStage(row.salonId, stage, row.acquisition.onboardingStage)
      setRevision((value) => value + 1)
      toast.success(stage === 'LIVE' ? 'Salon is now live.' : 'Onboarding stage updated.')
    } catch (failure) {
      toast.error(getApiErrorMessage(failure, 'Unable to update onboarding.'))
      if (failure.response?.status === 409) setRevision((value) => value + 1)
    } finally { savingRef.current = false; setSaving('') }
  }

  return <main className="leads-page quality-page">
    <div className="quality-heading"><div><h1>Quality</h1><p>Verify sales, send them to Founder, and manage approved salon onboarding.</p></div>
      <button type="button" className="leads-page-button" disabled={loading || Boolean(saving)} onClick={() => setRevision((value) => value + 1)}><ButtonContent loading={loading && rows.length > 0} label="Refreshing submissions">Refresh</ButtonContent></button></div>
    <form className="quality-filters" onSubmit={(event) => { event.preventDefault(); setFilters((current) => ({ ...current, page: 1, q: search.trim() })) }}>
      <label>Search<input value={search} maxLength={150} onChange={(event) => setSearch(event.target.value)} placeholder="Salon, city or salesperson" /></label>
      <label>Status<SearchableSelect value={filters.status} onChange={(event) => setFilters((current) => ({ ...current, page: 1, status: event.target.value }))}>
        <option value="PENDING">QC Pending</option><option value="FOUNDER_PENDING">Awaiting Founder</option><option value="FOUNDER_APPROVED">Approved by Founder</option><option value="FOUNDER_DECLINED">Founder Declined</option><option value="DECLINED">QC Declined</option><option value="ALL">All submissions</option>
      </SearchableSelect></label>
      <button type="submit" className="leads-page-button">Search</button>
      <button type="button" className="leads-page-button" onClick={() => { setSearch(''); setFilters((current) => ({ ...current, page: 1, q: '' })) }}>Clear</button>
    </form>
    <Table label="Quality submissions" rows={rows} loading={loading && rows.length === 0} refreshing={loading && rows.length > 0} error={error} onRetry={() => setRevision((value) => value + 1)} emptyMessage="No submissions match these filters." columns={[
      { key: 'salon', label: 'Salon', render: (row) => <button type="button" className="lead-name-button" onClick={() => { setSelected(null); setSelectedId(row.id) }}>{row.salon}</button> },
      { key: 'city', label: 'City' }, { key: 'salespersonName', label: 'Salesperson' },
      { key: 'submittedAt', label: 'Submitted', render: (row) => formatDateTime(row.submittedAt) },
      { key: 'status', label: 'Approval status', render: (row) => approvalStatusLabel(row) },
      { key: 'onboarding', label: 'Onboarding stage', render: (row) => {
        const stages = meta.onboardingStages || []
        const current = row.acquisition?.onboardingStage
        const index = stages.findIndex((item) => item.value === current)
        const label = stages[index]?.label || 'Not started'
        if (row.acquisition?.founderStatus !== 'APPROVED' || user?.role !== 'QUALITY_CHECKER' || !hasPermission('qc.onboarding') || current === 'LIVE') return label
        return <SearchableSelect loading={saving === row.id} aria-label={`Onboarding stage for ${row.salon}`} value={current} disabled={Boolean(saving) || loading}
          onChange={(event) => saveOnboardingStage(row, event.target.value)}>
          {stages.filter((item, itemIndex) => itemIndex === index || itemIndex === index + 1).map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
        </SearchableSelect>
      } },
      { key: 'reason', label: 'Decline reason', render: (row) => row.acquisition?.founderReason || row.reason || '—' },
      { key: 'actions', label: 'Decision', render: (row) => <div className="quality-actions">
        {canDecide(row, 'qc.approve') && <button type="button" className="leads-page-button" disabled={Boolean(saving) || loading} onClick={() => approve(row)} aria-busy={Boolean(saving === row.id)}><ButtonContent loading={saving === row.id && !declining} label="Sending to Founder">Send to Founder</ButtonContent></button>}
        {canDecide(row, 'qc.decline') && <button type="button" className="leads-page-button" disabled={Boolean(saving) || loading} onClick={() => { setDeclining(row); setReason('') }}>Decline</button>}
        {row.status === 'PENDING' && (row.submittedById === user?.id || row.salesExecId === user?.id) && <span>Independent review required</span>}
      </div> },
    ]} />
    <Pagination page={filters.page} pages={Math.max(1, meta.totalPages)} total={meta.total} loading={loading || Boolean(saving)} onPageChange={(page) => setFilters((current) => ({ ...current, page }))} />
    {selectedId && !selected && <Modal title="QC submission" onClose={closeDetails}>
      {detailError ? <div role="alert"><p>{detailError}</p><button type="button" onClick={() => setDetailRetry((value) => value + 1)}>Retry</button></div> : <LoadingSkeleton variant="form" label="Loading submitted lead" />}
    </Modal>}
    {selected && selectedId && <ReadOnlyLeadProvider snapshot={selected.snapshot}><LeadDetails key={selected.id} leadId={selected.leadId} readOnly onClose={closeDetails} /></ReadOnlyLeadProvider>}
    {declining && <Modal title={`Decline ${declining.salon}`} description="Tell Sales what needs to be corrected." onClose={() => { if (!saving) setDeclining(null) }}>
      <form className="lead-details-form" noValidate onSubmit={(event) => { event.preventDefault(); saveDecision(declining, 'decline', reason) }}>
        <label>Decline reason<textarea value={reason} maxLength={2000} rows={4} onChange={(event) => setReason(event.target.value)} disabled={Boolean(saving)} /></label>
        <div className="quality-actions"><button type="button" className="lead-form-cancel" disabled={Boolean(saving)} onClick={() => setDeclining(null)}>Cancel</button>
          <button type="submit" className="lead-form-save" disabled={Boolean(saving)} aria-busy={Boolean(saving)}><ButtonContent loading={saving} label="Saving">Decline</ButtonContent></button></div>
      </form>
    </Modal>}
  </main>
}
export default Quality
