import Swal from 'sweetalert2'
import 'sweetalert2/dist/sweetalert2.min.css'

// Ask before changing a record; Cancel and Escape return false without saving.
export default async function confirmAction({ title, text, confirmText = 'Delete' }) {
  if (Swal.isVisible()) return false

  const result = await Swal.fire({
    titleText: title,
    text,
    icon: 'warning',
    showCancelButton: true,
    confirmButtonText: confirmText,
    cancelButtonText: 'Cancel',
    confirmButtonColor: '#3569e8',
    focusCancel: true,
    heightAuto: false,
    // Lead notes open inside a dialog; keep their confirmation above it.
    target: document.querySelector('dialog[open]') || document.body,
    keydownListenerCapture: true,
  })
  return result.isConfirmed
}
