-- STEP 4: Server-owned source status and scanner metadata.
-- The paths stay on the media server computer, never in Supabase.

create table if not exists public.media_sources (
  id uuid primary key,
  name text not null,
  status text not null default 'unknown' check (status in ('online', 'offline', 'scanning', 'error', 'unknown')),
  file_count integer not null default 0 check (file_count >= 0),
  last_scan_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.media_items add column if not exists source_id uuid references public.media_sources(id) on delete set null;
create index if not exists media_items_source_idx on public.media_items (source_id) where source_id is not null;
create index if not exists media_sources_status_idx on public.media_sources (status, updated_at desc);

drop trigger if exists media_sources_set_updated_at on public.media_sources;
create trigger media_sources_set_updated_at before update on public.media_sources
for each row execute function public.set_updated_at();

alter table public.media_sources enable row level security;
revoke all on public.media_sources from anon, authenticated;
-- Only the trusted media server's secret/service-role key can read or modify sources.
grant all on public.media_sources to service_role;
