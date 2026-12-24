import { signatureFileSchema } from '../validation/formSchemas'
import toast from 'react-hot-toast'
import { useRef, useState } from 'react'

// Capture a PNG signature by drawing, or accept an existing PNG file.
function SignatureField({ onChange, disabled, invalid = false }) {
  const canvasRef = useRef(null)
  const drawing = useRef(false)
  const fileRef = useRef(null)
  const [preview, setPreview] = useState('')
  const [error, setError] = useState('')

  function point(event) {
    const canvas = canvasRef.current
    const bounds = canvas.getBoundingClientRect()
    return [(event.clientX - bounds.left) * canvas.width / bounds.width,
      (event.clientY - bounds.top) * canvas.height / bounds.height]
  }

  function startDrawing(event) {
    if (disabled) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    drawing.current = true
    const context = canvasRef.current.getContext('2d')
    const [x, y] = point(event)
    context.lineWidth = 3
    context.lineCap = 'round'
    context.strokeStyle = '#0f172a'
    context.beginPath()
    context.moveTo(x, y)
    context.lineTo(x + 0.1, y + 0.1)
    context.stroke()
  }

  function draw(event) {
    if (!drawing.current || disabled) return
    const context = canvasRef.current.getContext('2d')
    context.lineTo(...point(event))
    context.stroke()
  }

  function finishDrawing() {
    if (!drawing.current) return
    drawing.current = false
    setError('')
    setPreview('')
    if (fileRef.current) fileRef.current.value = ''
    onChange(canvasRef.current.toDataURL('image/png'))
  }

  function clearSignature() {
    const canvas = canvasRef.current
    canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height)
    fileRef.current.value = ''
    setPreview('')
    setError('')
    onChange('')
  }

  function uploadSignature(event) {
    const file = event.target.files[0]
    if (!file) return
    clearSignature()
    const validation = signatureFileSchema.safeParse(file)
    if (!validation.success) {
      const message = validation.error.issues[0].message
      console.log('[SignatureField] Error', message)
      setError(message)
      toast.error(message, { id: 'SignatureField-setError' })
      return
    }
    const reader = new FileReader()
    reader.onload = () => { setPreview(reader.result); onChange(reader.result) }
    reader.onerror = () => {
      console.log('[SignatureField] Unable to read the signature file.')
      setError('Unable to read the signature file.')
      toast.error('Unable to read the signature file.', { id: 'SignatureField-setError' })
    }
    reader.readAsDataURL(file)
  }

  return (
    <div className="proposal-signature">
      <p>Signature * — draw below, or upload a PNG smaller than 2 MB.</p>
      <canvas ref={canvasRef} width={600} height={180} aria-label="Draw signature" aria-invalid={invalid || Boolean(error)}
        className={invalid || error ? 'border-red-500 bg-red-50 ring-2 ring-red-200' : ''}
        onPointerDown={startDrawing} onPointerMove={draw} onPointerUp={finishDrawing} onPointerCancel={finishDrawing} />
      <label>Upload signature PNG
        <input ref={fileRef} type="file" accept="image/png" disabled={disabled} onChange={uploadSignature} />
      </label>
      {preview && <img src={preview} alt="Selected signature" />}
      {error && <p className="proposal-error" role="alert">{error}</p>}
      <button type="button" className="proposal-button" disabled={disabled} onClick={clearSignature}>Clear signature</button>
    </div>
  )
}

export default SignatureField
