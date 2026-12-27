import { createContext, useCallback, useEffect, useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { toFriendlyError } from '../utils/errorMessages';

export const AgencyContext = createContext(null);

export function AgencyProvider({ children }) {
  const { isAuthenticated } = useAuth();
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const loadSettings = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase || !isAuthenticated) {
      setSettings(null);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const { data, error: queryError } = await supabase
        .from('agency_settings')
        .select(
          'id, agency_name, phone, email, address, logo_path, payment_qr_path, upi_id, currency'
        )
        .limit(1)
        .maybeSingle();

      if (queryError) {
        setError(toFriendlyError(queryError));
        setSettings(null);
        setLoading(false);
        return;
      }

      if (!data) {
        setSettings(null);
        setLoading(false);
        return;
      }

      let qrCodeUrl = null;
      if (data.payment_qr_path) {
        const { data: signedData } = await supabase.functions.invoke(
          'get_signed_download_url',
          {
            body: {
              bucket: 'agency-assets',
              path: data.payment_qr_path,
            },
          }
        );
        qrCodeUrl = signedData?.signedUrl || null;
      }

      setSettings({
        id: data.id,
        agencyName: data.agency_name,
        phone: data.phone,
        email: data.email,
        address: data.address,
        logoPath: data.logo_path,
        paymentQrPath: data.payment_qr_path,
        qrCodeUrl,
        upiId: data.upi_id,
        currency: data.currency || 'INR',
      });
    } catch (err) {
      setError(toFriendlyError(err));
      setSettings(null);
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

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
