import ButtonContent from '../../component/ButtonContent'
import { formatDateTime } from '../../utils/formatDate'

// Display one notification; the parent owns requests and navigation.
function NotificationItem({ notification, busy, reading, dismissing, onRead, onDismiss, onOpen }) {
  return (
    <li className={`notification-item ${notification.read ? '' : 'notification-unread'}`}>
      <span className={`notification-symbol notification-symbol-${notification.entityType}`} aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
        </svg>
      </span>
      <div className="notification-content">
        <div className="notification-item-heading"><h3>{notification.title}</h3>
          {!notification.read && <span className="notification-unread-label">Unread</span>}
        </div>
        <p>{notification.subtitle}</p>
        <div className="notification-meta">
          <span>{notification.type.replaceAll('_', ' ')}</span>
          <time dateTime={notification.createdAt}>{formatDateTime(notification.createdAt)}</time>
        </div>
        <div className="notification-item-actions">
          {onOpen && <button type="button" onClick={onOpen}>Open {notification.entityType}</button>}
          {!notification.read && <button type="button" onClick={onRead} disabled={busy}><ButtonContent loading={reading} label="Marking notification as read">Mark as read</ButtonContent></button>}
          <button type="button" className="notification-dismiss" onClick={onDismiss} disabled={busy}><ButtonContent loading={dismissing} label="Dismissing notification">Dismiss</ButtonContent></button>
        </div>
      </div>
    </li>
  )
}

export default NotificationItem
