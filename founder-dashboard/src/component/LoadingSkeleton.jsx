// Show placeholder shapes for the requested layout while content loads.
// A screen-reader label announces loading; decorative shapes are hidden from assistive technology.
function LoadingSkeleton({ variant = 'list', label = 'Loading content' }) {
  // Use more placeholder groups for forms and tables; CSS gives each variant its layout.
  const count = variant === 'form' ? 8 : variant === 'table' ? 6 : 4

  return (
    <div className={`skeleton-loading skeleton-${variant}`} role="status" aria-busy="true">
      <span className="sr-only">{label}</span>
      <div className="skeleton-content" aria-hidden="true">
        {Array.from({ length: count }, (_, index) => (
          <div className="skeleton-item" key={index}>
            <span className="skeleton-shape skeleton-short" />
            <span className="skeleton-shape skeleton-long" />
            <span className="skeleton-shape skeleton-medium" />
          </div>
        ))}
      </div>
    </div>
  )
}

export default LoadingSkeleton
