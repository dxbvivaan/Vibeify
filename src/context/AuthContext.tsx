import React, { createContext, useContext } from 'react';
import type { UserProfile } from '../types/music';

interface AuthContextValue {
  user: UserProfile;
  activeUid: string;
}

const DEFAULT_USER: UserProfile = {
  uid: 'guest',
  displayName: 'You',
  photoURL: null,
};

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return (
    <AuthContext.Provider
      value={{
        user: DEFAULT_USER,
        activeUid: DEFAULT_USER.uid,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
