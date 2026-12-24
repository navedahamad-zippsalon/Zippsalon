import IntegrationCard from './IntegrationCard'
import { integrations } from './integrationsData'
import './Integrations.css'

// A static overview of future connections. No requests or simulated connections run here.
function Integrations() {
  return (
    <section className="integrations-page">
      <header className="integrations-header">
        <div>
          <h1>Integrations</h1>
          <p>Bring the tools your sales team uses into one workspace.</p>
        </div>
        <span className="integrations-page-badge">Coming soon</span>
      </header>

      <section className="integrations-banner" aria-label="Integration availability">
        <span className="integrations-banner-icon" aria-hidden="true">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M8 3v4m8-4v4M6 7h12v3a6 6 0 0 1-12 0V7Zm6 9v5M9 21h6" />
          </svg>
        </span>
        <div>
          <h2>Connect your sales stack</h2>
          <p>Integrations are on the way. Explore the tools below; no services are connected yet.</p>
        </div>
      </section>

      <div className="integrations-grid">
        {integrations.map((integration) => <IntegrationCard key={integration.id} integration={integration} />)}
      </div>

      <section className="integrations-next">
        <h2>A place for your future connections</h2>
        <p>When integrations become available, you will be able to connect supported tools and manage their connection status from this page.</p>
      </section>
    </section>
  )
}

export default Integrations
