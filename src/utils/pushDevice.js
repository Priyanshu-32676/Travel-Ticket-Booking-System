import { supabase } from '../lib/supabase';

// Browser notices on this device. The browser's own question appears only after the member taps a button.
const wait = (promise, ms) => Promise.race([promise, new Promise((resolve) => { setTimeout(resolve, ms, null); })]);
const keyBytes = (key) => Uint8Array.from(atob(key.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

export function deviceLabel(ua = navigator.userAgent) {
  const browser = /Edg/.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /OPR/.test(ua) ? 'Opera' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'Browser';
  const system = /Android/.test(ua) ? 'Android' : /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
  return system ? `${browser} on ${system}` : browser;
}
// 'install': an iPhone allows notices only for a website on the home screen.
export function pushSupport() {
  if ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) return Notification.permission === 'denied' ? 'denied' : 'ready';
  return /iPhone|iPad/.test(navigator.userAgent) ? 'install' : 'none';
}
export async function currentPush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null;
  const registration = await wait(navigator.serviceWorker.getRegistration(), 3000);
  return registration?.pushManager ? registration.pushManager.getSubscription() : null;
}
export async function switchPushOn(key) {
  if (await Notification.requestPermission() !== 'granted') return { error: 'Your browser did not allow notices. You can change this in the settings of the browser.' };
  const registration = await wait(navigator.serviceWorker.ready, 8000);
  if (!registration) return { error: 'This browser is not ready yet. Reload the page and try again.' };
  try {
    const old = await registration.pushManager.getSubscription();
    const made = old ?? await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
    const { endpoint, keys } = made.toJSON();
    const { data, error } = await supabase.rpc('save_ride_push_device', { p_endpoint: endpoint, p_p256dh: keys.p256dh, p_auth: keys.auth, p_label: deviceLabel() });
    if (error) { await made.unsubscribe(); return { error: error.message.replace(/^[A-Z_]+:\s*/, '') }; }
    return { data };
  } catch { return { error: 'This browser could not switch on notices. Private windows and some browsers do not allow it.' }; }
}
// Also called when a member logs out, so that the next person on this device sees nothing of theirs.
export async function switchPushOff() {
  try {
    const now = await currentPush();
    if (!now) return;
    await wait(supabase.rpc('delete_ride_push_device', { p_endpoint: now.endpoint }), 3000);
    await now.unsubscribe();
  } catch { /* logging out never waits for this */ }
}
