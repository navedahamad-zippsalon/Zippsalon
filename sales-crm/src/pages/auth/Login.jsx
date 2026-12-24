import ButtonContent from '../../component/ButtonContent'
import { loginSchema } from '../../validation/formSchemas'
import { useState } from 'react'
import toast from 'react-hot-toast'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '../../context API/AuthContext'

/**
 * No inputs; reads login() from useAuth() and navigation details from the router.
 * Displays email/password inputs and tracks login errors and progress.
 * Returns the Login screen to the route in App.jsx.
 */
function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const navigate = useNavigate()
  const { login } = useAuth()
  const [isSubmitting, setIsSubmitting] = useState(false)

  /**
   * Receives the login form submit event.
   * Checks email/password, waits for login(), and opens /dashboard after success.
   * Returns no data; failures update error and keep the login form open.
   */
  async function handleSubmit(event) {
    event.preventDefault()

    const validation = loginSchema.safeParse({ email, password })
    if (!validation.success) {
      toast.error(validation.error.issues[0].message)
      return
    }

    setIsSubmitting(true)

    try {
      const account = await login(validation.data)
      toast.success('Welcome back.')
      navigate(account?.role === 'QUALITY_CHECKER' ? '/dashboard/quality' : '/dashboard', { replace: true })
    } catch (error) {
      console.log("[Login.jsx.handleSubmit] Error", {
        message: error.message,
        serverMessage: error.response?.data?.message,
        status: error.response?.status,
        code: error.code,
        method: error.config?.method,
        path: error.config?.url?.split('?')[0],
      })
      toast.error(
        error.message || 'Unable to log in. Check your connection and try again.'
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="login-page">
      <section
        aria-labelledby="login-heading"
        className="login-card"
      >
        {/* Brand and heading */}
        <header>
          <div className="login-brand">
            <div
              aria-hidden="true"
              className="login-logo"
            >
              Z
            </div>
            <div>
              <p className="login-brand-name">
                ZippSalon
              </p>
              <p className="login-brand-caption">
                Sales CRM
              </p>
            </div>
          </div>

          <h1
            id="login-heading"
            className="login-title"
          >
            Login to your account
          </h1>
          <p className="login-description">
            Enter your credentials to access the Sales CRM.
          </p>
        </header>

        {/* Login fields */}
        <form noValidate onSubmit={handleSubmit} className="login-form">
          <div>
            <label
              htmlFor="email"
              className="login-label"
            >
              Email address *
            </label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="username"
              placeholder="you@company.com"

              value={email}
              onChange={/* Receives event; updates email. Returns no data to onChange. */ (event) => setEmail(event.target.value)}
              className="login-email"
           />
          </div>

          <div>
            <label
              htmlFor="password"
              className="login-label"
            >
              Password *
            </label>
            <div className="login-password-field">
              <input
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Enter your password"

                value={password}
                onChange={ /* Receives event; updates password. Returns no data to onChange. */ (event) => setPassword(event.target.value)}
                className="login-password"
             />
              <button
                type="button"
                onClick={ /* Receives no arguments; updates showPassword. Returns no data to onClick. */ () => setShowPassword( /* Receives previous, the previous state; returns the opposite true/false value to setShowPassword(). */ (previous) => !previous)}
                aria-controls="password"
                className="login-password-toggle"
              >
                {showPassword ? 'Hide' : 'Show'}
                <span className="login-password-hint"> password</span>
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="login-submit"
           aria-busy={Boolean(isSubmitting)}>
            <ButtonContent loading={isSubmitting} label="Logging in">Login</ButtonContent>
          </button>
        </form>

        <p className="login-help">
          <Link to="/forgot-password" className="login-link">Forgot password?</Link>
        </p>

        <footer className="login-footer">
          <p className="login-footer-text">
            Need access? Contact your administrator.
          </p>
        </footer>
      </section>
    </main>
  )
}

export default Login
