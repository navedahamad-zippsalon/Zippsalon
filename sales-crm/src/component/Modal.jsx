import { useEffect, useId, useRef } from 'react'
import './Modal.css'

// Reusable native dialog with a title, close button, and keyboard focus handling.
function Modal({ title, description, eyebrow, children, onClose,
  size = 'large', padded = true, className = '', dialogRef: suppliedRef }) {
  const localRef = useRef(null)
  const dialogRef = suppliedRef || localRef
  const titleId = useId()
  const descriptionId = `${titleId}-description`

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog.open) dialog.showModal()
    return () => dialog.close()
  }, [dialogRef])

  return (
    <dialog ref={dialogRef} className={`shared-modal ${className}`} data-size={size} aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => { event.preventDefault(); onClose() }}>
      <header className="shared-modal-header">
        <div>
          {eyebrow && <p className="shared-modal-eyebrow">{eyebrow}</p>}
          <h2 id={titleId}>{title}</h2>
          {description && <p id={descriptionId} className="shared-modal-description">{description}</p>}
        </div>
        <button type="button" className="shared-modal-close" aria-label="Close dialog" onClick={onClose}>
          <span aria-hidden="true">&times;</span>
        </button>
      </header>
      <div className={`shared-modal-body${padded ? '' : ' shared-modal-body-flush'}`}>{children}</div>
    </dialog>
  )
}

export default Modal
