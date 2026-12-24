import ButtonContent from '../../component/ButtonContent'
import { searchSchema } from '../../validation/formSchemas'
import { formatDate } from '../../utils/formatDate'
import toast from 'react-hot-toast'
import { FiEdit2, FiTrash2 } from 'react-icons/fi'

import SearchableSelect from '../../component/SearchableSelect'
import PermissionGate from '../../component/PermissionGate'
import confirmAction from '../../component/confirmAction'
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useAuth } from '../../context API/AuthContext'
import { useProposals } from '../../context API/ProposalContext'
import Table from '../../component/Table'
import Pagination from '../../component/Pagination'
import ProposalFormModal from './ProposalFormModal'
import ProposalDetails from './ProposalDetails'
import ProposalStats from './ProposalStats'
import { formatMoney, getProposalStatusOptions, proposalErrorMessage, proposalStatuses } from './proposalHelpers'
import './Proposals.css'

// Own list state and user actions; the shared table only renders supplied columns.
function Proposals() {
  const listRequest = useRef(null)
  const [searchParams, setSearchParams] = useSearchParams()
  const { hasPermission } = useAuth()
  const { getProposals, getProposalLeads, removeProposal, updateProposal, savingIds, setSavingIds } = useProposals()
  const canRead = hasPermission('proposals.read')
  const canReadLeads = hasPermission('leads.read')
  const [records, setRecords] = useState([])
  const [loading, setLoading] = useState(true)
  const [hasLoaded, setHasLoaded] = useState(false)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [page, setPage] = useState(1)
  const [paging, setPaging] = useState({ total: 0, pages: 1 })
  const [status, setStatus] = useState('')
  const [leadId, setLeadId] = useState('')
  const [leads, setLeads] = useState([])
  const [leadsError, setLeadsError] = useState('')
  const [leadRetry, setLeadRetry] = useState(0)
  const [refreshCount, setRefreshCount] = useState(0)
  const [popup, setPopup] = useState(null)
  const linkedProposalId = searchParams.get('proposalId')
  const displayedPopup = popup || (linkedProposalId ? { type: 'details', id: linkedProposalId } : null)
  const [statsVersion, setStatsVersion] = useState(0)
  const [summaryRange, setSummaryRange] = useState('all')

  // An overlapping older read must not overwrite a completed save.
  function cancelOldRead() {
    listRequest.current?.abort()
    listRequest.current = null
    setLoading(false)
    setRefreshCount((count) => count + 1)
  }

  useEffect(() => {
    if (!canRead) return
    const controller = new AbortController()
    listRequest.current = controller
    async function loadList() {
      setLoading(true)
      setError('')
      try {
        const result = await getProposals({ page, limit: 10, q: searchQuery || undefined, status: status || undefined, leadId: leadId || undefined }, controller.signal)
        if (controller.signal.aborted) return
        const pages = Math.max(1, Number(result.pages) || 1)
        if (page > pages) { setPage(pages); return }
        setRecords(result.records)
        setHasLoaded(true)
        setPaging({ total: Number(result.total) || 0, pages })
      } catch (error) {
        if (!controller.signal.aborted) {
          const text = await proposalErrorMessage(error, 'Unable to load proposals.')
          if (!controller.signal.aborted) { setError(text)
                                          toast.error(text, { id: 'Proposals-setError' }) }
        }
      } finally {
        if (listRequest.current === controller) listRequest.current = null
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    loadList()
    return () => controller.abort()
  }, [canRead, getProposals, page, searchQuery, status, leadId, refreshCount])

  useEffect(() => {
    if (!canRead || !canReadLeads) return
    const controller = new AbortController()
    async function loadLeadFilter() {
      setLeadsError('')
      try {
        const options = await getProposalLeads(controller.signal)
        if (!controller.signal.aborted) setLeads(options)
      } catch (error) {
        if (!controller.signal.aborted) {
          const text = await proposalErrorMessage(error, 'Unable to load salon filter.')
          if (!controller.signal.aborted) { setLeadsError(text)
                                          toast.error(text, { id: 'Proposals-setLeadsError' }) }
        }
      }
    }
    loadLeadFilter()
    return () => controller.abort()
  }, [canRead, canReadLeads, getProposalLeads, leadRetry])

  function refreshList() {
    setRefreshCount((count) => count + 1)
  }

  // Keep the saved row visible while the backend recalculates matches and totals.
  function applySaved(saved) {
    cancelOldRead()
    setRecords((current) => current.map((item) => item.id === saved.id ? { ...item, ...saved } : item))
    setStatsVersion((count) => count + 1)
  }

  function handleSaved(saved) {
    applySaved(saved)
    toast.success('Proposal draft saved.')
  }

  // Submit the typed text and start the backend search from page 1.
  function handleSearch(event) {
    event.preventDefault()
    const validation = searchSchema.safeParse(search)
    if (!validation.success) {
      toast.error(validation.error.issues[0].message)
      return
    }
    setSearchQuery(validation.data)
    setPage(1)
    refreshList()
  }

  function openPopup(type, id = null) {

    setPopup({ type, id })
  }

  // Remove the notification link when closing so it does not reopen the popup.
  function closePopup() {
    setPopup(null)
    if (searchParams.has('proposalId')) {
      const nextParams = new URLSearchParams(searchParams)
      nextParams.delete('proposalId')
      setSearchParams(nextParams, { replace: true })
    }
  }

  async function deleteDraft(proposal) {
    if (savingIds.includes(proposal.id) || proposal.status !== 'DRAFT' || !hasPermission('proposals.delete')) return
    if (!await confirmAction({ title: 'Delete draft proposal?', text: 'This draft proposal will be deleted.' })) return
    if (savingIds.includes(proposal.id)) return
    // The extra key tells the UI which control should show its spinner.
    const actionKey = `delete:${proposal.id}`
    setSavingIds((current) => [...current, proposal.id, actionKey])

    try {
      await removeProposal(proposal.id)
      cancelOldRead()
      setRecords((current) => current.filter((record) => record.id !== proposal.id))
      setStatsVersion((count) => count + 1)
      toast.success('Draft proposal deleted.')
    } catch (error) {
      toast.error(await proposalErrorMessage(error, 'Unable to delete draft proposal.'))
    } finally {
      setSavingIds((current) => current.filter((id) => id !== proposal.id && id !== actionKey))
    }
  }

  // Save immediately; keep the saved selection if the backend rejects the transition.
  async function changeStatus(proposal, nextStatus) {
    if (!hasPermission('proposals.update') || savingIds.includes(proposal.id) ||
      proposal.status === 'SIGNED' || nextStatus === 'SIGNED' || nextStatus === proposal.status) return
    if (!getProposalStatusOptions(proposal.status).includes(nextStatus)) return
    // The extra key tells the UI which control should show its spinner.
    const actionKey = `status:${proposal.id}`
    setSavingIds((current) => [...current, proposal.id, actionKey])

    try {
      const result = await updateProposal(proposal.id, { status: nextStatus })
      const saved = { ...proposal, status: nextStatus, ...result }
      applySaved(saved)
      toast.success('Proposal status updated.')
    } catch (error) {
      toast.error(await proposalErrorMessage(error, 'Unable to update proposal status.'))
    } finally {
      setSavingIds((current) => current.filter((id) => id !== proposal.id && id !== actionKey))
    }
  }

  const columns = [
    { key: 'lead', label: 'Lead / Salon', render: (proposal) => proposal.lead?.salon || 'Not available' },
    { key: 'plan', label: 'Plan', render: (proposal) => proposal.plan?.label || 'No plan selected' },
    { key: 'amount', label: 'Amount', render: (proposal) => formatMoney(proposal.amount) },
    { key: 'discount', label: 'Discount', render: (proposal) => proposal.discount ?? 0 },
    { key: 'validTill', label: 'Valid Until', render: (proposal) => formatDate(proposal.validTill, 'Not set') },
    {
      key: 'status', label: 'Status', render: (proposal) => (
        <PermissionGate permission="proposals.update" fallback={<span>{proposal.status}</span>}>
        <SearchableSelect
          aria-label={`Status for ${proposal.lead?.salon || 'proposal'}`}
          loading={savingIds.includes(`status:${proposal.id}`)} value={proposal.status}
          disabled={!hasPermission('proposals.update') || savingIds.includes(proposal.id) || proposal.status === 'SIGNED'}
          onChange={(event) => changeStatus(proposal, event.target.value)}
        >
          {getProposalStatusOptions(proposal.status).map((value) => (
            <option key={value} value={value}>{value}</option>
          ))}
        </SearchableSelect>
        </PermissionGate>
      ),
    },
    {
      key: 'actions', label: 'Actions', render: (proposal) => (
        <div className="proposal-row-actions">
          <button type="button" className="proposal-button" onClick={() => openPopup('details', proposal.id)}>View</button>
          {hasPermission('proposals.update') && <span title={proposal.status !== 'DRAFT' ? 'Only draft proposals can be edited.' : undefined}>
            <button
              type="button"
              className="proposal-button ui-action-edit"
              disabled={proposal.status !== 'DRAFT'}
              aria-label={proposal.status !== 'DRAFT' ? 'Edit unavailable: only draft proposals can be edited' : 'Edit proposal'}
              onClick={() => openPopup('form', proposal.id)}
            ><FiEdit2 className="action-icon" aria-hidden="true" />Edit</button>
          </span>}
          {proposal.status === 'DRAFT' && hasPermission('proposals.delete') && <button type="button" className="proposal-button ui-action-delete" disabled={savingIds.includes(proposal.id)} onClick={() => deleteDraft(proposal)}><FiTrash2 className="action-icon" aria-hidden="true" /><ButtonContent loading={savingIds.includes(`delete:${proposal.id}`)} label="Deleting proposal">Delete</ButtonContent></button>}
        </div>
      ),
    },
  ]

  if (!canRead) return <p className="proposals-page">You do not have permission to view proposals.</p>

  return (
    <section className="proposals-page">
      <header className="proposals-header">
        <div><h1>Proposals</h1><p>Create proposals, send documents and collect signatures.</p></div>
      </header>
      <div className="proposals-heading-controls">
        <label className="proposal-range">Summary period
          <SearchableSelect value={summaryRange} onChange={(event) => setSummaryRange(event.target.value)}>
            <option value="all">All time</option><option value="today">Today</option>
            <option value="week">This week</option><option value="month">This month</option>
          </SearchableSelect>
        </label>
        {hasPermission('proposals.create') && <button type="button" className="proposal-primary" onClick={() => openPopup('form')}>+ New Proposal</button>}
      </div>
      <ProposalStats refreshCount={statsVersion} range={summaryRange} />

      <section className="proposals-panel" aria-label="Proposal list">
        <form className="proposals-toolbar" onSubmit={handleSearch}>
          <input type="search" aria-label="Search proposals" placeholder="Search proposals..."
            value={search} onChange={(event) => setSearch(event.target.value)} />
          <button type="submit" className="proposal-button">Search</button>
          <SearchableSelect aria-label="Filter proposals by status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }}>
            <option value="">All statuses</option>{proposalStatuses.map((value) => <option key={value} value={value}>{value}</option>)}
          </SearchableSelect>
          {canReadLeads && <SearchableSelect aria-label="Filter proposals by salon" value={leadId} onChange={(event) => { setLeadId(event.target.value); setPage(1) }}>
            <option value="">All salons</option>{leads.map((lead) => <option key={lead.id} value={lead.id}>{lead.salon}</option>)}
          </SearchableSelect>}
          <button type="button" className="proposal-button" onClick={() => { setSearch(''); setSearchQuery(''); setStatus(''); setLeadId(''); setPage(1) }}>Reset</button>
        </form>
        {leadsError && <div className="proposal-error" role="alert">{leadsError} <button type="button" className="proposal-button" onClick={() => setLeadRetry((count) => count + 1)}>Retry salon list</button></div>}
        <Table columns={columns} rows={records} loading={loading && !hasLoaded} refreshing={loading && hasLoaded} error={error} onRetry={refreshList}
          emptyMessage="No proposals found." loadingLabel="Loading proposals" label="Proposals" minWidth={1000} />
        {hasLoaded && <Pagination page={page} pages={paging.pages} total={paging.total} loading={loading || Boolean(error)} onPageChange={setPage} />}
      </section>
      {displayedPopup?.type === 'form' && <ProposalFormModal key={displayedPopup.id || 'create'} proposalId={displayedPopup.id}
        onClose={closePopup} onSaved={handleSaved} />}
      {displayedPopup?.type === 'details' && <ProposalDetails key={displayedPopup.id} proposalId={displayedPopup.id}
        onClose={closePopup} onChanged={applySaved} />}

    </section>
  )
}

export default Proposals
