import { createContext, useContext } from 'react';

// Filled by RideMateLayout. Pages also work without it (tests render them alone).
// flags: undefined while loading. counts: { messages, notifications, booking_requests, invites }.
export const RideContext = createContext({ flags: undefined, counts: {}, refreshCounts: () => {}, role: 'passenger' });
export const useRide = () => useContext(RideContext);
