
import toast from 'react-hot-toast'
import { loginSchema } from '../../validation/formSchemas'
import { useState } from 'react'
import { useAuth } from '../../context API/AuthContext'
import { useNavigate } from 'react-router'

// Collect credentials and show sign-in progress; AuthProvider owns the session and API requests.
function Login() {

const { login } = useAuth()
const navigate = useNavigate()
 const [email, setEmail] = useState('')
const [password, setPassword] = useState('')
const [errors, setErrors] = useState({})
const [submitting, setSubmitting] = useState(false)



// Validate the entered credentials, call login(), and open the dashboard after success.
// Keep the form available after an error and release the submitting flag in every case.
async function handleSubmit(event) {
  event.preventDefault()

  if (submitting) return

  setErrors({})

  // Zod checks the fields and returns either cleaned input or field-specific validation issues.
  const validation = loginSchema.safeParse({
    email,
    password,
  })

  if (!validation.success) {
    const issues = validation.error.issues

    // Associate each validation message with its input so aria-invalid reflects the problem.
    setErrors({
      email: issues.find((issue) => issue.path[0] === 'email')?.message,
      password: issues.find((issue) => issue.path[0] === 'password')?.message,
    })

    toast.error(issues[0].message)
    return
  }

  setSubmitting(true)

  try {
    // Wait until both tokens and account details have been stored before navigating.
    await login(validation.data)
    toast.success('Logged in successfully.')
     navigate('/dashboard', { replace: true })
  } catch (error) {
    const message =
      error.response?.data?.error?.message ||
      error.response?.data?.message ||
      error.message ||
      'Unable to log in. Please try again.'

    console.log('Login failed:', {
      message,
      status: error.response?.status,
    })

    toast.error(message)
  } finally {
    setSubmitting(false)
  }
}










  // Inputs mirror React state, and the submit button shows progress while sign-in is pending.
  return (
    <main className="login-page">
      <section className="login-card" aria-labelledby="login-title">
        <div className="login-logo">z</div>

        <p className="login-brand">ZippSalon</p>

        <h1 id="login-title" className="login-title">
          Founder sign in
        </h1>

        <p className="login-description">
          Sign in to your Founder Command Center.
        </p>
        <form className="login-form" onSubmit={handleSubmit}noValidate>
  <div className="login-field">
    <label htmlFor="email">
  Email address <span className="login-required">*</span>
</label>

    <input
    aria-required="true"
aria-invalid={Boolean(errors.email)}
      id="email"
      name="email"
      type="email"
      autoComplete="username"
      placeholder="Enter your email address"
       value={email}
  onChange={(event) => setEmail(event.target.value)}
    />
  </div>

  <div className="login-field">
    <label htmlFor="password">
  Password <span className="login-required">*</span>
</label>

    <input
    aria-required="true"
aria-invalid={Boolean(errors.password)}
      id="password"
      name="password"
      type="password"
      autoComplete="current-password"
      placeholder="Enter your password"
       value={password}
  onChange={(event) => setPassword(event.target.value)}
    />
  </div>

  <button
  type="submit"
  className="login-submit"
  disabled={submitting}
>
  {submitting ? 'Signing in...' : 'Sign in'}
</button>
</form>
      </section>
    </main>
  )
}

export default Login