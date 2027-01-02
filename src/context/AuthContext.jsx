import { createContext, useCallback, useEffect, useRef, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { switchPushOff } from '../utils/pushDevice';
import { toFriendlyError } from '../utils/errorMessages';
import { LAST_ACTIVITY_STORAGE_KEY } from '../utils/sessionActivity';

export const AuthContext = createContext(null);

export const IDLE_TIMEOUT_MINUTES = 15;
export const IDLE_WARNING_MINUTES = 14;
const ACTIVITY_THROTTLE_MS = 1000;
const SLEEP_CHECK_INTERVAL_MS = 30 * 1000;

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [user, setUser] = useState(null);
  const [role, setRole] = useState(null);
  const [roleError, setRoleError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [signedOut, setSignedOut] = useState(false); // the person chose to log out, in contrast to a session that ended by itself
  const [inactivityWarning, setInactivityWarning] = useState(false);
  const lastActivityRef = useRef(0);
  const inactivityWarningRef = useRef(false);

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
        if (nextSession) setSignedOut(false);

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
      await switchPushOff();
      setSignedOut(true);
      const { error } = await supabase.auth.signOut();
      if (error) {
        setSignedOut(false);
        return { error: toFriendlyError(error) };
      }
      setSession(null);
      setUser(null);
      setRole(null);
      setRoleError(null);
      setInactivityWarning(false);
      inactivityWarningRef.current = false;
      try {
        localStorage.removeItem(LAST_ACTIVITY_STORAGE_KEY);
        // Half-filled forms of this person: names of passengers and places do not stay for the next one on this device.
        for (const k of Object.keys(sessionStorage)) if (/^(ticket|ridemate_\w+)_draft_/.test(k)) sessionStorage.removeItem(k);
      } catch {
        // Ignore storage errors
      }
      return { error: null };
    } catch (err) {
      setSignedOut(false);
      return { error: toFriendlyError(err) };
    }
  }, []);

  const clearSessionExpired = useCallback(() => {
    setSessionExpired(false);
  }, []);

  const stayLoggedIn = useCallback(() => {
    const now = Date.now();
    lastActivityRef.current = now;
    inactivityWarningRef.current = false;
    setInactivityWarning(false);
    try {
      localStorage.setItem(LAST_ACTIVITY_STORAGE_KEY, String(now));
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase || !session || !user) {
      inactivityWarningRef.current = false;
      setInactivityWarning(false);
      return undefined;
    }

    const warningMs = IDLE_WARNING_MINUTES * 60 * 1000;
    const timeoutMs = IDLE_TIMEOUT_MINUTES * 60 * 1000;
    let timerId = null;
    let intervalId = null;
    let cancelled = false;

    const readLastActivity = () => {
      try {
        const raw = localStorage.getItem(LAST_ACTIVITY_STORAGE_KEY);
        const parsed = raw ? Number(raw) : NaN;
        return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
      } catch {
        return null;
      }
    };

    const writeLastActivity = (now) => {
      lastActivityRef.current = now;
      try {
        localStorage.setItem(LAST_ACTIVITY_STORAGE_KEY, String(now));
      } catch {
        // Ignore storage errors
      }
    };

    const expireSessionForInactivity = async () => {
      if (cancelled) return;
      cancelled = true;
      if (timerId) clearTimeout(timerId);
      if (intervalId) clearInterval(intervalId);
      inactivityWarningRef.current = false;
      setInactivityWarning(false);
      try {
        localStorage.removeItem(LAST_ACTIVITY_STORAGE_KEY);
        // Half-filled forms of this person: names of passengers and places do not stay for the next one on this device.
        for (const k of Object.keys(sessionStorage)) if (/^(ticket|ridemate_\w+)_draft_/.test(k)) sessionStorage.removeItem(k);
      } catch {
        // Ignore storage errors
      }
      try {
        await supabase.auth.signOut();
      } catch {
        // Ignore signOut errors during expiration
      }
      setSession(null);
      setUser(null);
      setRole(null);
      setRoleError(null);
      setSessionExpired(true);
    };

    const evaluateInactivity = () => {
      if (cancelled) return;
      const last = readLastActivity() ?? lastActivityRef.current;
      const elapsed = Date.now() - last;

      if (elapsed >= timeoutMs) {
        expireSessionForInactivity();
        return;
      }

      if (timerId) clearTimeout(timerId);

      if (elapsed >= warningMs) {
        inactivityWarningRef.current = true;
        setInactivityWarning(true);
        timerId = setTimeout(evaluateInactivity, timeoutMs - elapsed);
      } else {
        inactivityWarningRef.current = false;
        setInactivityWarning(false);
        timerId = setTimeout(evaluateInactivity, warningMs - elapsed);
      }
    };

    const now = Date.now();
    const existingLast = readLastActivity();
    if (!existingLast) {
      writeLastActivity(now);
    } else {
      lastActivityRef.current = existingLast;
    }
    evaluateInactivity();

    const handleActivity = (event) => {
      // Do not dismiss the 14-minute warning from passive mousemove/scroll
      if (
        inactivityWarningRef.current &&
        (event.type === 'mousemove' || event.type === 'scroll')
      ) {
        return;
      }
      const current = Date.now();
      if (
        !inactivityWarningRef.current &&
        current - lastActivityRef.current < ACTIVITY_THROTTLE_MS
      ) {
        return;
      }
      writeLastActivity(current);
      evaluateInactivity();
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'hidden') return;
      evaluateInactivity();
    };

    const handleStorage = (e) => {
      if (e.key !== LAST_ACTIVITY_STORAGE_KEY) return;
      if (!e.newValue) {
        evaluateInactivity();
        return;
      }
      const next = Number(e.newValue);
      if (Number.isFinite(next) && next > 0) {
        lastActivityRef.current = next;
        evaluateInactivity();
      }
    };

    const events = [
      'mousemove',
      'mousedown',
      'keydown',
      'scroll',
      'touchstart',
      'click',
    ];
    for (const ev of events) {
      window.addEventListener(ev, handleActivity, { passive: true });
    }
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);
    window.addEventListener('storage', handleStorage);
    intervalId = setInterval(evaluateInactivity, SLEEP_CHECK_INTERVAL_MS);

    return () => {
      cancelled = true;
      if (timerId) clearTimeout(timerId);
      if (intervalId) clearInterval(intervalId);
      for (const ev of events) {
        window.removeEventListener(ev, handleActivity);
      }
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.removeEventListener('storage', handleStorage);
    };
  }, [session, user]);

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
        signedOut,
        inactivityWarning,
        stayLoggedIn,
        clearSessionExpired,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
