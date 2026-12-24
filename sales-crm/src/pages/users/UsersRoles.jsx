import ButtonContent from '../../component/ButtonContent'
import { getApiErrorMessage } from '../../utils/apiErrors'
import { canEditUser } from '../../utils/hierarchy'
import { searchSchema } from '../../validation/formSchemas'
import toast from 'react-hot-toast'
import { FiEdit2 } from 'react-icons/fi'

import confirmAction from '../../component/confirmAction'
import { useState } from "react";
import { useUsers } from "../../context API/UserContext";
import UserFormModal from "./UserFormModal";
import "./UsersRoles.css";
import RolesPermissions from './RolesPermission'
import { useAuth } from '../../context API/AuthContext'
import Table from '../../component/Table'

/**
 * Receives a person name, or uses empty text when none is supplied.
 * Takes the first letters of up to two name parts and makes them uppercase.
 * Returns text directly to the user avatar, or ? when the name is empty.
 */
function getInitials(name = "") {
  return (
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map(/* Receives one name part; returns its first letter to map(). getInitials() joins these letters for the avatar. */ (part) => part.charAt(0))
      .join("")
      .toUpperCase() || "?"
  );
}

/**
 * Receives a role name such as SALES_HEAD.
 * Replaces underscores with spaces and gives each word a capital first letter.
 * Returns display text to role badges.
 */
