# yaarido.in and the robot check (CAPTCHA)

State on 1 January 2027: `yaarido.in` is bought at GoDaddy and on hold until the identity check (KYC) is approved. The website works at https://yatrasetu-travels.netlify.app and keeps that address afterwards too.

## Already prepared
| What | How it follows |
| --- | --- |
| Canonical addresses, sitemap, `robots.txt`, link previews, structured data | The build takes the primary domain from Netlify (`URL`). One new deploy after step 3 is enough |
| Place search and maps (`ridemate_geo`) | `https://yaarido.in` and `https://www.yaarido.in` are allowed already |
| Confirmation and password links | Made from the address the visitor is using. Supabase has to know it (step 4) |
| Links in e-mails, address on new receipts | The secret `APP_BASE_URL` (step 5) |
| Security headers | They say "this website", so nothing changes |
| Razorpay webhook | Stays on Supabase, nothing to change |
| Ola Maps and Geoapify | Called by our server only, so they have no list of websites |
| Android app | `domain` in `brand.json` (step 8) |

Not used: sign-in with Google or others (no OAuth callback), Cloudflare Turnstile (off).

## Steps for the owner, in this order
**1. GoDaddy: wait for the end of the hold.** Finish the KYC (My Products > Domains > yaarido.in) and confirm the owner e-mail. Until then no DNS record has an effect.

**2. Netlify: add the domain.** Project `yatrasetu-travels` > Domain management > Add a domain > `yaarido.in`, together with `www.yaarido.in`. Set `yaarido.in` as the **primary domain**. Netlify then sends `www` to it.

**3. GoDaddy: DNS records.** My Products > yaarido.in > DNS. First delete the "Parked" A record for `@` and an existing CNAME for `www`. Then add:

| Type | Name | Value | TTL |
| --- | --- | --- | --- |
| A | `@` | `75.2.60.5` | 1 hour |
| CNAME | `www` | `yatrasetu-travels.netlify.app` | 1 hour |

These are the values of the [Netlify guide for other DNS providers](https://docs.netlify.com/manage/domains/configure-domains/configure-external-dns/). They were not read from the project itself, because that needs the owner's sign-in. **Netlify shows the values for this project next to the domain ("Pending DNS verification"). If they differ, Netlify's page is right.** If it asks for a TXT record to prove ownership, add that one too. Leave other records (NS, SOA) alone.

Then in Netlify: HTTPS > Verify DNS configuration. The certificate is free and comes by itself, sometimes only after some hours. When https://yaarido.in opens without a warning: Deploys > Trigger deploy.

**4. Supabase > Authentication > URL Configuration.** Add to Redirect URLs and **keep** the Netlify ones:
```
https://yaarido.in/login
https://yaarido.in/reset-password
https://www.yaarido.in/login
https://www.yaarido.in/reset-password
```
Then set Site URL to `https://yaarido.in`.

**5. Supabase > Edge Functions > Secrets.** `APP_BASE_URL` = `https://yaarido.in`. Do this only after step 3 works, because every e-mail and new receipt then points there. Then deploy `generate_payment_receipt` once more.

**6. Razorpay > Account & Settings > Website and app details.** Add `https://yaarido.in`. Live payments work only from websites Razorpay has accepted. Until then, pay on the Netlify address. Change the business name and logo of the payment window there too.

**7. Brevo > Senders.** Add `yaaridotravel@gmail.com`, enter the code from that inbox, then set the Supabase secret `EMAIL_FROM_ADDRESS` to it. **A domain does not include a mailbox.** For an address like `support@yaarido.in` you need a mail service, and Brevo needs its SPF, DKIM and DMARC records at GoDaddy. Mail sent through Brevo from a Gmail address lands in spam more often.

**8. Android.** `domain` in `brand.json` = `yaarido.in`, new build. Do this before the first upload to Google Play.

**9. Google Search Console.** Add the domain and hand in `https://yaarido.in/sitemap.xml`.

## What changes for users
- Everyone signs in once more on the new address, because a browser keeps the sign-in per address.
- Browser notices have to be switched on once more there.
- A website installed on a phone belongs to the old address and is installed again.
- Old receipts and links point to the Netlify address, which goes on working. Do not delete that project.

## Check afterwards
Sign up, confirmation e-mail, forgotten password, place search in RideMate, copying a trip link, opening the payment window without paying, an old receipt at `/verify-receipt`, `www` leading to `yaarido.in`.

## Way back
Remove `APP_BASE_URL`, set Site URL in Supabase to the Netlify address, and make the Netlify address primary again. No data is affected.

## Robot check with Cloudflare Turnstile (free)

The code is ready and off. It covers log in, sign up, forgotten password, the second confirmation e-mail and "confirm that it is you". Supabase asks Cloudflare whether each answer is real, on the server, with a secret that the website never sees.

**The order matters. If Supabase is switched on first, nobody can log in.**

1. Cloudflare > Turnstile > Add widget. Mode "Managed", host names `yatrasetu-travels.netlify.app` and `yaarido.in`. You get a site key and a secret key.
2. Netlify > Environment variables: `VITE_TURNSTILE_SITE_KEY` = the **site** key. Deploy, and check that you can still log in.
3. Supabase > Authentication > Attack Protection > Enable CAPTCHA, provider Turnstile, paste the **secret** key there and nowhere else.
4. Log out and log in once more, on a phone too.

To switch it off: first Supabase, then Netlify.

Not tested yet, because it needs the keys: the real answer of Cloudflare. Tested with a stand-in: every one of these requests carries a fresh ticket, nothing is sent when the check fails, and a ticket the server refuses is explained to the visitor (`src/test/humanCheck.test.js`).
