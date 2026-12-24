import Loader from '../../component/Loader'
import ButtonContent from '../../component/ButtonContent'
import { profileSchema } from '../../validation/formSchemas'
import toast from 'react-hot-toast'
import { FiEdit2 } from 'react-icons/fi'

import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { useAuth } from '../../context API/AuthContext'
import LoadingSkeleton from '../../component/LoadingSkeleton'
import confirmAction from '../../component/confirmAction'
import './MyProfile.css'

// A full page for viewing your account and editing permitted personal details.
function MyProfile() {
  const { getMyProfile, updateMyProfile, hasPermission, logout } = useAuth()
  const navigate = useNavigate()
  const canEdit = hasPermission('users.update')
  const [profile, setProfile] = useState(null)
  const [form, setForm] = useState({ name: '', email: '', mobile: '' })
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [retryCount, setRetryCount] = useState(0)
  const [isEditing, setIsEditing] = useState(false)
  const [isSaving, setIsSaving] = useState(false)

  const [isLoggingOut, setIsLoggingOut] = useState(false)

  // Use the existing logout API and return to Login even if the request fails.
  async function handleLogout() {
    if (isLoggingOut || isSaving) return
    // Use the same confirmation popup as the sidebar and delete actions.
    if (!await confirmAction({ title: 'Logout?', text: 'Are you sure you want to log out?', confirmText: 'Logout' })) return
    setIsLoggingOut(true)

    try {
      await logout()
    toast.success('Logged out successfully.')
    } catch {
      toast.error('Signed out on this device. Server session revocation could not be confirmed.')
    } finally {
      navigate('/login', { replace: true })
    }
  }

  // Read your own account when the page opens; ignore responses after leaving.
  useEffect(() => {
    const controller = new AbortController()
    async function loadProfile() {
      setIsLoading(true)
      setLoadError('')
      try {
        const user = await getMyProfile(controller.signal)
        if (controller.signal.aborted) return
        setProfile(user)
        setForm({ name: user.name || '', email: user.email || '', mobile: user.mobile || '' })
      } catch (error) {
        if (controller.signal.aborted) return
        setLoadError(error.response?.data?.message || error.message || 'Unable to load your profile.')
        toast.error(error.response?.data?.message || error.message || 'Unable to load your profile.', { id: 'MyProfile-setLoadError' })
      } finally {
        if (!controller.signal.aborted) setIsLoading(false)
      }
    }
    loadProfile()
    return () => controller.abort()
  }, [getMyProfile, retryCount])

  // Edit a draft; the saved profile changes only after a successful API request.
  function startEditing() {

    setIsEditing(true)
  }

  // Cancel discards the draft without sending a request.
  function cancelEditing() {
    setForm({ name: profile.name || '', email: profile.email || '', mobile: profile.mobile || '' })

    setIsEditing(false)
  }

  function changeField(event) {
    const { name, value } = event.target
    setForm((current) => ({ ...current, [name]: value }))
  }

  // Save through AuthContext, which also updates the shared account name.
  async function saveProfile(event) {
    event.preventDefault()
    if (!canEdit || !isEditing || isSaving || isLoggingOut) return

    const validation = profileSchema(profile.mobile).safeParse(form)
    if (!validation.success) {
      toast.error(validation.error.issues[0].message)
      return
    }
    setIsSaving(true)
    try {
      const saved = await updateMyProfile(validation.data)
      setProfile((current) => ({ ...current, ...saved }))
      setForm({ name: saved.name, email: saved.email, mobile: saved.mobile || '' })
      setIsEditing(false)
      toast.success('Profile updated successfully.')
    } catch (error) {
      // Keep the entered values available if saving fails.
      toast.error(error.response?.data?.message || error.message || 'Unable to save your profile.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <main className="profile-page">
      {isLoggingOut && <Loader variant="screen" label="Logging out" />}
      <header className="profile-heading">
        <div>
          <h1>My Profile</h1>
          <p>View and manage your personal details.</p>
        </div>
        <div className="profile-logout">
          <button type="button" className="profile-logout-button" disabled={isLoggingOut || isSaving} onClick={handleLogout} aria-busy={Boolean(isLoggingOut)}>
            Logout
          </button>
        </div>
      </header>
      {isLoading && <LoadingSkeleton variant="form" label="Loading your profile" />}
      {!isLoading && loadError && <div className="profile-error" role="alert">
        <p>{loadError}</p>
        <button type="button" className="profile-primary" onClick={() => setRetryCount((count) => count + 1)}>Retry</button>
      </div>}
      {!isLoading && !loadError && profile && <section className="profile-panel" aria-label="Account details">
        <div className="profile-summary">
          <span className="profile-avatar" aria-hidden="true">{profile.name?.charAt(0).toUpperCase() || '?'}</span>
          <div><h2>{profile.name || 'Your account'}</h2><p>{profile.role?.replaceAll('_', ' ') || 'Team member'}</p></div>
        </div>

        <form noValidate onSubmit={saveProfile}>
          <fieldset className="profile-fields" disabled={isSaving || isLoggingOut}>
            <legend className="sr-only">Personal details</legend>
            <label>Name *<input name="name" value={form.name} onChange={changeField} readOnly={!isEditing || !canEdit} autoComplete="name" /></label>
            <label>Email *<input name="email" type="email" value={form.email} onChange={changeField} readOnly={!isEditing || !canEdit} autoComplete="email" /></label>
            <label>Mobile<input name="mobile" type="tel" value={form.mobile} onChange={changeField} readOnly={!isEditing || !canEdit} autoComplete="tel"
              inputMode="numeric" title="Enter a 10-digit mobile number" placeholder="10-digit mobile number" /></label>
          </fieldset>
          {/* Account access is managed separately and cannot be changed here. */}
          <dl className="profile-details">
            <div><dt>Role</dt><dd>{profile.role?.replaceAll('_', ' ') || 'Not provided'}</dd></div>
            {typeof profile.isActive === 'boolean' && <div><dt>Account status</dt><dd>{profile.isActive ? 'Active' : 'Inactive'}</dd></div>}
          </dl>
          {canEdit && isEditing && <div className="profile-actions">
              <button type="submit" className="profile-primary" disabled={isSaving} aria-busy={Boolean(isSaving)}><ButtonContent loading={isSaving} label="Saving">Save</ButtonContent></button>
              <button type="button" className="profile-secondary" disabled={isSaving} onClick={cancelEditing}>Cancel</button>
          </div>}
        </form>
        {/* Keep Edit outside the form so clicking it cannot submit a save. */}
        {canEdit && !isEditing && <div className="profile-actions">
          <button type="button" className="profile-primary ui-action-edit" disabled={isLoggingOut} onClick={startEditing}><FiEdit2 className="action-icon" aria-hidden="true" />Edit</button>
        </div>}
        {!canEdit && <p className="profile-help">Profile changes are managed by your administrator.</p>}
      </section>}
    </main>
  )
}

export default MyProfile
