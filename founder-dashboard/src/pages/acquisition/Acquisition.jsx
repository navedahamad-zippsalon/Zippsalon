import StatusBadge from '../../component/StatusBadge'
import DataChart from '../../component/DataChart'
import { useEffect, useRef, useState } from 'react'
import Section from '../../component/Section'
import Select from '../../component/Select'
import MetricGrid from '../../component/MetricGrid'
import Table from '../../component/Table'
import { getErrorMessage } from '../../utils/apiErrors'
import { useAcquisition } from '../../context API/AcquisitionContext'
import confirmAction from '../../component/confirmAction'
import toast from 'react-hot-toast'
import AcquisitionDetails from './AcquisitionDetails'

// Display onboarding metrics, stage counts, time targets, and the filtered salon list.
// This page owns filters and screen state; useAcquisition supplies the API functions.
function Acquisition() {
  const { getAcquisition, decideAcquisition } = useAcquisition()
  const [filters, setFilters] = useState({ stage: '', status: '', city: '', page: 1 })
  const [data, setData] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  // Track the salon being saved so the action can display progress and ignore another save.
  const [saving, setSaving] = useState('')
  const savingRef = useRef(false)
  const [selectedId, setSelectedId] = useState(null)
  const [declining, setDeclining] = useState(null)
  const [reason, setReason] = useState('')
  const declineDialog = useRef(null)

  useEffect(() => {
    if (declining) declineDialog.current?.showModal()
    else declineDialog.current?.close()
  }, [declining])

  // Load on entry and whenever the filters or refresh counter change.
  // Cancel the previous load during cleanup so an older response cannot replace newer results.
  useEffect(() => {
    const controller = new AbortController()
    // Show loading feedback, request the sections, and update state only while this load is active.
    async function load() {
      setLoading(true)
      setError('')
      try {
        const result = await getAcquisition({ ...filters, refresh: revision > 0 }, controller.signal)
        if (!controller.signal.aborted) setData(result)
      } catch (failure) {
        if (!controller.signal.aborted) setError(getErrorMessage(failure))
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    load()
    return () => controller.abort()
  }, [filters, revision, getAcquisition])

  // Incrementing this counter reruns the effect and requests a backend cache refresh.
  function refresh() { setRevision((value) => value + 1) }
  
  // Founder approval returns the salon to QC; it does not make the salon live.
  async function handleApprove(row) {
    if (saving || !await confirmAction({ title: 'Approve acquisition?', text: `Return ${row.name} to QC for onboarding?`, confirmText: 'Approve' })) return
    await saveDecision(row, 'approve')
  }

  async function saveDecision(row, decision) {
    if (savingRef.current) return
    if (decision === 'decline' && (!reason.trim() || reason.trim().length > 2000)) { toast.error('Enter a decline reason of up to 2000 characters.'); return }
    savingRef.current = true
    setSaving(row.salonId)
    try {
      await decideAcquisition(row.salonId, decision, decision === 'decline' ? reason.trim() : undefined)
      setDeclining(null)
      setReason('')
      toast.success(decision === 'approve' ? 'Approved. QC can now manage onboarding.' : 'Acquisition declined. Workflow stopped.')
      refresh()
    } catch (failure) {
      toast.error(getErrorMessage(failure))
      if (failure.response?.status === 409) { setDeclining(null); refresh() }
    }
    finally { savingRef.current = false; setSaving('') }
  }

  // Render the controls, overview, and detailed sections from the latest state.
  // Each Section handles its own API error and retry; shared charts and tables display its data.
  return (
    <>
      <div className="founder-page-head">
        <div><h1 className="founder-page-heading">Salon Acquisition</h1>
          <p className="founder-page-description">Onboarding progress, stage delays, and quality checks.</p></div>
        <div className="founder-filters">
          <button type="button" onClick={refresh} disabled={loading}>{loading ? 'Refreshing...' : 'Refresh'}</button>
        </div>
      </div>
      {error && <p role="alert" className="section-error">{error}</p>}
      
      <Section title="Acquisition overview" result={data.kpis} loading={loading} onRetry={refresh}><MetricGrid items={data.kpis?.data} /></Section>
      <div className="founder-section-grid">
        <Section title="Onboarding stages" result={data.funnel} loading={loading} onRetry={refresh}>
          <DataChart title="Onboarding stages" horizontal categoryLabel="Stage" series={[{ key: 'count', align: 'right', label: 'Salons' }]} rowKey="key" rows={data.funnel?.data?.stages || []} columns={[{ key: 'label', label: 'Stage' }, { key: 'count', align: 'right', label: 'Salons' }]} />
        </Section>
        <Section title="Onboarding time versus SLA" result={data.onboarding} loading={loading} onRetry={refresh}>
          <DataChart title="Onboarding time versus SLA" horizontal unit="days" categoryLabel="Stage" series={[{ key: 'avgDays', align: 'right', label: 'Average days' }, { key: 'targetSla', align: 'right', label: 'SLA days' }]} rowKey="key" rows={data.onboarding?.data?.stages || []} columns={[
            { key: 'label', label: 'Stage' }, { key: 'avgDays', align: 'right', label: 'Average days' }, { key: 'targetSla', align: 'right', label: 'SLA days' },
          ]} />
        </Section>
      </div>
      <Section title="Salon pipeline" result={data.salons} loading={loading} onRetry={refresh}>
        {/* These filters apply only to the pipeline table. Changing either returns to page 1. */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div>
            <p className="text-xs font-semibold text-slate-700">Pipeline filters</p>
            <p className="mt-1 text-xs text-slate-500">Filter the salon list below.</p>
          </div>
          <div className="founder-filters" role="group" aria-label="Pipeline filters">
            <Select
              aria-label="Onboarding stage"
              value={filters.stage}
              onChange={(value) => setFilters({ ...filters, stage: value, page: 1 })}
            >
              <option value="">All stages</option>
              <option value="WAITING">Waiting</option>
              <option value="KYC_PENDING">KYC pending</option>
              <option value="AGREEMENT_PENDING">Agreement pending</option>
              <option value="QC_PENDING">Final verification</option>
              <option value="GO_LIVE">Go live pending</option>
              <option value="LIVE">Live</option>
            </Select>
            <Select
              aria-label="Onboarding status"
              value={filters.status}
              onChange={(value) => setFilters({ ...filters, status: value, page: 1 })}
            >
              <option value="">All statuses</option>
              <option value="on_track">On track</option>
              <option value="delayed">Delayed</option>
            </Select>
          </div>
        </div>
        <Table label="Salon pipeline" rowKey="salonId" rows={data.salons?.data || []} refreshing={loading && Boolean(data.salons)} pagination={{
          page: filters.page,
          pages: Math.max(1, Math.ceil((data.salons?.meta?.total || 0) / 20)),
          total: data.salons?.meta?.total || 0,
          loading: loading || Boolean(saving),
          onPageChange: (page) => setFilters({ ...filters, page }),
        }} columns={[
          { key: 'name', label: 'Salon', rowHeader: true, render: (row) => row.submissionId ? <button type="button" onClick={() => setSelectedId(row.submissionId)}>{row.name}</button> : row.name }, { key: 'city', label: 'City' }, { key: 'stage', label: 'Stage', render: (row) => <StatusBadge value={row.stage} /> },
          { key: 'daysInStage', align: 'right', label: 'Days in stage' }, { key: 'owner', label: 'Owner' }, { key: 'status', label: 'Status', render: (row) => <StatusBadge value={row.status} /> },
          { key: 'qc', label: 'Quality check', render: (row) => row.founderStatus === 'PENDING'
            ? <div className="flex flex-wrap gap-2"><button type="button" disabled={Boolean(saving) || loading} onClick={() => handleApprove(row)}>Approve</button>
              <button type="button" disabled={Boolean(saving) || loading} onClick={() => { setDeclining(row); setReason('') }}>Decline</button></div>
            : <span title={row.founderReason || ''}>{row.founderStatus === 'APPROVED' ? 'Approved by Founder' : row.founderStatus === 'DECLINED' ? 'Declined — Stopped' : '—'}</span> },
        ]} />
        {selectedId && <AcquisitionDetails id={selectedId} onClose={() => setSelectedId(null)} />}
      </Section>
      <dialog ref={declineDialog} className="calendar-dialog" aria-labelledby="acquisition-decline-title" onCancel={(event) => { event.preventDefault(); if (!saving) setDeclining(null) }}>
        <form onSubmit={(event) => { event.preventDefault(); saveDecision(declining, 'decline') }}>
          <h2 id="acquisition-decline-title">Decline {declining?.name}</h2>
          <p>This stops the acquisition. The executive's lead remains locked.</p>
          <label>Reason<textarea className="w-full rounded border p-3" rows={4} maxLength={2000} value={reason} disabled={Boolean(saving)} onChange={(event) => setReason(event.target.value)} /></label>
          <div className="flex gap-3"><button type="button" disabled={Boolean(saving)} onClick={() => setDeclining(null)}>Cancel</button><button type="submit" disabled={Boolean(saving)}>{saving ? 'Saving...' : 'Decline'}</button></div>
        </form>
      </dialog>
    </>
  )
}
export default Acquisition
