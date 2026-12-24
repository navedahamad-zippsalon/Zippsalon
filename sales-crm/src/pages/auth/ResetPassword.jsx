import ButtonContent from '../../component/ButtonContent'
import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import api from '../../Api/api'
import { resetPasswordSchema } from '../../validation/formSchemas'

function ResetPassword() {
  const { token: pathToken } = useParams()
  const [searchParams] = useSearchParams()
  const token = pathToken || searchParams.get('token')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isComplete, setIsComplete] = useState(false)
  const [error, setError] = useState('')

  // Check both passwords, then send the emailed token and new password.
  async function handleSubmit(event) {
    event.preventDefault()
    if (isSubmitting || !token) return
    setError('')

    const validation = resetPasswordSchema.safeParse({ token, password, confirmPassword })
    if (!validation.success) {
      setError(validation.error.issues[0].message)
      return
    }

    setIsSubmitting(true)
    try {
      const response = await api.post('/api/auth/reset-password', {
        token: validation.data.token,
        newPassword: validation.data.password,
      }, { skipAuthRefresh: true })
      if (response.data?.success === false) {
        throw new Error(response.data.message || 'Unable to reset your password.')
      }
      setPassword('')
      setConfirmPassword('')
      setIsComplete(true)
    } catch (error) {
      setError(error.response?.data?.message || error.message || 'Unable to reset your password. Please try again.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="login-page">
      <section className="login-card" aria-labelledby="reset-password-heading">
        <p className="login-brand-name">ZippSalon</p>
        <h1 id="reset-password-heading" className="login-title">Reset password</h1>
        <p className="login-description">Choose a new password with at least 8 characters.</p>

        {!token ? (
          <p className="login-error" role="alert">This reset link is missing its token. Please request a new link.</p>
        ) : isComplete ? (
          <p className="login-success" role="status">Password reset successfully. You can now log in with your new password.</p>
        ) : (
          <form noValidate onSubmit={handleSubmit} className="login-form">
            <div>
              <label htmlFor="new-password" className="login-label">New password *</label>
              <input
                id="new-password"
                name="newPassword"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="login-email"
              />
            </div>
            <div>
              <label htmlFor="confirm-password" className="login-label">Confirm password *</label>
              <input
                id="confirm-password"
                name="confirmPassword"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                className="login-email"
              />
            </div>
            {error && <p className="login-error" role="alert">{error}</p>}
            <button type="submit" disabled={isSubmitting} className="login-submit" aria-busy={Boolean(isSubmitting)}>
              <ButtonContent loading={isSubmitting} label="Resetting">Reset password</ButtonContent>
            </button>
          </form>
        )}
        {!isComplete && <p className="login-help"><Link to="/forgot-password" className="login-link">Request a new reset link</Link></p>}
        <p className="login-help"><Link to="/login" className="login-link">Back to login</Link></p>
      </section>
    </main>
  )
}

export default ResetPassword
