# Own domain and robot check (CAPTCHA)

Nothing here has been switched on. The website works at https://yatrasetu-travels.netlify.app and keeps that address after an own domain is added.

## Own domain

Example: `www.example.in`. Do the steps in this order, so that nobody is locked out in between.

| No. | Where | What |
| --- | --- | --- |
| 1 | Netlify > Domain management | Add the domain, make it the primary domain, wait for the certificate (HTTPS). |
| 2 | Supabase > Authentication > URL Configuration | Add `https://www.example.in/login` and `https://www.example.in/reset-password` to Redirect URLs. **Keep** the Netlify ones. Then change Site URL to the new domain. |
| 3 | Supabase > Edge Functions > Secrets | `APP_BASE_URL` = `https://www.example.in` for e-mail links and new receipts, and `GEO_EXTRA_ORIGINS` = `https://www.example.in` so that the place search answers the new address. New receipts follow only after `generate_payment_receipt` has been deployed once more. Until then their link stays on the Netlify address, which keeps working. |
| 4 | Netlify > Deploys | Trigger a deploy. The build takes the primary domain from Netlify (`URL`) and writes it into the canonical addresses, the sitemap, `robots.txt`, the link previews and the copied receipt links. |
| 5 | Razorpay > Settings > Website details | Add the new domain. Live payments work only from domains Razorpay knows. The webhook stays on Supabase and does not change. |
| 6 | Brevo > Senders and domains | Only if e-mails should come from the new domain: add the SPF, DKIM and DMARC records at the domain seller, then change `EMAIL_FROM_ADDRESS`. |
| 7 | Google Search Console | Add the domain and hand in `/sitemap.xml`. |
| 8 | Cloudflare Turnstile, if in use | Add the new host name to the widget. |

Not affected: the content policy and other security headers (they say "this website", not a name), the web app on phones (its addresses are relative, but an installed app belongs to the old address and must be installed again), trip-sharing links (made from the address the member is using), and old receipts, whose link points to the Netlify address.

Check afterwards: sign up, the confirmation e-mail, forgotten password, a place search in RideMate, copying a trip link, opening the payment page.

## Robot check with Cloudflare Turnstile (free)

The code is ready and off. It covers log in, sign up, forgotten password, the second confirmation e-mail and "confirm that it is you". Supabase asks Cloudflare whether each answer is real, on the server, with a secret that the website never sees.

**The order matters. If Supabase is switched on first, nobody can log in.**

1. Cloudflare > Turnstile > Add widget. Mode "Managed", host name `yatrasetu-travels.netlify.app` (and the own domain, if there is one). You get a site key and a secret key.
2. Netlify > Environment variables: `VITE_TURNSTILE_SITE_KEY` = the **site** key. Deploy, and check that you can still log in.
3. Supabase > Authentication > Attack Protection > Enable CAPTCHA, provider Turnstile, paste the **secret** key there and nowhere else.
4. Log out and log in once more, on a phone too.

To switch it off: first Supabase, then Netlify.

Not tested yet, because it needs the keys: the real answer of Cloudflare. Tested with a stand-in: every one of these requests carries a fresh ticket, nothing is sent when the check fails, and a ticket the server refuses is explained to the visitor (`src/test/humanCheck.test.js`).
