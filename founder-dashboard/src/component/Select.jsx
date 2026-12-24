import { Children, isValidElement, useEffect, useId, useRef, useState } from 'react'
import { FiCheck, FiChevronDown } from 'react-icons/fi'

// Display option children in a keyboard-accessible popover. The parent owns the selected value.
// Call onChange(nextValue) with a string when a different option is chosen; manage only menu state here.
function Select({ children, value, onChange, disabled = false, className = '', id, name, ...props }) {
  const generatedId = useId()
  const triggerId = id || `select-${generatedId}`
  const menuId = `${triggerId}-options`
  const triggerRef = useRef(null)
  const menuRef = useRef(null)
  const searchRef = useRef({ text: '', time: 0 })
  const [open, setOpen] = useState(false)
  // Read only option elements, then find the label matching the parent's current value.
  const options = Children.toArray(children).filter((child) => isValidElement(child) && child.type === 'option')
  const selected = options.find((option) => String(option.props.value) === String(value))
  const unavailable = disabled || options.length === 0

  // Close an open menu if it becomes disabled or has no options.
  useEffect(() => {
    if (unavailable && menuRef.current?.matches(':popover-open')) menuRef.current.hidePopover()
  }, [unavailable])

  // Hide the native popover and restore focus to its trigger button.
  function close() {
    menuRef.current?.hidePopover()
    triggerRef.current?.focus()
  }

  // Close the menu and notify the parent only when the chosen value has changed.
  function choose(option) {
    close()
    const nextValue = String(option.props.value)
    if (nextValue !== String(value)) onChange?.(nextValue)
  }

  // Synchronize React with the browser's popover state.
  // On opening, reset text search and focus the selected enabled option or the first enabled option.
  function handleToggle(event) {
    const isOpen = event.newState === 'open'
    setOpen(isOpen)
    if (isOpen) {
      searchRef.current = { text: '', time: 0 }
      const items = [...event.currentTarget.querySelectorAll('[role="option"]:not(:disabled)')]
      const current = items.find((item) => item.getAttribute('aria-selected') === 'true') || items[0]
      current?.focus()
    }
  }

  // Move focus with arrows, Home, and End; close on Escape or Tab.
  // Typing letters searches enabled option labels, continuing the same search for up to 700 ms.
  function handleMenuKeyDown(event) {
    const items = [...event.currentTarget.querySelectorAll('[role="option"]:not(:disabled)')]
    const index = items.indexOf(document.activeElement)
    let next
    if (event.key === 'ArrowDown') next = (index + 1) % items.length
    if (event.key === 'ArrowUp') next = (index - 1 + items.length) % items.length
    if (event.key === 'Home') next = 0
    if (event.key === 'End') next = items.length - 1
    if (next !== undefined) {
      event.preventDefault()
      items[next]?.focus()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      close()
    } else if (event.key === 'Tab') {
      close()
    } else if (event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault()
      const now = event.timeStamp
      const text = (now - searchRef.current.time < 700 ? searchRef.current.text : '') + event.key.toLowerCase()
      searchRef.current = { text, time: now }
      // Search after the focused option first, then wrap to the start of the list.
      const ordered = [...items.slice(index + 1), ...items.slice(0, index + 1)]
      const match = ordered.find((item) => item.textContent.trim().toLowerCase().startsWith(text))
      match?.focus()
    }
  }

  // Render a trigger and native popover list; an optional hidden input supports named form values.
  // The browser handles popover dismissal, and focus changes scroll the active option into view.
  return (
    <span className="shared-select">
      {name && <input type="hidden" name={name} value={value ?? ''} disabled={disabled} />}
      <button
        {...props}
        id={triggerId}
        ref={triggerRef}
        type="button"
        className={`shared-select-control ${className}`}
        disabled={unavailable}
        popoverTarget={menuId}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={menuId}
        onKeyDown={(event) => {
          if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
            event.preventDefault()
            event.currentTarget.click()
          }
        }}
      >
        <span className="shared-select-value">{selected?.props.children || 'Select an option'}</span>
        <FiChevronDown className="shared-select-chevron" aria-hidden="true" />
      </button>
      <div
        id={menuId}
        ref={menuRef}
        popover="auto"
        role="listbox"
        aria-label={props['aria-label']}
        aria-labelledby={props['aria-label'] ? undefined : triggerId}
        className="shared-select-menu"
        onToggle={handleToggle}
        onKeyDown={handleMenuKeyDown}
      >
        {options.map((option) => (
          <button
            key={option.props.value}
            type="button"
            role="option"
            aria-selected={String(option.props.value) === String(value)}
            disabled={option.props.disabled}
            tabIndex={-1}
            className="shared-select-option"
            onClick={() => choose(option)}
            onFocus={(event) => event.currentTarget.scrollIntoView({ block: 'nearest' })}
          >
            <span>{option.props.children}</span>
            {String(option.props.value) === String(value) && <FiCheck aria-hidden="true" className="size-4 shrink-0" />}
          </button>
        ))}
      </div>
    </span>
  )
}

export default Select
