import toast from 'react-hot-toast'
import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { useAuth } from './AuthContext'
import api from '../Api/api'
import { useLocation } from 'react-router'

const NotificationContext = createContext(null)

// Read one page; the backend supplies the unread count and pagination totals.
async function getNotifications(filters, signal) {
  const response = await api.get('/api/notifications', { params: filters, signal })
  return { records: response.data.data, meta: response.data.meta }
}

// Save one notification as read.
async function markNotificationRead(id) {
  await api.put(`/api/notifications/${id}/read`)
}

// Save every notification for the current user as read.
async function markAllNotificationsRead() {
  await api.put('/api/notifications/read-all')
}

// Remove the notification after the page confirms dismissal.
async function dismissNotification(id) {
  await api.delete(`/api/notifications/${id}`)
}

// Share the unread count between the header and Notifications page.
export function NotificationProvider({ children }) {
  const { user, hasPermission, permissionsLoading } = useAuth()
  const location = useLocation()
  const canRead = hasPermission('notifications.read')
  const [unreadCount, setUnreadCount] = useState(null)
  const [countError, setCountError] = useState('')
  const [refreshCount, setRefreshCount] = useState(0)

  // A stable function lets both the page and header request another count.
  const refreshUnreadCount = useCallback(() => {
    setRefreshCount((count) => count + 1)
  }, [])

  useEffect(() => {
    // The Notifications page already loads this count with its list.
    if (!canRead || permissionsLoading || location.pathname.toLowerCase().replace(/\/$/, '') === '/dashboard/notifications') return
    const controller = new AbortController()

    async function loadUnreadCount() {
      setCountError('')
      try {
        const data = await getNotifications({ page: 1, limit: 1, unread: true }, controller.signal)
        if (!controller.signal.aborted) setUnreadCount(data.meta.unreadCount)
      } catch (error) {
        if (controller.signal.aborted) return
        const message = error.response?.data?.message || error.message || 'Unable to load unread count.'
        console.log('Notification count error:', message)
        setCountError(message)
        toast.error(message, { id: 'NotificationContext-setCountError' })
      }
    }

    loadUnreadCount()
    return () => controller.abort()
  }, [canRead, permissionsLoading, user?.id, refreshCount, location.pathname])

  const value = {
    unreadCount, setUnreadCount, countError, setCountError, refreshUnreadCount,
    getNotifications, markNotificationRead, markAllNotificationsRead, dismissNotification,
  }
  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>
}

// Read the shared count and API functions from NotificationProvider.
// eslint-disable-next-line react-refresh/only-export-components
export function useNotifications() {
  return useContext(NotificationContext)
}
