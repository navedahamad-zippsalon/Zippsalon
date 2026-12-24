import Loader from './Loader'

// Keep the original button and its width; show the spinner only inside it.
function ButtonContent({ loading, label = 'Saving', children }) {
  return (
    <span className="relative inline-grid items-center justify-items-center align-middle">
      <span className={loading ? 'invisible' : ''}>{children}</span>
      {loading && <Loader label={label} className="absolute" />}
    </span>
  )
}

export default ButtonContent
