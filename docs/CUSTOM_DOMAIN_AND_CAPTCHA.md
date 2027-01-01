# yaarido.in and the robot check (CAPTCHA)

State on 1 January 2027: https://yaarido.in works, with a free certificate, and `www.yaarido.in` belongs to it. DNS is managed by Netlify: GoDaddy points to the four Netlify name servers. https://yatrasetu-travels.netlify.app sends everybody to the same page on https://yaarido.in (`netlify.toml`). Open: steps 1 (KYC), 6 (the word from Razorpay) and 7.

## Already prepared
| What | How it follows |
| --- | --- |
| Canonical addresses, sitemap, `robots.txt`, link previews, structured data | The build takes the primary domain from Netlify (`URL`). One new deploy after step 3 is enough |
| Place search and maps (`ridemate_geo`) | `https://yaarido.in` is allowed. Other addresses, for example of a developer, go into the secret `GEO_EXTRA_ORIGINS` |
| Confirmation and password links | Made from the address the visitor is using. Supabase has to know it (step 4) |
| Links in e-mails, address on new receipts | `DOMAIN` in `supabase/functions/_shared/brand.ts`, the same as in `brand.json` |
| Security headers | They say "this website", so nothing changes |
| Razorpay webhook | Stays on Supabase, nothing to change |
| Ola Maps and Geoapify | Called by our server only, so they have no list of websites |
| Android app | `domain` in `brand.json` (step 8) |

Not used: sign-in with Google or others (no OAuth callback), Cloudflare Turnstile (off).

## Steps for the owner, in this order
**1. GoDaddy: wait for the end of the hold.** Finish the KYC (My Products > Domains > yaarido.in) and confirm the owner e-mail. Until then no DNS record has an effect.

**2. Netlify: add the domain.** Project `yatrasetu-travels` > Domain management > Add a domain > `yaarido.in`, together with `www.yaarido.in`. Set `yaarido.in` as the **primary domain**. Netlify then sends `www` to it.

**3. DNS (done).** The project uses Netlify DNS. At GoDaddy, My Products > yaarido.in > DNS > Nameservers holds the four names from Netlify > Domains > yaarido.in. Netlify made the records for `yaarido.in` and `www` itself. **New DNS records, such as those for e-mail, are added in Netlify, not at GoDaddy.** Leave DNSSEC at GoDaddy off.

**4. Supabase > Authentication > URL Configuration (done).** Add to Redirect URLs and **keep** the Netlify ones:
```
https://yaarido.in/login
https://yaarido.in/reset-password
https://www.yaarido.in/login
https://www.yaarido.in/reset-password
```
Then set Site URL to `https://yaarido.in`.

**5. Links in e-mails and on receipts (done).** They use `yaarido.in` without a setting. The secret `APP_BASE_URL` is needed only for a test project; if it still names the Netlify address, it is ignored.

**6. Razorpay > Account & Settings > Website and app details.** `https://yaarido.in` was handed in on 1 January 2027. Live payments work only from websites Razorpay has accepted. A live train payment from `yaarido.in` went through on 1 January 2027 at 05:02. Look there now and then until it says accepted.

**7. Brevo > Senders.** Add `yaaridotravel@gmail.com`, enter the code from that inbox, then set the Supabase secret `EMAIL_FROM_ADDRESS` to it. **A domain does not include a mailbox.** For an address like `support@yaarido.in` you need a mail service, and Brevo needs its SPF, DKIM and DMARC records in the DNS zone (Netlify). Mail sent through Brevo from a Gmail address lands in spam more often.

**8. Android (done).** `domain` in `brand.json` = `yaarido.in`, new build. Do this before the first upload to Google Play.

**9. Google Search Console (done).** Add the domain and hand in `https://yaarido.in/sitemap.xml`.

## What changes for users
- Everyone signs in once more on the new address, because a browser keeps the sign-in per address.
- Browser notices have to be switched on once more there.
- A website installed on a phone belongs to the old address and is installed again.
- Old receipts and links point to the Netlify address, which leads to the same page here. Do not delete that project.

## Check afterwards
Sign up, confirmation e-mail, forgotten password, place search in RideMate, copying a trip link, opening the payment window without paying, an old receipt at `/verify-receipt`, `www` leading to `yaarido.in`.

## Way back
Remove the two redirects for the Netlify address at the top of `netlify.toml`, change `DOMAIN` and `domain`, set Site URL in Supabase to the Netlify address, and make the Netlify address primary again. Browsers remember a permanent redirect, so this takes a while to reach everybody. No data is affected.

## Robot check with Cloudflare Turnstile (free)

The code is ready and off. It covers log in, sign up, forgotten password, the second confirmation e-mail and "confirm that it is you". Supabase asks Cloudflare whether each answer is real, on the server, with a secret that the website never sees.

**The order matters. If Supabase is switched on first, nobody can log in.**

1. Cloudflare > Turnstile > Add widget. Mode "Managed", host name `yaarido.in`. You get a site key and a secret key.
2. Netlify > Environment variables: `VITE_TURNSTILE_SITE_KEY` = the **site** key. Deploy, and check that you can still log in.
3. Supabase > Authentication > Attack Protection > Enable CAPTCHA, provider Turnstile, paste the **secret** key there and nowhere else.
4. Log out and log in once more, on a phone too.

To switch it off: first Supabase, then Netlify.

Not tested yet, because it needs the keys: the real answer of Cloudflare. Tested with a stand-in: every one of these requests carries a fresh ticket, nothing is sent when the check fails, and a ticket the server refuses is explained to the visitor (`src/test/humanCheck.test.js`).
