import Loader from './Loader'
import { Children, isValidElement, useEffect, useId, useRef, useState } from 'react'
import './SearchableSelect.css'
import { searchSchema } from '../validation/formSchemas'

// One closed control; the search field and choices appear only after opening it.
// Existing pages still supply their normal options, value, and onChange handler.
function SearchableSelect({ children, value, onChange, disabled, loading = false, className = '', id, ...selectProps }) {
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const [position, setPosition] = useState({})
  const buttonRef = useRef(null)
  const menuRef = useRef(null)
  const inputRef = useRef(null)
  const selectRef = useRef(null)
  const listId = useId()
  const label = selectProps['aria-label'] || selectProps.name || id || 'options'

  // Convert the existing option elements into simple values and labels.
  // Conditional JSX can also produce empty strings or numbers, which have no props.
  const optionElements = Children.toArray(children).filter((child) =>
    isValidElement(child) && child.type === 'option'
  )
  const options = optionElements.map((option) => ({
    value: String(option.props.value ?? Children.toArray(option.props.children).join('')),
    label: Children.toArray(option.props.children).join(''),
    disabled: option.props.disabled,
    hidden: option.props.hidden,
  }))
  const selected = options.find((option) => option.value === String(value ?? ''))
  const searchValidation = searchSchema.safeParse(search)
  const filteredOptions = options.filter((option) =>
    searchValidation.success && !option.hidden && option.label.toLowerCase().includes(search.trim().toLowerCase())
  )
  const enabledOptions = filteredOptions.filter((option) => !option.disabled)
  const activeOption = enabledOptions[activeIndex]

  // The browser popover sits above table scrolling areas and native modal dialogs.
  function openDropdown() {
    if (disabled || buttonRef.current.matches(':disabled')) return
    const rect = buttonRef.current.getBoundingClientRect()
    const below = Math.max(0, window.innerHeight - rect.bottom - 12)
    const above = Math.max(0, rect.top - 12)
    const showAbove = below < 200 && above > below
    const height = Math.min(300, showAbove ? above : below)
    const width = Math.min(Math.max(rect.width, 200), window.innerWidth - 16)
    setPosition({
      left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)),
      // Anchor the menu edge to the button. maxHeight is a limit, not its actual height.
      top: showAbove ? 'auto' : rect.bottom + 4,
      bottom: showAbove ? window.innerHeight - rect.top + 4 : 'auto',
      width, maxHeight: height,
    })
    setSearch('')
    setActiveIndex(0)
    menuRef.current.showPopover()
    inputRef.current.focus()
  }

  function closeDropdown() {
    menuRef.current.hidePopover()
  }

  // Use the real select change event so existing form and immediate-save code works.
  function chooseOption(option) {
    if (!option || option.disabled || disabled || buttonRef.current.matches(':disabled')) return
    selectRef.current.value = option.value
    selectRef.current.dispatchEvent(new Event('change', { bubbles: true }))
    closeDropdown()
    buttonRef.current.focus()
  }

  // Arrow keys move through enabled choices; Enter selects, Escape closes.
  function handleKeyDown(event) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const direction = event.key === 'ArrowDown' ? 1 : -1
      setActiveIndex((current) => Math.max(0, Math.min(enabledOptions.length - 1, current + direction)))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      chooseOption(activeOption)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      closeDropdown()
      buttonRef.current.focus()
    } else if (event.key === 'Tab') {
      closeDropdown()
      buttonRef.current.focus()
    }
  }

  // Close if the page moves, keeping the popup attached to the right control.
  useEffect(() => {
    if (!open) return
    function closeOnMove(event) {
      if (event.type === 'resize' || !menuRef.current.contains(event.target)) closeDropdown()
    }
    window.addEventListener('scroll', closeOnMove, true)
    window.addEventListener('resize', closeOnMove)
    return () => {
      window.removeEventListener('scroll', closeOnMove, true)
      window.removeEventListener('resize', closeOnMove)
    }
  }, [open])

  useEffect(() => {
    if (open && disabled) menuRef.current.hidePopover()
  }, [open, disabled])

  // Keep keyboard navigation visible when there are many choices.
  useEffect(() => {
    if (open) menuRef.current.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [open, activeIndex, search])

  return (
    <span className="searchable-select">
      <button ref={buttonRef} id={id} type="button"
        className={`${className} searchable-select-trigger`} disabled={disabled}
        aria-label={selectProps['aria-label'] || label} aria-haspopup="listbox"
        aria-expanded={open} aria-controls={listId}
        onClick={() => open ? closeDropdown() : openDropdown()}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            openDropdown()
          }
        }}>
        <span>{selected?.label || (value === undefined ? options[0]?.label : '') || 'Select an option'}</span>
        {loading ? <Loader label="Updating selection" /> : <span className="searchable-select-arrow" aria-hidden="true" />}
      </button>

      {/* Keep native form names, values, and disabled state. Zod checks form values. */}
      <select {...selectProps} ref={selectRef} className="searchable-select-native"
        tabIndex={-1} aria-hidden="true" value={value} disabled={disabled}
        onChange={(event) => {
          onChange?.(event)
        }}>
        {children}
      </select>

      <span ref={menuRef} popover="auto" className="searchable-select-menu" style={position}
        onToggle={(event) => setOpen(event.newState === 'open')}>
        <input ref={inputRef} className="searchable-select-filter" type="search"
          role="combobox" aria-label={`Search ${label}`} aria-expanded={open}
          aria-controls={listId} aria-autocomplete="list"
          aria-invalid={!searchValidation.success}
          aria-activedescendant={activeOption ? `${listId}-${activeIndex}` : undefined}
          placeholder="Type to search..." value={search} autoComplete="off" disabled={disabled}
          onChange={(event) => { setSearch(event.target.value); setActiveIndex(0) }}
          onKeyDown={handleKeyDown} />
        {!searchValidation.success && <span className="searchable-select-empty" role="alert">{searchValidation.error.issues[0].message}</span>}
        <span id={listId} className="searchable-select-options" role="listbox" aria-label={label}>
          {filteredOptions.map((option) => {
            const index = enabledOptions.indexOf(option)
            return (
              <button key={option.value} id={index >= 0 ? `${listId}-${index}` : undefined}
                className="searchable-select-option" type="button" role="option" tabIndex={-1}
                disabled={option.disabled} aria-selected={option.value === String(value ?? '')}
                data-active={option === activeOption}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => { if (index >= 0) setActiveIndex(index) }}
                onClick={() => chooseOption(option)}>{option.label}</button>
            )
          })}
          {filteredOptions.length === 0 && <span className="searchable-select-empty" role="status">No matching options</span>}
        </span>
      </span>
    </span>
  )
}

export default SearchableSelect
