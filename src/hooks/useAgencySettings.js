import { useContext } from 'react';
import { AgencyContext } from '../context/AgencyContext';

export function useAgencySettings() {
  const ctx = useContext(AgencyContext);
  if (!ctx) {
    throw new Error('useAgencySettings must be used within an AgencyProvider');
  }
  return ctx;
}
