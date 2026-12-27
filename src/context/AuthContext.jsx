import { createContext, useCallback, useEffect, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { toFriendlyError } from '../utils/errorMessages';

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [user, setUser] = useState(null);
  const [role, setRole] = useState(null);
  const [roleError, setRoleError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sessionExpired, setSessionExpired] = useState(false);

  const resolveRole = useCallback(async (authUser) => {
    if (!authUser || !supabase) {
      setRoleError(null);
      return null;
    }
    try {
      const { data, error } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', authUser.id)
        .single();
      if (error || !data?.role) {
        setRoleError(
          toFriendlyError(
            error,
            'Unable to verify your account permissions. Please try again.'
          )
        );
        return null;
      }
      setRoleError(null);
      return data.role;
    } catch (err) {
      setRoleError(
        toFriendlyError(
          err,
          'Unable to verify your account permissions. Please try again.'
        )
      );
      return null;
    }
  }, []);

  const retryRole = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const nextRole = await resolveRole(user);
    setRole(nextRole);
    setLoading(false);
  }, [user, resolveRole]);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setLoading(false);
      return;
    }

    let active = true;

    async function initAuth() {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (!active) return;

        if (error) {
          setSession(null);
          setUser(null);
          setRole(null);
          setRoleError(null);
        } else {
          const currentSession = data?.session ?? null;
          setSession(currentSession);
          setUser(currentSession?.user ?? null);
          const resolvedRole = await resolveRole(currentSession?.user ?? null);
          if (active) setRole(resolvedRole);
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    initAuth();

    const { data: subscription } = supabase.auth.onAuthStateChange(
      async (event, nextSession) => {
        if (!active) return;

        if (event === 'SIGNED_OUT') {
          setSession(null);
          setUser(null);
          setRole(null);
          setRoleError(null);
          return;
        }

        if (event === 'TOKEN_REFRESHED' && !nextSession) {
          setSessionExpired(true);
        }

        setSession(nextSession ?? null);
        setUser(nextSession?.user ?? null);
        setSessionExpired(false);

        const resolvedRole = await resolveRole(nextSession?.user ?? null);
        if (active) setRole(resolvedRole);
      }
    );

    return () => {
      active = false;
      subscription?.subscription?.unsubscribe();
    };
  }, [resolveRole]);

  const signOut = useCallback(async () => {
    if (!supabase) return { error: null };
    try {
      const { error } = await supabase.auth.signOut();
      if (error) {
        return { error: toFriendlyError(error) };
      }
      setSession(null);
      setUser(null);
      setRole(null);
      setRoleError(null);
      return { error: null };
    } catch (err) {
      return { error: toFriendlyError(err) };
    }
  }, []);

  const clearSessionExpired = useCallback(() => {
    setSessionExpired(false);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        role,
        roleError,
        retryRole,
        loading,
        isAuthenticated: Boolean(session && user),
        sessionExpired,
        clearSessionExpired,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
