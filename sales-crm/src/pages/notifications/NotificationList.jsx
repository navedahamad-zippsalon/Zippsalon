import LoadingSection from '../../component/LoadingSection'
import LoadingSkeleton from '../../component/LoadingSkeleton'
import NotificationItem from './NotificationItem'

// Reuse the same list for All and Unread; each action goes back to the page.
function NotificationList({ notifications, loading, refreshing, savingIds, onRead, onDismiss, onOpen, canOpen }) {
  if (loading) return <LoadingSkeleton label="Loading notifications" />
  if (notifications.length === 0) return <LoadingSection loading={refreshing} label="Refreshing notifications"><div className="notifications-empty">
    <strong>You are all caught up</strong><p>No notifications in this view.</p>
  </div></LoadingSection>

  return (
    <LoadingSection loading={refreshing && !loading} label="Refreshing notifications">
    <ul className="notification-list" aria-label="Notifications">
      {notifications.map((notification) => <NotificationItem key={notification.id} notification={notification}
        busy={savingIds.includes('all') || savingIds.includes(notification.id)}
        reading={savingIds.includes(`read:${notification.id}`)} dismissing={savingIds.includes(`dismiss:${notification.id}`)} refreshing={refreshing}
        onRead={() => onRead(notification.id)} onDismiss={() => onDismiss(notification.id)}
        onOpen={canOpen(notification) ? () => onOpen(notification) : undefined} />)}
    </ul>
    </LoadingSection>
  )
}

export default NotificationList
