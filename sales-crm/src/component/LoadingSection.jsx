import Loader from './Loader'

// Keep existing content mounted while a refresh runs. First loads use skeletons.
function LoadingSection({ loading, label = 'Refreshing content', children, className = '' }) {
  return (
    <div className={`relative ${className}`} aria-busy={Boolean(loading)}>
      {children}
      {loading && <Loader variant="section" label={label} />}
    </div>
  )
}

export default LoadingSection
