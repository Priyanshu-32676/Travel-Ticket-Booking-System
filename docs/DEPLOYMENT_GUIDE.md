# Deployment Guide — YatraSetu Travels

1. Link project: `npx supabase link --project-ref fzrmbcinmqgiwwjirnax`
2. Push migrations: `npx supabase db push --remote`
3. Deploy Edge Functions: `npx supabase functions deploy <name> --project-ref fzrmbcinmqgiwwjirnax --use-api`
4. Configure `agency_settings` via `update_agency_settings` and set primary admin via `supabase/scripts/set_primary_admin.sql`.
