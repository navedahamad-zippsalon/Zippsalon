const iconPaths = {
  message: ['M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z', 'M8 11h8M8 15h5'],
  payment: ['M3 5h18v14H3z', 'M3 9h18M7 15h3'],
  calendar: ['M4 5h16v16H4z', 'M16 3v4M8 3v4M4 11h16M8 15h2M14 15h2'],
  mail: ['M3 5h18v14H3z', 'm3 6 9 7 9-7'],
  sheet: ['M6 3h9l4 4v14H6z', 'M14 3v5h5M9 12h7M9 16h7M12 12v7'],
}

const statusLabels = {
  'coming-soon': 'Coming soon',
  'not-connected': 'Not connected',
  connected: 'Connected',
}

// One card for every provider. A future parent can supply a real connection handler.
function IntegrationCard({ integration, onConnect }) {
  const comingSoon = integration.status === 'coming-soon'
  const connected = integration.status === 'connected'

  return (
    <article className="integration-card">
      <div className="integration-card-top">
        <span className={`integration-provider-icon integration-provider-${integration.id}`} aria-hidden="true">
          <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            {(iconPaths[integration.icon] || iconPaths.sheet).map((path, index) => <path key={index} d={path} />)}
          </svg>
        </span>
        <span className={`integration-status${connected ? ' integration-status-connected' : ''}`}>
          {statusLabels[integration.status] || 'Not connected'}
        </span>
      </div>
      <h2>{integration.name}</h2>
      <span className="integration-category">{integration.category}</span>
      <p className="integration-description">{integration.description}</p>
      <footer className="integration-card-footer">
        <span className="integration-connection">
          <span className={`integration-dot${connected ? ' integration-dot-connected' : ''}`} aria-hidden="true" />
          {connected ? 'Connected' : 'Not connected'}
        </span>
        <button
          type="button"
          className="integration-connect-button"
          disabled={comingSoon || connected || !onConnect}
          onClick={() => onConnect?.(integration)}
        >
          {comingSoon ? 'Coming soon' : connected ? 'Connected' : 'Connect'}
        </button>
      </footer>
    </article>
  )
}

export default IntegrationCard
