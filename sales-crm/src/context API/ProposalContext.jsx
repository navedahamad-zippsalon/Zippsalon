import { createContext, useContext, useState } from 'react'
import api from '../Api/api'

const ProposalContext = createContext(null)

// Keep the backend's top-level pagination beside the returned records.
async function getProposals(filters, signal) {
  const response = await api.get('/api/proposals', { params: filters, signal })
  const body = response.data
  if (!Array.isArray(body?.data)) throw new Error('The proposals response does not contain a list.')

  return {
    records: body.data,
    total: Number(body.meta?.total ?? body.total) || 0,
    pages: Math.max(1, Number(body.meta?.totalPages ?? body.pages) || 1),
  }
}

// Read one complete proposal before displaying or editing it.
async function getProposal(id, signal) {
  const response = await api.get(`/api/proposals/${id}`, { signal })
  if (!response.data?.data?.id) throw new Error('Unable to read proposal details.')
  return response.data.data
}

// Load summary values directly from the proposals API.
async function getProposalStats(range, signal) {
  const response = await api.get('/api/proposals/stats', {
    // Use a fresh URL so a reload after saving does not reuse cached totals.
    params: { range, _refresh: Date.now() },
    signal,
  })
  // This endpoint returns the KPI values directly in the response body.
  return response.data
}

// Load all accessible active leads for the proposal form and list filter.
async function getProposalLeads(signal) {
  let records = []
  let page = 1
  let pages = 1
  while (page <= pages) {
    const response = await api.get('/api/leads', {
      params: { page, limit: 100, status: 'ACTIVE' }, signal,
    })
    if (!Array.isArray(response.data?.data)) throw new Error('Unable to load salon options.')
    records = records.concat(response.data.data)
    pages = response.data.meta?.totalPages || 1
    page += 1
  }
  return records
}

// Read the plan labels managed in Masters.
async function getProposalPlans(signal) {
  const response = await api.get('/api/masters/plans', { signal })
  if (!Array.isArray(response.data?.data)) throw new Error('Unable to load plan options.')
  return response.data.data
}

async function createProposal(values) {
  const response = await api.post('/api/proposals', values)
  return response.data.data
}

async function updateProposal(id, values) {
  const response = await api.put(`/api/proposals/${id}`, values)
  return response.data.data
}

async function sendProposal(id, channel) {
  const response = await api.post(`/api/proposals/${id}/send`, { channel })
  // Keep the proposal in data and the WhatsApp link beside it.
  return response.data
}

async function getProposalPdf(id) {
  const response = await api.get(`/api/proposals/${id}/pdf`, { responseType: 'blob' })
  return response.data
}

async function signProposal(id, values) {
  const response = await api.post(`/api/proposals/${id}/sign`, values)
  return response.data.data
}

async function removeProposal(id) {
  await api.delete(`/api/proposals/${id}`)
}

// Share request functions; pages and forms own their display state.
export function ProposalProvider({ children }) {
  const [savingIds, setSavingIds] = useState([])
  const value = {
    getProposals, getProposal, getProposalStats, getProposalLeads, getProposalPlans,
    savingIds, setSavingIds, createProposal, updateProposal, sendProposal, getProposalPdf, signProposal, removeProposal,
  }
  return <ProposalContext.Provider value={value}>{children}</ProposalContext.Provider>
}

// Keep the hook next to its provider, matching the project's context pattern.
// eslint-disable-next-line react-refresh/only-export-components
export function useProposals() {
  const context = useContext(ProposalContext)
  if (!context) throw new Error('useProposals must be used inside a ProposalProvider')
  return context
}
