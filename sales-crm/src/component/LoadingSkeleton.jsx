

/**
 * Receives the shape variant and screen-reader label, with defaults when omitted.
 * Builds shimmer placeholders while a page section or form loads its content.
 * Returns placeholder elements directly to the component that displays LoadingSkeleton.
 */
function LoadingSkeleton({ variant = 'list', label = 'Loading content' }) {
  const count = variant === 'form' ? 8 : variant === 'table' ? 6 : 4

  return (
    <div className={`skeleton-loading skeleton-${variant}`} role="status" aria-busy="true">
      <span className="sr-only">{label}</span>
      <div className="skeleton-content" aria-hidden="true">
        {Array.from({ length: count }, /* Receives an unused value and index; returns one placeholder to Array.from(), which builds the skeleton shapes. */ (_, index) => (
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
