import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({ signUp: vi.fn(), signInWithPassword: vi.fn(), resetPasswordForEmail: vi.fn(), resend: vi.fn() }));
vi.mock('../lib/supabase', () => ({ isSupabaseConfigured: true, supabase: { auth } }));

let service;
beforeEach(async () => { vi.resetModules(); Object.values(auth).forEach((f) => f.mockReset().mockResolvedValue({ data: {}, error: null })); service = await import('../services/authService'); });
afterEach(() => { vi.unstubAllEnvs(); delete window.turnstile; document.head.querySelectorAll('script').forEach((s) => s.remove()); });

// Stands in for the script of Cloudflare: "loads" as soon as it is added to the page.
function cloudflare(answer) {
  vi.stubEnv('VITE_TURNSTILE_SITE_KEY', 'sample-site-key');
  window.turnstile = { remove: vi.fn(), render: vi.fn((box, o) => { queueMicrotask(() => answer(o)); return 'w1'; }) };
  const watch = new MutationObserver((l) => l.forEach((m) => m.addedNodes.forEach((n) => n.tagName === 'SCRIPT' && n.onload())));
  watch.observe(document.head, { childList: true });
  return () => watch.disconnect();
}

it('does nothing, and loads nothing, without a site key', async () => {
  await service.signInWithEmailOrPhone({ identifier: 'a@example.com', password: 'x' });
  expect(auth.signInWithPassword.mock.calls[0][0].options).toEqual({});
  expect(document.head.querySelector('script')).toBeNull();
});

it('sends a fresh ticket with every sign-in, sign-up, password e-mail and confirmation e-mail', async () => {
  let n = 0;
  const end = cloudflare((o) => o.callback(`ticket-${++n}`));
  await service.signInWithEmailOrPhone({ identifier: 'a@example.com', password: 'x' });
  await service.registerCustomer({ fullName: 'A', email: 'a@example.com', phone: '9000000000', password: 'x' });
  await service.requestPasswordReset('a@example.com');
  await service.resendVerificationEmail('a@example.com');
  end();
  expect(auth.signInWithPassword.mock.calls[0][0].options.captchaToken).toBe('ticket-1');
  expect(auth.signUp.mock.calls[0][0].options).toMatchObject({ captchaToken: 'ticket-2', data: { full_name: 'A' } });
  expect(auth.resetPasswordForEmail.mock.calls[0][1]).toMatchObject({ captchaToken: 'ticket-3', redirectTo: expect.stringContaining('/reset-password') });
  expect(auth.resend.mock.calls[0][0].options.captchaToken).toBe('ticket-4');
  expect(window.turnstile.remove).toHaveBeenCalledTimes(4);
  expect(document.querySelector('.human-check')).toBeNull();
});

it('does not sign in when the check fails, and says why', async () => {
  const end = cloudflare((o) => o['error-callback']());
  const { error } = await service.signInWithEmailOrPhone({ identifier: 'a@example.com', password: 'x' });
  end();
  expect(auth.signInWithPassword).not.toHaveBeenCalled();
  expect(error).toMatch(/could not check that you are a person/);
});

it('explains a ticket the server refused', async () => {
  auth.signInWithPassword.mockResolvedValue({ data: null, error: { message: 'captcha protection: request disallowed (invalid-input-response)' } });
  const { error } = await service.signInWithEmailOrPhone({ identifier: 'a@example.com', password: 'x' });
  expect(error).toMatch(/could not check that you are a person/);
});
