import { createContext, useContext } from 'react';

// What the frame around all pages of a customer knows. The RideMate part hands its numbers up, so that the one header can show them.
export const ShellContext = createContext({ shared: false, unread: 0, ride: {}, setRide: () => {} });
export const useShell = () => useContext(ShellContext);
