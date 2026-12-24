import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ActorSignature, SessionRecord, UserRole } from '../types';
import {
  changeOwnPassword,
  getCurrentActorSignature,
  login as authLogin,
  logout as authLogout,
  restoreSession,
} from '../services/authService';

interface AuthContextValue {
  session: SessionRecord | null;
  loading: boolean;
  signIn: (username: string, password: string) => Promise<SessionRecord>;
  signOut: () => Promise<void>;
  updatePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  hasRole: (roles: UserRole[]) => boolean;
  getActorSignature: () => ActorSignature;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<SessionRecord | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    restoreSession()
      .then((restored) => {
        if (active) setSession(restored);
      })
      .catch(() => {
        if (active) setSession(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const signIn = useCallback(async (username: string, password: string) => {
    const s = await authLogin(username, password);
    setSession(s);
    return s;
  }, []);

  const signOut = useCallback(async () => {
    await authLogout();
    setSession(null);
  }, []);

  const updatePassword = useCallback(async (currentPassword: string, newPassword: string) => {
    await changeOwnPassword(currentPassword, newPassword);
    setSession((prev) => (prev ? { ...prev, mustChangePassword: false } : null));
  }, []);

  const hasRole = useCallback(
    (roles: UserRole[]) => {
      if (!session) return false;
      return roles.includes(session.role);
    },
    [session]
  );

  const getActorSignature = useCallback(() => getCurrentActorSignature(), []);

  return (
    <AuthContext.Provider
      value={{
        session,
        loading,
        signIn,
        signOut,
        updatePassword,
        hasRole,
        getActorSignature,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
