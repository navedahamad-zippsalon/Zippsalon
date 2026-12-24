

/**
 * Receives label, active (false by default), and the parent onClick callback.
 * Displays one navigation button with the supplied active style and click action.
 * Returns the button to Sidebar; clicking runs the callback supplied by Sidebar.
 */
function SidebarButton({ label, active=false, onClick, disabled = false, title}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-current={active ? 'page' : undefined}
      className={`sidebar-button ${
        active
          ? 'sidebar-button-active'
          : 'sidebar-button-idle'
      }`}
    >
      {label}
    </button>
  )
}

export default SidebarButton
