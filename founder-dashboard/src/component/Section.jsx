import LoadingSkeleton from './LoadingSkeleton'

// Wrap one result in a titled panel with loading and retry feedback.
// Show a skeleton only before the first result, show a returned error when present, and otherwise show children.
// Existing content remains visible during a refresh while aria-busy marks the panel as updating.
function Section({ title, result, loading, onRetry, children }) {
  return (
    <section className="founder-panel" aria-busy={loading}>
      <h2>{title}</h2>
      {!result && loading ? <LoadingSkeleton label={`Loading ${title}`} />
        : result?.error ? <div className="section-error" role="alert">
          <p>{result.error}</p>
          <button type="button" onClick={onRetry} disabled={loading}>Retry</button>
        </div> : children}
    </section>
  )
}
export default Section
