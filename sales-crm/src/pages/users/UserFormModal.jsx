import ButtonContent from '../../component/ButtonContent'
import Modal from '../../component/Modal'
import { useAuth } from '../../context API/AuthContext'
import { canAssignUserRole, canEditUser } from '../../utils/hierarchy'
import { getApiErrorMessage } from '../../utils/apiErrors'
import { userSchema } from '../../validation/formSchemas'
import toast from 'react-hot-toast'

import SearchableSelect from '../../component/SearchableSelect'
import { useRef, useState } from 'react'

const roles = [
  'FOUNDER',
  'ADMIN',
  'SALES_HEAD',
  'REGIONAL_SALES_MANAGER',
  'SALES_EXECUTIVE',
  'INSIDE_SALES_EXECUTIVE',
  'BUSINESS_DEVELOPMENT_EXECUTIVE',
  'PARTNER_MANAGER',
  'CUSTOMER_SUCCESS',
  'QUALITY_CHECKER',
]

/**
 * Receives user when editing, plus onClose and onSave from UsersRoles.
 * Keeps the user fields, validates them, and uses one form for create and edit.
 * Returns the user dialog to UsersRoles; onSave sends the prepared values back.
 */
function UserFormModal({ user, onClose, onSave, pending = false }) {
  const { user: currentUser } = useAuth()
  const availableRoles = roles.filter((role) => canAssignUserRole(currentUser, role))
  const formRef = useRef(null)
  const isEditing = Boolean(user)

  const [form, setForm] = useState({
    name: user?.name || '',
    email: user?.email || '',
    mobile: user?.mobile || '',
    role: user?.role || (availableRoles.includes('SALES_EXECUTIVE') ? 'SALES_EXECUTIVE' : availableRoles[0] || ''),
    region: user?.region || '',
    password: '',
  })

  const [isSaving, setIsSaving] = useState(false)

  /**
   * Receives the input change event.
   * Updates the form property matching the input name with its new value.
   * Returns nothing; the form state supplies the next input value.
   */
  function handleChange(event) {
    const { name, value } = event.target

    setForm(/* Receives currentForm, the previous state; returns the form with the changed field to setForm(). */ (currentForm) => ({
      ...currentForm,
      [name]: value,
    }))
  }

  /**
   * Receives the form submit event.
   * Validates the fields, prepares values, and waits for onSave() from UsersRoles.
   * Returns no data; the parent closes on success and error displays a failure.
   */
  async function handleSubmit(event) {
    event.preventDefault()
    if (isSaving || pending) return

    const validation = userSchema(isEditing, user?.mobile).safeParse(form)
    if (!validation.success) {
      toast.error(validation.error.issues[0].message)
      return
    }
    if (isEditing && !canEditUser(currentUser, user)) {
      toast.error('You cannot edit a senior user.')
      return
    }
    if ((!isEditing || validation.data.role !== user.role) && !canAssignUserRole(currentUser, validation.data.role)) {
      toast.error('Choose a role below your own rank.')
      return
    }
    const { password, ...data } = validation.data
    const values = { ...data, region: data.region || null, mobile: data.mobile || null }
    // Keeping a role is different from granting it again. Omit an unchanged role on edit.
    if (isEditing && data.role === user.role) delete values.role
    if (password) values.password = password

    setIsSaving(true)

    try {
      await onSave(values)
      if (formRef.current) onClose()
    } catch (error) {
      console.log("[UserFormModal.jsx.handleSubmit] Error", {
        message: error.message,
        serverMessage: error.response?.data?.message,
        status: error.response?.status,
        code: error.code,
        method: error.config?.method,
        path: error.config?.url?.split('?')[0],
      })
      toast.error(
        getApiErrorMessage(error, 'Unable to save user.')
      )
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Modal title={isEditing ? 'Edit User' : 'Create User'}
      eyebrow={`Zipp Salon · ${isEditing ? 'Edit record' : 'New record'}`}
      description={isEditing ? "Update this team member's details." : 'Add a new member to your team.'}
      size="wide" padded={false} className="user-form-dialog" onClose={onClose}>
        {/* User details and save actions */}
        <form noValidate ref={formRef} onSubmit={handleSubmit}>
          <fieldset className="user-form-body">
            <div className="user-form-grid">
              <label className="user-form-label">
                Full name *
                <input
                  autoFocus
                  type="text"
                  name="name"
                  value={form.name}
                  onChange={handleChange}
                  autoComplete="name"

                  className="user-form-input"
              />
              </label>

              <label className="user-form-label">
                Email *
                <input
                  type="email"
                  name="email"
                  value={form.email}
                  onChange={handleChange}
                  autoComplete="email"

                  className="user-form-input"
              />
              </label>

              <label className="user-form-label">
                Mobile
                <input
                  type="tel"
                  inputMode="numeric"
                  title="Enter a 10-digit mobile number"
                  placeholder="10-digit mobile number"
                  name="mobile"
                  value={form.mobile}
                  onChange={handleChange}
                  autoComplete="tel"
                  className="user-form-input"
              />
              </label>

              <label className="user-form-label">
                Role *
                <SearchableSelect
                  name="role"
                  value={form.role}
                  onChange={handleChange}

                  className="user-form-input"
                >
                  {isEditing && !availableRoles.includes(user.role) && <option value={user.role}>{user.role.split('_').join(' ')} (current)</option>}
                  {availableRoles.map( /* Receives role; returns one option element to map() to build the displayed list. */ (role) => (
                    <option key={role} value={role}>
                      {role.split('_').join(' ')}
                    </option>
                  ))}
                </SearchableSelect>
              </label>

              <label className="user-form-label">Region
                <input className="user-form-input" name="region" value={form.region} onChange={handleChange} placeholder="For example, Delhi NCR" />
                <span>Use the same region name as the lead city. Leave blank to clear it.</span>
              </label>
              <label className="user-form-password-label">
                {isEditing ? 'New password' : 'Password *'}
                <input
                  type="password"
                  name="password"
                  value={form.password}
                  onChange={handleChange}
                  autoComplete="new-password"
                  className="user-form-input"
              />

                <span className="user-form-password-hint">
                  {isEditing
                    ? 'Leave blank to keep the current password.'
                    : 'Use at least 8 characters.'}
                </span>
              </label>
            </div>

          </fieldset>

          <div className="user-form-footer">
            <span className="user-form-required">Fields marked <em>*</em> are required.</span>
            <div className="user-form-footer-actions">
            <button
              type="button"
              onClick={onClose}

              className="user-form-cancel"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={isSaving || pending}
              className="user-form-save"
             aria-busy={Boolean(isSaving)}>
              <ButtonContent loading={isSaving} label="Saving">{isEditing
                  ? 'Save Changes'
                  : 'Create User'}</ButtonContent>
            </button>
            </div>
          </div>
        </form>
    </Modal>
  )
}

export default UserFormModal
