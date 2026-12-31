import { createContext, useCallback, useEffect, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { toFriendlyError } from '../utils/errorMessages';

export const AgencyContext = createContext(null);

export function AgencyProvider({ children }) {
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadSettings = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) {
      setSettings(null);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const { data, error: rpcError } = await supabase.rpc(
        'get_public_agency_info'
      );

      if (rpcError) {
        setError(toFriendlyError(rpcError));
        setSettings(null);
        setLoading(false);
        return;
      }

      if (!data || Object.keys(data).length === 0) {
        setSettings(null);
        setLoading(false);
        return;
      }

      setSettings({
        agencyName: data.agency_name || '',
        phone: data.phone || '',
        email: data.email || '',
        address: data.address || '',
        logoPath: data.logo_path || '',
        tatkalCustomerCutOffLabel: data.tatkal_customer_cutoff_label || '',
        tatkalMaxPassengers: data.tatkal_max_passengers || 4,
        termsText: data.terms_and_conditions || '',
        privacyText: data.privacy_policy || '',
        refundText: data.refund_policy || '',
        paymentInstructions: data.payment_instructions || '',
        busEnabled: data.bus_enabled === true,
        site: data.site || {},
        campaigns: data.campaigns || [],
        currency: 'INR',
      });
    } catch (err) {
      setError(toFriendlyError(err));
      setSettings(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  return (
    <AgencyContext.Provider
      value={{
        settings,
        loading,
        error,
        retry: loadSettings,
      }}
    >
      {children}
    </AgencyContext.Provider>
  );
}
