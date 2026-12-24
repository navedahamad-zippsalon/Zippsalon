import LoadingSection from '../../component/LoadingSection'
import ButtonContent from '../../component/ButtonContent'
import { signProposalSchema } from '../../validation/formSchemas'
import { formatDate } from '../../utils/formatDate'
import toast from 'react-hot-toast'

import SearchableSelect from '../../component/SearchableSelect'
import { useEffect, useState } from 'react'
import { useAuth } from '../../context API/AuthContext'
import { useProposals } from '../../context API/ProposalContext'
import Modal from '../../component/Modal'
import SignatureField from '../../component/SignatureField'
import LoadingSkeleton from '../../component/LoadingSkeleton'
import { downloadProposalPdf, formatMoney, getProposalStatusOptions, proposalErrorMessage } from './proposalHelpers'

// Display the full proposal and keep its document, sending, and signing actions together.
function ProposalDetails({ proposalId, onClose, onChanged }) {
  const { hasPermission } = useAuth()
  const { getProposal, updateProposal, sendProposal, getProposalPdf, signProposal, savingIds, setSavingIds } = useProposals()
  const [proposal, setProposal] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  const [busy, setBusy] = useState([])
  const [reload, setReload] = useState(0)
  const [signerName, setSignerName] = useState('')
  const [signature, setSignature] = useState('')
  const [signatureInvalid, setSignatureInvalid] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    async function loadDetails() {
      setLoading(true)
      setLoadError('')
      try {
        const record = await getProposal(proposalId, controller.signal)
        if (!controller.signal.aborted) setProposal(record)
      } catch (error) {
        if (!controller.signal.aborted) {
          const text = await proposalErrorMessage(error, 'Unable to load proposal.')
          if (!controller.signal.aborted) { setLoadError(text)
                                          toast.error(text, { id: 'ProposalDetails-setLoadError' }) }
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    loadDetails()
    return () => controller.abort()
  }, [proposalId, getProposal, reload])

  // Keep writes scoped to this proposal; downloading remains independent.
  async function runAction(name, action, successMessage, refresh = true) {
    if (loading || busy.includes(name) || (refresh && savingIds.includes(proposalId))) return
    setBusy((current) => [...current, name])
    if (refresh) setSavingIds((current) => [...current, proposalId])

    try {
      const result = await action()
      toast.success(successMessage)
      if (refresh) {
        setSignature('')
        setSignerName('')
        const saved = { ...proposal, ...result }
        setProposal(saved)
        onChanged(saved)
      }
    } catch (error) {
      toast.error(await proposalErrorMessage(error, 'Unable to complete proposal action.'))
    } finally {
      if (refresh) setSavingIds((current) => current.filter((id) => id !== proposalId))
      setBusy((current) => current.filter((id) => id !== name))
    }
  }

  async function handleSend(channel) {
    await runAction(channel, async () => {
      const result = await sendProposal(proposalId, channel)
      if (channel === 'whatsapp') {
        if (!result?.whatsappLink) throw new Error('The server did not return a WhatsApp link.')
        const url = new URL(result.whatsappLink)
        if (url.protocol !== 'https:') throw new Error('The server returned an invalid WhatsApp link.')
        // Open WhatsApp in this tab as soon as the server returns the link.
        window.location.assign(url.href)
      }
      return result.data
    }, channel === 'email' ? 'Proposal sent by email.' : 'Opening WhatsApp...')
  }

  async function handleSign(event) {
    event.preventDefault()
    const validation = signProposalSchema.safeParse({ signerName, signature })
    if (!validation.success) {
      setSignatureInvalid(validation.error.issues.some((issue) => issue.path[0] === 'signature'))
      toast.error(validation.error.issues[0].message)
      return
    }
    await runAction('sign', async () => ({ ...proposal, ...await signProposal(proposalId, { signerName: validation.data.signerName, signatureImage: validation.data.signature }), status: 'SIGNED', signerName: validation.data.signerName }), 'Proposal signed.')
  }

  return (
    <Modal title="Proposal Details" onClose={onClose} >

      <LoadingSection loading={loading && Boolean(proposal)} label="Refreshing proposal">
      {loading && !proposal && <LoadingSkeleton variant="form" label="Loading proposal details" />}
      {!loading && loadError && <div className="proposal-error" role="alert">
        <p>{loadError}</p><button type="button" className="proposal-button" onClick={() => setReload((count) => count + 1)}>Retry</button>
      </div>}
      {proposal && !loadError && <>
        <dl className="proposal-detail-grid">
          <div><dt>Lead / Salon</dt><dd>{proposal.lead?.salon || 'Not available'}</dd></div>
          <div><dt>Plan</dt><dd>{proposal.plan?.label || 'No plan selected'}</dd></div>
          <div><dt>Status</dt><dd>{proposal.status}</dd></div>
          <div><dt>Valid until</dt><dd>{formatDate(proposal.validTill, 'Not set')}</dd></div>
          <div><dt>Amount</dt><dd>{formatMoney(proposal.amount)}</dd></div>
          <div><dt>Discount</dt><dd>{proposal.discount ?? 0}</dd></div>
        </dl>
        <h3>Terms</h3><p className="proposal-terms">{proposal.terms || 'No terms provided.'}</p>
        <div className="proposal-detail-actions">
          <button type="button" className="proposal-button" disabled={loading || busy.includes('pdf')} onClick={() => runAction('pdf', async () => {
            const blob = await getProposalPdf(proposalId)
            downloadProposalPdf(blob, proposalId)
          }, 'PDF download started.', false)} aria-busy={busy.includes('pdf')}><ButtonContent loading={busy.includes('pdf')} label="Preparing PDF">Download PDF</ButtonContent></button>
          {hasPermission('proposals.send') && proposal.status !== 'SIGNED' && <>
            <button type="button" className="proposal-button" disabled={loading || savingIds.includes(proposalId)} onClick={() => handleSend('email')} aria-busy={busy.includes('email')}><ButtonContent loading={busy.includes('email')} label="Sending email">Send Email</ButtonContent></button>
            <button type="button" className="proposal-button" disabled={loading || savingIds.includes(proposalId)} onClick={() => handleSend('whatsapp')} aria-busy={busy.includes('whatsapp')}><ButtonContent loading={busy.includes('whatsapp')} label="Opening WhatsApp">Send WhatsApp</ButtonContent></button>
          </>}
          {hasPermission('proposals.update') && proposal.status !== 'SIGNED' && <label>Status
            <SearchableSelect loading={busy.includes('status')} aria-label="Proposal status" value={proposal.status} disabled={loading || savingIds.includes(proposalId)} onChange={(event) => {
              const status = event.target.value
              if (status !== proposal.status && getProposalStatusOptions(proposal.status).includes(status)) {
                runAction('status', async () => ({ ...proposal, ...await updateProposal(proposalId, { status }) }), 'Proposal status updated.')
              }
            }}>
              {getProposalStatusOptions(proposal.status).map((status) => <option key={status} value={status}>{status}</option>)}
            </SearchableSelect>
          </label>}
        </div>
        {hasPermission('proposals.sign') && proposal.status !== 'SIGNED' && proposal.status !== 'DRAFT' && <form noValidate className="proposal-sign-form" onSubmit={handleSign}>
          <h3>Sign Proposal</h3>
          <label>Signer name *<input value={signerName} onChange={(event) => setSignerName(event.target.value)} /></label>
          <SignatureField invalid={signatureInvalid} onChange={(value) => { setSignature(value); setSignatureInvalid(false) }} />
          <button type="submit" className="proposal-primary" disabled={loading || savingIds.includes(proposalId)} aria-busy={Boolean(busy.includes('sign'))}><ButtonContent loading={busy.includes('sign')} label="Signing">Sign Proposal</ButtonContent></button>
        </form>}
        {proposal.status === 'SIGNED' && <p className="proposal-message">Signed{proposal.signerName ? ` by ${proposal.signerName}` : ''}{proposal.signedAt ? ` on ${formatDate(proposal.signedAt)}` : ''}.</p>}
      </>}
      </LoadingSection>
    </Modal>
  )
}

export default ProposalDetails