function formatRole(role = "") {
  return role
    .toLowerCase()
    .split("_")
    .map( /* Receives one role-name word; returns its capitalized text to map(). join() combines the words into the role label. */ (part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

/**
 * No inputs; reads shared user data and login permissions.
 * Displays team members or roles, handles search, and opens the reusable user form.
 * Returns the Users & Roles screen to the route in App.jsx.
 */
function UsersRoles() {
  const { user: currentUser, hasPermission } = useAuth();
  const canReadUsers = hasPermission('users.read');
  const canReadRoles = hasPermission('permissions.read');
  const canCreateUsers = hasPermission('users.create');
  const canUpdateUsers = hasPermission('users.update');
  const canDeleteUsers = hasPermission('users.delete');
  // Do not leave an empty Actions column for read-only users.
  const canShowActions = canUpdateUsers || canDeleteUsers;
  const {
    users, isLoading, hasLoaded, usersError, createUser, updateUser,
    setUserActive,visibleTab,setActiveTab,isUserSaving,
    page, setPage, meta, searchQuery, searchUsers,
  } = useUsers();
  const [editingUser, setEditingUser] = useState(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [searchInput, setSearchInput] = useState("");

  // Search name, email, mobile, or region only after Search/Enter is pressed.
  function handleSearch(event) {
    event.preventDefault();
    const validation = searchSchema.safeParse(searchInput)
    if (!validation.success) {
      toast.error(validation.error.issues[0].message)
      return
    }
    searchUsers(validation.data);
  }

  // Restore all users from page 1.
  function clearSearch() {
    setSearchInput("");
    searchUsers("");
  }

  /**
   * No inputs.
   * Clears editingUser and isCreateOpen to close the user form.
   * Returns nothing; UserFormModal calls it through onClose.
   */
  function handleCloseForm() {
    setEditingUser(null);
    setIsCreateOpen(false);
  }

  /**
   * Receives values from UserFormModal.handleSubmit().
   * Waits for createUser() or updateUser(), then calls handleCloseForm().
   * Returns no data; the form awaits it and displays any save error.
   */
  async function handleSaveUser(values) {

    if (editingUser) {
      await updateUser(editingUser.id, values);
    } else {
      await createUser(values);
    }
    toast.success(editingUser ? 'User updated successfully.' : 'User created successfully.');
  }

  /**
   * Confirms activation or deactivation for the selected user.
   * Waits for setUserActive() and keeps request errors in the existing message.
   * Returns no data; the user list and button reflect the result.
   */
  async function handleStatusChange(user) {
    if (isUserSaving(user.id)) return
    const action = user.isActive ? 'Deactivate' : 'Activate'
    if (!await confirmAction({ title: `${action} user?`, text: `${action} ${user.name || 'this user'}?`, confirmText: action })) return

    try {
      await setUserActive(user.id, !user.isActive);
      toast.success(user.isActive ? 'User deactivated successfully.' : 'User activated successfully.');
    } catch (error) {
      console.log("[UsersRoles.jsx.handleStatusChange] Error", {
        message: error.message,
        serverMessage: error.response?.data?.message,
        status: error.response?.status,
        code: error.code,
        method: error.config?.method,
        path: error.config?.url?.split('?')[0],
      })
      toast.error(
        getApiErrorMessage(error, `Unable to ${action.toLowerCase()} user.`),
      );
    }
  }

  // Only describe this page's cells; Table handles the common table layout.
  const columns = [
    { key: 'name', label: 'Team member', render: (user) => (
      <div className="users-member-cell">
        <span aria-hidden="true" className="users-avatar">{getInitials(user.name ?? '')}</span>
        <div><b>{user.name || 'Unnamed user'}</b><small>{user.email || 'No email'}</small></div>
      </div>
    ) },
    { key: 'role', label: 'Role', render: (user) => (
      <span className={`users-badge ${['FOUNDER', 'ADMIN'].includes(user.role) ? 'users-badge-purple' : 'users-badge-blue'}`}>
        {formatRole(user.role)}
      </span>
    ) },
    { key: 'region', label: 'Region', render: (user) => user.region || 'Not assigned' },
    { key: 'mobile', label: 'Mobile', className: 'users-mobile', render: (user) => user.mobile || '\u2014' },
    { key: 'isActive', label: 'Status', render: (user) => (
      <span className={`users-badge ${user.isActive ? 'users-badge-green' : 'users-badge-gray'}`}>
        <span className="users-status-dot" />{user.isActive ? 'Active' : 'Inactive'}
      </span>
    ) },
  ]

  if (canShowActions) {
    columns.push({ key: 'actions', label: 'Actions', render: (user) => (
      <div className="users-row-actions">
        {canUpdateUsers && canEditUser(currentUser, user) && <button type="button" className="users-edit-button ui-action-edit"
          aria-label={`Edit ${user.name || 'user'}`}
          onClick={() => { setIsCreateOpen(false); setEditingUser({ ...user }); }}>
          <FiEdit2 className="action-icon" aria-hidden="true" />Edit
        </button>}
        {canDeleteUsers && canEditUser(currentUser, user) && <button type="button" className="users-edit-button users-deactivate-button"
          aria-label={`${user.isActive ? 'Deactivate' : 'Activate'} ${user.name || 'user'}`}
          disabled={isUserSaving(user.id)} onClick={() => handleStatusChange(user)} aria-busy={Boolean(isUserSaving(user.id))}>
          <ButtonContent loading={isUserSaving(user.id)} label="Saving">{user.isActive ? 'Deactivate' : 'Activate'}</ButtonContent>
        </button>}
      </div>
    ) })
  }

  if (!canReadUsers && !canReadRoles) {
    return <p>You do not have permission to view users or roles.</p>;
  }

  return (
    <main className="users-page">

      <header className="users-page-heading">
        <div>
          <h1>Users &amp; Roles</h1>
          <p>Organize your team and manage workspace access.</p>
        </div>
        <div className="users-heading-actions">
          {canReadRoles && <button
            type="button"
            className="users-button users-button-secondary"
            onClick={ /* Receives no arguments; updates activeTab. Returns no data to onClick. */ () => setActiveTab("roles")}
          >
            <svg
              aria-hidden="true"
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinejoin="round"
            >
              <path d="M12 3l8 3v6c0 5-8 9-8 9s-8-4-8-9V6z" />
              <path d="m8 12 3 3 5-6" />
            </svg>
            Manage roles
          </button>}
          {canReadUsers && canCreateUsers && <button
            type="button"
            className="users-button users-button-primary"
            onClick={ /* Receives no arguments; updates editingUser, isCreateOpen. Returns no data to onClick. */ () => {
              setEditingUser(null);
              setIsCreateOpen(true);
            }}
          >
            <span aria-hidden="true" className="users-plus">
              +
            </span>{" "}
            Add user
          </button>}
        </div>
      </header>

      <section className="users-panel" aria-label="Users and roles">
        <div
          className="users-panel-tabs"
          role="group"
          aria-label="Choose users or roles"
        >
          {canReadUsers && <button
            type="button"
            aria-pressed={visibleTab === "users"}
            className={visibleTab === "users" ? "active" : ""}
            onClick={ /* Receives no arguments; updates activeTab. Returns no data to onClick. */ () => setActiveTab("users")}
          >
            Team members <span>{users.length}</span>
          </button>}
          {canReadRoles && <button
            type="button"
            aria-pressed={visibleTab === "roles"}
            className={visibleTab === "roles" ? "active" : ""}
            onClick={ /* Receives no arguments; updates activeTab. Returns no data to onClick. */ () => setActiveTab("roles") }
          >
            Roles &amp; permissions
          </button>}
        </div>

        {visibleTab === "users" ? (
          <>
            <form className="users-toolbar" role="search" onSubmit={handleSearch}>
              <div className="users-search">
                <svg
                  aria-hidden="true"
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                >
                  <circle cx="10.5" cy="10.5" r="6.5" />
                  <path d="m16 16 5 5" />
                </svg>
                <input
                  type="search"
                  aria-label="Search team members by name, email, mobile, or region"
                  placeholder="Name, email, mobile, or region"
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                />
              </div>
              <button type="submit" className="users-button users-button-primary">Search</button>
              <button type="button" className="users-button users-button-secondary" onClick={clearSearch}>Clear</button>
            </form>

            {usersError && (
              <p role="alert" className="users-list-error">
                {usersError}
              </p>
            )}

            <Table
              columns={columns}
              rows={users}
              loading={isLoading && !hasLoaded} refreshing={isLoading && hasLoaded}
              label="Team members"
              loadingLabel="Loading team members"
              minWidth={680}
              emptyMessage={usersError
                ? 'Team members could not be loaded.'
                : searchQuery
                  ? 'No team members match your search.'
                  : 'No team members yet. Add a user to get started.'}
            />
            <footer className="users-table-footer">
              <span>
                {hasLoaded ? `${meta.total} team members` : usersError ? 'Unable to load team members' : '—'}
                {hasLoaded && meta.total > 0 && ` / Page ${meta.page || page} of ${meta.totalPages}`}
              </span>
              <div className="users-row-actions">
                <button type="button" className="users-edit-button"
                  disabled={isLoading || Boolean(usersError) || page <= 1}
                  onClick={() => setPage(page - 1)}>Previous</button>
                <button type="button" className="users-edit-button"
                  disabled={isLoading || Boolean(usersError) || page >= meta.totalPages}
                  onClick={() => setPage(page + 1)}>Next</button>
              </div>
            </footer>
          </>
        ) : (
          <RolesPermissions />
        )}
      </section>

      {((isCreateOpen && canCreateUsers) || (editingUser && canUpdateUsers)) && (
        <UserFormModal
          key={editingUser?.id || "create"}
          user={editingUser}
          onClose={handleCloseForm}
          onSave={handleSaveUser}
          pending={isUserSaving(editingUser?.id || 'create')}
        />
      )}
    </main>
  );
}

export default UsersRoles;
