import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

// Inline: a button/control. Section: a positioned parent. Screen: the whole app.
function Loader({ variant = 'inline', label = 'Loading', className = '' }) {
  const dialogRef = useRef(null)

  useEffect(() => {
    if (variant !== 'screen') return
    const dialog = dialogRef.current
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    // A native modal also prevents keyboard interaction with the page behind it.
    if (!dialog.open) dialog.showModal()
    return () => {
      dialog.close()
      document.body.style.overflow = previousOverflow
    }
  }, [variant])

  const spinner = (
    <span role="status" className={`inline-flex shrink-0 items-center justify-center align-middle ${className}`}>
      <span className="sr-only">{label}</span>
      {/* Delay the visual slightly so quick requests do not flash a spinner. */}
      <span aria-hidden="true" className="inline-flex animate-[loader-reveal_150ms_ease-out_200ms_both]">
        <span className={`${variant === 'inline' ? 'size-4 border-2' : 'size-9 border-[3px]'} block animate-spin rounded-full border-current border-r-transparent motion-reduce:animate-none`} />
      </span>
    </span>
  )

  if (variant === 'screen') {
    return createPortal(
      <dialog ref={dialogRef} aria-label={label} aria-busy="true" tabIndex={-1}
        onCancel={(event) => event.preventDefault()}
        className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none border-0 bg-black/50 p-0 text-white backdrop-blur-sm backdrop:bg-transparent">
        <div className="flex h-full items-center justify-center">{spinner}</div>
      </dialog>,
      document.body,
    )
  }

  if (variant === 'section') {
    return <span className="pointer-events-none absolute inset-0 z-10 flex animate-[loader-reveal_150ms_ease-out_200ms_both] items-center justify-center rounded-[inherit] bg-white/60 text-indigo-600">{spinner}</span>
  }

  return spinner
}

export default Loader
