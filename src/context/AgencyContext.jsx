import { createContext, useState } from 'react';

export const AgencyContext = createContext(null);

export function AgencyProvider({ children }) {
  // Agency settings will be fetched from Supabase once Member 1 provides
  // docs/DATABASE_SCHEMA.md and docs/BACKEND_CONTRACT.md.
  const [settings] = useState(null);
  const [loading] = useState(false);
  const [error] = useState(null);

  return (
    <AgencyContext.Provider
      value={{
        settings,
        loading,
        error,
      }}
    >
      {children}
    </AgencyContext.Provider>
  );
}
