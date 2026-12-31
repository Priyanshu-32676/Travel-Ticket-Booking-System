import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import RideAdminCommunication from '../components/ridemate/RideAdminCommunication';
import RideInvite from '../components/ridemate/RideInvite';
import RideNoticeSettings from '../components/ridemate/RideNoticeSettings';
import RidePhoneCode from '../components/ridemate/RidePhoneCode';
import { AskHost } from '../components/ridemate/ui';
import * as service from '../services/rideNoticeService';
import { deviceLabel, pushSupport } from '../utils/pushDevice';
import { tripText, whatsAppLink } from '../utils/rideShare';

const db = vi.hoisted(() => ({ rpc: vi.fn(), functions: { invoke: vi.fn() } }));
vi.mock('../lib/supabase', () => ({ supabase: db, isSupabaseConfigured: true }));
vi.mock('../services/rideNoticeService', async (original) => {
  const real = await original();
  return { ...real, ...Object.fromEntries(['getNoticeSettings', 'setNoticeSetting', 'getMyInvite', 'sendPhoneCode', 'confirmPhoneCode', 'getSmsState', 'getCommunication', 'setCommunication', 'getDeliveries', 'retryDelivery', 'getUnpaidRides', 'sendAnnouncement', 'sendTestNotice'].map((k) => [k, vi.fn()])) };
});
const CHOICES = { rides: true, chat: true, email: true, push: true, promotions: false, email_on: true, sms_on: false, push_key: 'BP4z', devices: [] };
const ok = (data) => ({ data, error: null });
beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); service.getNoticeSettings.mockResolvedValue(ok(CHOICES)); });

describe('settings of a member', () => {
  const subscription = { endpoint: 'https://fcm.googleapis.com/fcm/send/me', toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/me', keys: { p256dh: 'k', auth: 'a' } }), unsubscribe: vi.fn().mockResolvedValue(true) };
  function browser({ permission = 'default', answer = 'granted' } = {}) {
    let now = null;
    const pushManager = { getSubscription: vi.fn(async () => now), subscribe: vi.fn(async () => { now = subscription; return now; }) };
    const registration = { pushManager };
    vi.stubGlobal('PushManager', class {}); vi.stubGlobal('Notification', { permission, requestPermission: vi.fn().mockResolvedValue(answer) });
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { getRegistration: async () => registration, ready: Promise.resolve(registration) } });
    return pushManager;
  }
  afterEach(() => { vi.unstubAllGlobals(); delete navigator.serviceWorker; });

  it('keeps promotions off until the member asks, and explains what is always sent', async () => {
    service.setNoticeSetting.mockResolvedValue(ok({ ...CHOICES, promotions: true }));
    render(<RideNoticeSettings />);
    const news = await screen.findByRole('switch', { name: 'Offers and news' });
    expect(news).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByText(/Payments and refunds, cancelled or changed rides/)).toBeInTheDocument();
    fireEvent.click(news);
    await waitFor(() => expect(news).toHaveAttribute('aria-checked', 'true'));
    expect(service.setNoticeSetting).toHaveBeenCalledWith('promotions', true);
  });
  it('asks the browser only after a tap, and saves the device', async () => {
    const push = browser();
    db.rpc.mockResolvedValue(ok({ ...CHOICES, devices: [{ endpoint: subscription.endpoint, label: 'Chrome' }] }));
    render(<RideNoticeSettings />);
    const button = await screen.findByRole('button', { name: 'Turn on for this device' });
    expect(Notification.requestPermission).not.toHaveBeenCalled();
    fireEvent.click(button);
    expect(await screen.findByRole('button', { name: 'Turn off on this device' })).toBeInTheDocument();
    expect(push.subscribe).toHaveBeenCalledWith(expect.objectContaining({ userVisibleOnly: true }));
    expect(db.rpc).toHaveBeenCalledWith('save_ride_push_device', expect.objectContaining({ p_endpoint: subscription.endpoint, p_p256dh: 'k', p_auth: 'a' }));
  });
  it('saves nothing when the browser says no', async () => {
    const push = browser({ answer: 'denied' });
    render(<RideNoticeSettings />);
    fireEvent.click(await screen.findByRole('button', { name: 'Turn on for this device' }));
    await waitFor(() => expect(Notification.requestPermission).toHaveBeenCalled());
    expect(push.subscribe).not.toHaveBeenCalled(); expect(db.rpc).not.toHaveBeenCalled();
  });
  it('makes no promise where notices do not work', async () => {
    render(<RideNoticeSettings />);
    expect(await screen.findByText(/does not support notices/)).toBeInTheDocument();
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605 Safari/604');
    expect([pushSupport(), deviceLabel()]).toEqual(['install', 'Safari on iPhone']);
    vi.restoreAllMocks();
    browser({ permission: 'denied' }); expect(pushSupport()).toBe('denied');
  });
});

