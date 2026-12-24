import ButtonContent from '../../component/ButtonContent'
import toast from 'react-hot-toast'

import confirmAction from '../../component/confirmAction'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { useAuth } from '../../context API/AuthContext'
import { useNotifications } from '../../context API/NotificationContext'
import Pagination from '../../component/Pagination'
import LoadingSkeleton from '../../component/LoadingSkeleton'
import NotificationList from './NotificationList'
import './Notifications.css'

const destinations = {
  lead: { permission: 'leads.read', path: '/dashboard/leads?leadId=' },
  qc: { permission: 'qc.read', path: '/dashboard/quality' },
  proposal: { permission: 'proposals.read', path: '/dashboard/proposals?proposalId=' },
  meeting: { permission: 'meetings.read', path: '/dashboard/meetings' },
  task: { permission: 'tasks.read', path: '/dashboard/tasks' },
}

// Own list state, actions, filters, and related-record navigation.
function Notifications() {
  const listRequest = useRef(null)
  const { hasPermission, permissionsLoading, permissionsError, reloadPermissions } = useAuth()
  const { getNotifications, markNotificationRead, markAllNotificationsRead, dismissNotification,
    unreadCount, setUnreadCount, countError, setCountError } = useNotifications()
  const navigate = useNavigate()
  const canRead = hasPermission('notifications.read')
  const [notifications, setNotifications] = useState([])
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [hasLoaded, setHasLoaded] = useState(false)
  const [error, setError] = useState('')

  const [savingIds, setSavingIds] = useState([])
  const currentView = useRef({ unreadOnly })
  // An overlapping older read must not overwrite a completed save.
  function cancelOldRead() {
    if (!listRequest.current) return
    listRequest.current.abort()
    listRequest.current = null
    setLoading(false)
    setRefreshCount((count) => count + 1)
  }

  useEffect(() => { currentView.current = { unreadOnly } }, [unreadOnly])
  const [refreshCount, setRefreshCount] = useState(0)
  const manualRefresh = useRef(false)
  const pages = Math.max(1, Math.ceil(total / 10))
  const savingCount = savingIds.length
  if (page > pages) setPage(pages)

  useEffect(() => {
    if (!canRead || permissionsLoading) return
    const showRefreshToast = manualRefresh.current
    manualRefresh.current = false
    const controller = new AbortController()
    listRequest.current = controller

    async function loadNotifications() {
      setLoading(true)
      setError('')
      try {
        const data = await getNotifications({ page, limit: 10, unread: unreadOnly ? true : undefined }, controller.signal)
        if (controller.signal.aborted) return
        const lastPage = Math.max(1, Math.ceil(data.meta.total / 10))
        if (page > lastPage) {
          setPage(lastPage)
          return
        }
        setNotifications(data.records)
        setHasLoaded(true)
        if (showRefreshToast) toast.success('Notifications updated successfully.')
        setTotal(data.meta.total)
        setUnreadCount(data.meta.unreadCount)
        setCountError('')
      } catch (error) {
        if (controller.signal.aborted) return
        const text = error.response?.data?.message || error.message || 'Unable to load notifications.'
        console.log('Notifications error:', text)
        setError(text)
        toast.error(text, { id: 'Notifications-setError' })
      } finally {
      if (listRequest.current === controller) listRequest.current = null
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    loadNotifications()
    return () => controller.abort()
  }, [canRead, permissionsLoading, getNotifications, setUnreadCount, setCountError, page, unreadOnly, refreshCount])

  // The list response supplies the header count too; one request is enough.
  function refreshNotifications() {
    manualRefresh.current = true
    setRefreshCount((count) => count + 1)
  }

  // Use one simple saving path for read, read-all, and dismiss actions.
  async function saveNotification(action, id) {
    const savingKey = id || 'all'
    if (!canRead || savingIds.includes(savingKey) || savingIds.includes('all')) return
    if (action === 'all' && savingCount > 0) return
    if (action === 'dismiss' && !await confirmAction({ title: 'Dismiss notification?', text: 'This notification will be removed from your inbox.', confirmText: 'Dismiss' })) return
    if (savingIds.includes(savingKey)) return
    // The extra key tells the UI which control should show its spinner.
    const actionKey = `${action}:${savingKey}`
    setSavingIds((current) => [...current, savingKey, actionKey])

    try {
      if (action === 'read') await markNotificationRead(id)
      else if (action === 'all') await markAllNotificationsRead()
      else await dismissNotification(id)
      cancelOldRead()
      const showingUnread = currentView.current.unreadOnly
      const notification = notifications.find((item) => item.id === id)
      if (action === 'all') {
        setNotifications((current) => showingUnread ? [] : current.map((item) => ({ ...item, read: true })))
        setUnreadCount(0)
        if (showingUnread) setTotal(0)
      } else {
        setNotifications((current) => {
          if (action === 'dismiss' || showingUnread) return current.filter((item) => item.id !== id)
          return current.map((item) => item.id === id ? { ...item, read: true } : item)
        })
        if (action === 'dismiss' || showingUnread) setTotal((current) => Math.max(0, current - 1))
        if (notification && !notification.read) {
          setUnreadCount((current) => current == null ? current : Math.max(0, current - 1))
        }
      }
      toast.success(action === 'dismiss' ? 'Notification dismissed.' : action === 'all' ? 'All notifications marked as read.' : 'Notification marked as read.')
      // Saved records and counts update locally; saving does not reload the list.
    } catch (error) {
      const text = error.response?.data?.message || error.message || 'Unable to update notification.'
      console.log('Notification action error:', text)
      toast.error(text)
    } finally {
      setSavingIds((current) => current.filter((id) => id !== savingKey && id !== actionKey))
    }
  }

  // Only offer a related record when its destination and read permission exist.
  function canOpenNotification(notification) {
    const destination = destinations[notification.entityType]
    return Boolean(destination && notification.entityId && hasPermission(destination.permission))
  }

  // Use local application routes; lead and proposal IDs open their existing popups.
  function openRelated(notification) {
    if (!canOpenNotification(notification)) return
    const destination = destinations[notification.entityType]
    const needsId = notification.entityType === 'lead' || notification.entityType === 'proposal'
    navigate(destination.path + (needsId ? encodeURIComponent(notification.entityId) : ''))
  }

  if (permissionsLoading) return <div className="notifications-page"><LoadingSkeleton label="Checking notification access" /></div>
  if (permissionsError) return <div className="notifications-page notifications-error" role="alert">
    <p>{permissionsError}</p><button type="button" onClick={reloadPermissions}>Retry permissions</button>
  </div>
  if (!canRead) return <p className="notifications-page">You do not have permission to view notifications.</p>

  return (
    <main className="notifications-page">
      <header className="notifications-header">
        <div><span className="notifications-eyebrow">YOUR WORKSPACE INBOX</span><h1>Notifications
          {unreadCount != null && <span className="notifications-count">{unreadCount} unread</span>}</h1>
          <p>Stay on top of your meetings, tasks, and sales updates.</p></div>
        <div className="notifications-controls">
          <button type="button" onClick={refreshNotifications} disabled={loading} aria-busy={Boolean(loading)}><ButtonContent loading={loading && hasLoaded} label="Refreshing notifications">Refresh</ButtonContent></button>
          <button type="button" onClick={() => saveNotification('all')} disabled={loading || savingCount > 0 || unreadCount === 0} aria-busy={Boolean(savingIds.includes('all'))}>
            <ButtonContent loading={savingIds.includes('all')} label="Marking">Mark all as read</ButtonContent>
          </button>
        </div>
      </header>
      {countError && <p className="notifications-error" role="alert">Unread count: {countError}</p>}

      <section className="notifications-panel" aria-label="Your notification inbox">
        <div className="notifications-tabs" role="group" aria-label="Notification view">
          <button type="button" aria-pressed={!unreadOnly} onClick={() => { setUnreadOnly(false); setPage(1) }}>All notifications</button>
          <button type="button" aria-pressed={unreadOnly} onClick={() => { setUnreadOnly(true); setPage(1) }}>Unread</button>
        </div>
        {error && <div className="notifications-list-error" role="alert"><p>{error}</p><button type="button" onClick={refreshNotifications}>Retry</button></div>}
        {(hasLoaded || loading) && <NotificationList notifications={notifications} loading={loading && !hasLoaded} savingIds={savingIds} refreshing={loading}
            onRead={(id) => saveNotification('read', id)} onDismiss={(id) => saveNotification('dismiss', id)}
            onOpen={openRelated} canOpen={canOpenNotification} />}
        {hasLoaded && <Pagination page={page} pages={pages} total={total} loading={loading || savingCount > 0 || Boolean(error)} onPageChange={setPage} />}
      </section>
    </main>
  )
}

export default Notifications
