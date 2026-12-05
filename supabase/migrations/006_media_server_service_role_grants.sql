-- STEP 6: Grant the trusted media server access to its database tables.
-- Run this in Supabase SQL Editor if the media server health check says
-- database unavailable with "permission denied for table media_sources".
-- The service_role key is server-only and bypasses RLS. Never put it in VITE_ variables.

grant usage on schema public to service_role;
grant all on table
  public.profiles,
  public.media_items,
  public.genres,
  public.media_item_genres,
  public.watchlist,
  public.watch_progress,
  public.media_sources
to service_role;
grant usage, select on all sequences in schema public to service_role;