describe('sharing', () => {
  it('opens WhatsApp with a ready text, and with a number only when it is a valid one', () => {
    expect(whatsAppLink('a & b')).toBe('https://wa.me/?text=a%20%26%20b');
    expect(whatsAppLink('x', '+91 98765 43210')).toBe('https://wa.me/919876543210?text=x');
    expect(whatsAppLink('x', '112')).toBe('https://wa.me/?text=x');
    const text = tripText({ booking_reference: 'RB-1', role: 'passenger', departure_at: '2027-01-10T04:30:00Z', pickup_name: 'Gate', drop_name: 'Station', vehicle: 'Silver Swift', registration: 'AP39GH7890', other: { name: 'Arjun' }, start_code: '482913' }, 'https://x.test/trip#t');
    expect(text).toMatch(/RB-1[\s\S]*Gate to Station[\s\S]*Arjun[\s\S]*Follow the trip: https:\/\/x\.test/);
    expect(text).not.toMatch(/482913/); // the start code belongs to the passenger alone
  });
  it('gives an invitation link without a reward, and remembers whose link was opened', async () => {
    service.getMyInvite.mockResolvedValue(ok({ code: 'ab12cd34ef', joined: 1, communities: [{ id: 'k1', name: 'Sample College' }] }));
    render(<RideInvite />);
    expect(await screen.findByLabelText('Your link')).toHaveValue(`${window.location.origin}/ridemate?invite=ab12cd34ef`);
    expect(screen.getByRole('link', { name: 'Invite to Sample College' }).href).toContain('https://wa.me/?text=');
    expect(screen.getByText(/there is no reward/)).toBeInTheDocument();
    service.rememberInvite('<script>'); expect(service.invitedBy()).toBeNull();
    service.rememberInvite('ab12cd34ef'); expect(service.invitedBy()).toBe('ab12cd34ef');
    db.rpc.mockResolvedValue(ok(true));
    await service.spendInvite(); await service.spendInvite();
    expect(db.rpc.mock.calls).toEqual([['use_ride_invite', { p_code: 'ab12cd34ef' }]]);
  });
});

it('offers a code by SMS only when a provider is connected, and trusts only the database', async () => {
  const done = vi.fn();
  const { container, unmount } = render(<RidePhoneCode onDone={done} />);
  await waitFor(() => expect(service.getNoticeSettings).toHaveBeenCalled());
  expect(container).toBeEmptyDOMElement(); unmount();
  service.getNoticeSettings.mockResolvedValue(ok({ ...CHOICES, sms_on: true }));
  service.sendPhoneCode.mockResolvedValue(ok({ sent: true, ends_with: '3210' }));
  service.confirmPhoneCode.mockResolvedValueOnce(ok({ confirmed: false, ended: false })).mockResolvedValueOnce(ok({ confirmed: true }));
  render(<RidePhoneCode onDone={done} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Send a code by SMS' }));
  for (const code of ['111111', '123456']) {
    fireEvent.change(await screen.findByLabelText(/ending in 3210/), { target: { value: code } });
    expect(done).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(service.confirmPhoneCode).toHaveBeenLastCalledWith(code));
  }
  await waitFor(() => expect(done).toHaveBeenCalled());
});

