// Cloudflare Turnstile (free) in front of sign-in, sign-up and password e-mails. Off until VITE_TURNSTILE_SITE_KEY is set.
// The answer is only a ticket: Supabase Auth asks Cloudflare whether it is real, with the secret key that this website never sees.
const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const FAILED = 'HUMAN_CHECK_FAILED';
let loading;

function load() {
  loading ??= new Promise((done, fail) => {
    const script = Object.assign(document.createElement('script'), { src: SCRIPT, async: true });
    script.onload = () => done(window.turnstile);
    script.onerror = () => { loading = undefined; script.remove(); fail(new Error(FAILED)); };
    document.head.append(script);
  });
  return loading;
}

export const humanCheckOn = () => Boolean(import.meta.env.VITE_TURNSTILE_SITE_KEY);

// Most visitors see nothing. When Cloudflare wants a click, its box appears above the page, or inside the dialog that is open.
export async function humanCheck() {
  if (!humanCheckOn()) return {};
  const turnstile = await load();
  const box = Object.assign(document.createElement('div'), { className: 'human-check' });
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', 'Check that you are a person');
  (document.querySelector('dialog[open]') ?? document.body).append(box);
  let id;
  try {
    const captchaToken = await new Promise((done, fail) => {
      const stop = () => fail(new Error(FAILED));
      id = turnstile.render(box, { sitekey: import.meta.env.VITE_TURNSTILE_SITE_KEY, appearance: 'interaction-only', callback: done, 'error-callback': stop, 'timeout-callback': stop, 'unsupported-callback': stop });
    });
    return { captchaToken };
  } finally {
    if (id !== undefined) turnstile.remove(id);
    box.remove();
  }
}
