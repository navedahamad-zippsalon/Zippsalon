

// Display one menu item with the active-page style and accessible current-page marker.
// Clicking calls Sidebar's supplied handler; this button does not choose the route itself.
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
