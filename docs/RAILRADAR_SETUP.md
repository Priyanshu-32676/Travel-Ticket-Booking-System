# RailRadar train tools

The customer sidebar and the Train details booking form link to Train tools. The existing booking, payment and cancellation flows are unchanged. The admin dashboard shows estimated API usage.

## Configure

1. Rotate any API key shared in chat or otherwise exposed. Create a new key in the RailRadar dashboard.
2. Provision an Upstash Redis database with its HTTPS REST URL and token. Use a dedicated database for this application. Redis is required for shared caching, deduplication and quota enforcement.
3. Set these **Supabase Edge Function secrets** using the dashboard or an ignored local secrets file. Never use a `VITE_` prefix for them.

   ```text
   RAILRADAR_API_KEY=
   RAILRADAR_REDIS_REST_URL=
   RAILRADAR_REDIS_REST_TOKEN=
   ```

4. Deploy `railradar` to the intended Supabase project with JWT verification enabled. For example, using the CLI with the intended project selected

   ```bash
   npx supabase secrets set --env-file .env.railradar.local --project-ref <project-ref>
   npx supabase functions deploy railradar --project-ref <project-ref>
   ```

   Create `.env.railradar.local` privately with only the three variables above. The existing Git ignore rules exclude `.env.*`.
5. Deploy the frontend normally. Sign in as a customer and open **Train tools**. Search explicitly to make an enquiry. Sign in as an admin to view usage.

## Data and limits

- The proxy uses the [documented RailRadar endpoints](https://railradar.in/docs) and validates all inputs. The key remains on the server. Only verified customer and admin accounts can call it, and usage is restricted to admins.
- Redis coordinates identical requests across function instances. Live status is fresh for 90 seconds, schedules and routes for 24 hours, delay reports for 6 hours, and reservation enquiries use shorter caches. PNR results are retained for up to 30 seconds. Use a trusted Redis instance and restrict access to its token.
- The proxy conservatively caps outbound attempts at 30 per UTC clock minute and 500 per UTC calendar month. RailRadar counts its monthly quota from the billing period start. The provider's remaining-month header is also tracked when returned. The admin figure is an estimate for this proxy and excludes calls made elsewhere.
- Stale cached non-PNR data can be shown for up to an additional hour during outages or quota exhaustion. The interface labels it. Redis failures fail closed to protect the quota.
- RailRadar's documented live response supplies reported station information. The map identifies the reported station rather than claiming an exact GPS fix. GeoJSON is drawn only when supplied. ETA is a timetable-based estimate using the reported delay. No trained ML model is configured, so no AI prediction or confidence is shown.
- PNR, fare and availability information should be confirmed through official IRCTC channels. This integration does not book or cancel tickets.

## Stations and airports in the booking form

- From and To of a train request search by station name or code. About 120 well-known stations are part of the website (`src/utils/placeSearch.js`) and appear at once. All others come from the public function `railradar_public`, operation `stations`.
- The function loads the complete list (`/v1/legacy/stations/all-kvs`) once, keeps it in Redis for 30 days and answers a question with at most eight matches. That is about one RailRadar request a month. The RailRadar terms (section 7) allow showing the data but not handing it out in bulk, so the complete list is neither in this repository nor sent to browsers.
- From and To of a flight request search in `src/data/airports.json`, about 4,000 airports with scheduled flights, made with `node scripts/airports.mjs <airports.csv>` from the public domain data of [OurAirports](https://ourairports.com/data/). The file loads when somebody types into the field.
- Both fields stay free text. If the service does not answer, the well-known stations and the typed name still work.

## References

- [RailRadar API reference](https://railradar.in/docs)
- [RailRadar rate limits](https://railradar.in/docs/rate-limits)
- [RailRadar pricing](https://railradar.in/pricing)
- [Upstash Redis REST compatibility](https://upstash.com/docs/redis/overall/compatibility)
