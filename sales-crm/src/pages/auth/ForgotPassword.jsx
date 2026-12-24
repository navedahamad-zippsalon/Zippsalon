import ButtonContent from '../../component/ButtonContent'
import { useState } from 'react'
import { Link } from 'react-router'
import api from '../../Api/api'
import { forgotPasswordSchema } from '../../validation/formSchemas'

function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  // Send the email address and show the same message for every account.
  async function handleSubmit(event) {
    event.preventDefault()
    if (isSubmitting) return
    setError('')
    setMessage('')
    const validation = forgotPasswordSchema.safeParse({ email })
    if (!validation.success) {
      setError(validation.error.issues[0].message)
      return
    }
    setIsSubmitting(true)

    try {
      const response = await api.post('/api/auth/forgot-password', validation.data, { skipAuthRefresh: true })
      if (response.data?.success === false) {
        throw new Error('Unable to send reset instructions. Please try again.')
      }
      setMessage('If the account exists, password-reset instructions will be sent. Please check your inbox and spam folder.')
    } catch {
      setError('Unable to send reset instructions. Check your connection and try again.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="login-page">
      <section className="login-card" aria-labelledby="forgot-password-heading">
        <p className="login-brand-name">ZippSalon</p>
        <h1 id="forgot-password-heading" className="login-title">Forgot password?</h1>
        <p className="login-description">Enter your account email to receive password-reset instructions.</p>

        {message && <p className="login-success" role="status">{message}</p>}
        <form noValidate onSubmit={handleSubmit} className="login-form">
          <div>
            <label htmlFor="reset-email" className="login-label">Email address *</label>
            <input
              id="reset-email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="you@company.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="login-email"
            />
          </div>
          {error && <p className="login-error" role="alert">{error}</p>}
          <button type="submit" disabled={isSubmitting} className="login-submit" aria-busy={Boolean(isSubmitting)}>
            <ButtonContent loading={isSubmitting} label="Sending">Send reset instructions</ButtonContent>
          </button>
        </form>
        <p className="login-help"><Link to="/login" className="login-link">Back to login</Link></p>
      </section>
    </main>
  )
}

export default ForgotPassword
