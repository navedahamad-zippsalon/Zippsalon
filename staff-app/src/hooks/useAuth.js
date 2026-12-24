import { createContext, useContext, useState } from 'react';
import { saveToken, removeToken } from '../api/tokenStore';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [activeRole, setActiveRole] = useState(null);

  async function completeSignIn(loginResult, selectedRole) {
    // Publish the signed-in state only after the token is saved.
    await saveToken(loginResult.token);

    setActiveRole(selectedRole);
    setUser(loginResult.user);
  }

  async function signOut() {
    await removeToken();

    setUser(null);
    setActiveRole(null);
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        activeRole,
        completeSignIn,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (context === null) {
    throw new Error('useAuth must be used inside AuthProvider.');
  }

  return context;
}
