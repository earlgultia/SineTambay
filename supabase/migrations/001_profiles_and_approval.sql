-- STEP 1: Profiles, automatic pending approval, and safe role helpers.
-- Run this in Supabase SQL Editor after creating a Supabase project.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text check (username is null or char_length(username) between 2 and 40),
  email text,
  role text not null default 'user' check (role in ('user', 'superadmin')),
  account_status text not null default 'pending' check (account_status in ('pending', 'active', 'inactive')),
  avatar_url text,
  preferred_language text not null default 'en',
  preferences jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists profiles_status_created_idx on public.profiles (account_status, created_at desc);

create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at before update on public.profiles
for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, username, email, role, account_status)
  values (
    new.id,
    nullif(left(trim(coalesce(new.raw_user_meta_data ->> 'username', '')), 40), ''),
    new.email,
    'user',
    'pending'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

create or replace function public.is_superadmin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'superadmin' and p.account_status = 'active'
  );
$$;

create or replace function public.can_access_library()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.account_status = 'active'
  );
$$;

alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (username, avatar_url, preferred_language, preferences) on public.profiles to authenticated;

drop policy if exists "profiles_select_self_or_admin" on public.profiles;
create policy "profiles_select_self_or_admin" on public.profiles
for select to authenticated using ((select auth.uid()) = id or (select public.is_superadmin()));

drop policy if exists "profiles_update_self_or_admin" on public.profiles;
create policy "profiles_update_self_or_admin" on public.profiles
for update to authenticated using ((select auth.uid()) = id or (select public.is_superadmin()))
with check ((select auth.uid()) = id or (select public.is_superadmin()));

-- Admins can manage account status/roles through Supabase's trusted SQL editor
-- or a server using the service-role key. Never put that key in VITE_ variables.
