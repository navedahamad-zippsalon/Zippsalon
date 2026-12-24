import Swal from 'sweetalert2'
import 'sweetalert2/dist/sweetalert2.min.css'

// Show a shared confirmation prompt and resolve to true only when the user confirms.
// Return false if another prompt is visible; the caller decides whether to perform the action.
export default async function confirmAction({ title, text, confirmText = 'Delete' }) {
  if (Swal.isVisible()) return false

  const result = await Swal.fire({
    titleText: title,
    text,
    icon: 'warning',
    showCancelButton: true,
    confirmButtonText: confirmText,
    cancelButtonText: 'Cancel',
    customClass: { confirmButton: 'bg-[#3569e8]!' },
    focusCancel: true,
    heightAuto: false,
    // If a native dialog is open, mount the prompt inside it so the confirmation remains accessible.
    target: document.querySelector('dialog[open]') || document.body,
    keydownListenerCapture: true,
  })
  return result.isConfirmed
}