describe('the page of an administrator', () => {
  const data = { email: true, push: true, push_ready: true, sms: false, unpaid_limit: 0, unpaid_days: 7, super: true, notices: 4, unread: 1, counts: { email_delivered: 3, email_failed: 1 }, members: { all: 5, with_device: 1, promotions_on: 0, email_off: 0, rides_off: 0, chat_off: 0 }, jobs: [], runs: [], announcements: [], unpaid: { rides: 0, members: 0, paise: 0 } };
  const open = async (more) => {
    service.getCommunication.mockResolvedValue(ok({ ...data, ...more })); service.getUnpaidRides.mockResolvedValue(ok([]));
    service.getDeliveries.mockResolvedValue(ok([{ id: 'd1', channel: 'email', status: 'failed', outcome: null, error: 'EMAIL_NOT_CONFIGURED', title: 'Your seat is confirmed', member: 'Priya', created_at: new Date().toISOString() }]));
    render(<MemoryRouter><RideAdminCommunication onMember={() => {}} /><AskHost /></MemoryRouter>);
    await screen.findByText('Messages of the last 30 days');
  };
  it('shows only what the history holds, and says when no provider is connected', async () => {
    await open();
    expect(screen.getByText('Nothing sent yet.')).toBeInTheDocument(); // browser notices: no row, no number
    expect(await screen.findByText(/No e-mail provider is connected/)).toBeInTheDocument();
    service.retryDelivery.mockResolvedValue(ok(null));
    fireEvent.click(screen.getByRole('button', { name: 'Send again' }));
    await waitFor(() => expect(service.retryDelivery).toHaveBeenCalledWith('d1'));
  });
  it('does not switch on SMS codes without the secrets of a provider', async () => {
    await open();
    service.getSmsState.mockResolvedValue(ok({ ready: false, missing: ['MSG91_AUTH_KEY'] }));
    fireEvent.click(screen.getByRole('switch', { name: 'Codes by SMS' }));
    await waitFor(() => expect(service.getSmsState).toHaveBeenCalled());
    expect(service.setCommunication).not.toHaveBeenCalled();
  });
  it('lets only a Super Admin write to members or change a rule', async () => {
    await open({ super: false });
    expect(screen.queryByRole('button', { name: 'Write one' })).toBeNull(); expect(screen.queryByRole('button', { name: 'Change rule' })).toBeNull();
    screen.getAllByRole('switch').forEach((s) => expect(s).toBeDisabled());
  });
  it('sends an announcement once it is written', async () => {
    await open();
    service.sendAnnouncement.mockResolvedValue(ok({ id: 'a', recipients: 5 }));
    fireEvent.click(screen.getByRole('button', { name: 'Write one' }));
    const form = within(await screen.findByRole('dialog', { name: 'New announcement' }));
    fireEvent.change(form.getByLabelText('Title'), { target: { value: 'New meeting point' } });
    fireEvent.change(form.getByLabelText('Text'), { target: { value: 'At the main gate from Monday.' } });
    fireEvent.click(form.getByRole('button', { name: 'Send now' }));
    await waitFor(() => expect(service.sendAnnouncement).toHaveBeenCalledWith({ kind: 'service', audience: 'everyone', title: 'New meeting point', body: 'At the main gate from Monday.', link: '' }));
  });
});

describe('the service worker', () => {
  const on = {}, shown = vi.fn().mockResolvedValue(), opened = vi.fn();
  const worker = { location: { origin: 'https://site.test' }, addEventListener: (k, f) => { (on[k] ??= []).push(f); }, registration: { showNotification: shown }, clients: { matchAll: async () => [], openWindow: opened }, skipWaiting: vi.fn() };
  new Function('self', 'caches', 'fetch', readFileSync('public/sw.js', 'utf8'))(worker, {}, vi.fn());
  const fire = async (kind, e) => { let work; on[kind][0]({ ...e, waitUntil: (p) => { work = p; } }); await work; };
  it('shows a notice, still answers when offline, and opens only our own pages', async () => {
    await fire('push', { data: { json: () => ({ title: 'New message', body: 'Open the chat', link: '/customer/ridemate/messages', tag: 'n1' }) } });
    expect(shown).toHaveBeenCalledWith('New message', expect.objectContaining({ tag: 'n1', data: { link: '/customer/ridemate/messages' } }));
    const tap = (link) => fire('notificationclick', { notification: { close: vi.fn(), data: { link } } });
    await tap('/customer/ridemate/messages'); expect(opened).toHaveBeenCalledWith('https://site.test/customer/ridemate/messages');
    await tap('https://evil.test/x'); await tap('//evil.test'); expect(opened).toHaveBeenCalledTimes(1);
    expect(on.fetch).toHaveLength(1);
  });
});
