-- STEP 7: Provide superadmins with aggregate library usage analytics.
-- The function returns totals only; it never exposes individual watch histories.

create or replace function public.admin_analytics_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  if not public.is_superadmin() then
    raise exception 'Superadmin access required' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'activeMembers', (
      select count(*)::integer
      from public.profiles p
      where p.role = 'user' and p.account_status = 'active'
    ),
    'activeViewers30d', (
      select count(distinct wp.user_id)::integer
      from public.watch_progress wp
      join public.profiles p on p.id = wp.user_id
      where p.role = 'user'
        and p.account_status = 'active'
        and wp.updated_at >= now() - interval '30 days'
    ),
    'watchlistItems', (
      select count(*)::integer
      from public.watchlist w
      join public.profiles p on p.id = w.user_id
      where p.role = 'user' and p.account_status = 'active'
    ),
    'inProgressItems', (
      select count(*)::integer
      from public.watch_progress wp
      join public.profiles p on p.id = wp.user_id
      where p.role = 'user' and p.account_status = 'active'
        and wp.position_seconds > 0 and wp.completed_at is null
    ),
    'completedItems', (
      select count(*)::integer
      from public.watch_progress wp
      join public.profiles p on p.id = wp.user_id
      where p.role = 'user' and p.account_status = 'active' and wp.completed_at is not null
    ),
    'dailyActivity', (
      select coalesce(jsonb_agg(
        jsonb_build_object('date', to_char(days.day, 'YYYY-MM-DD'), 'updates', coalesce(activity.updates, 0))
        order by days.day
      ), '[]'::jsonb)
      from generate_series(current_date - 13, current_date, interval '1 day') as days(day)
      left join (
        select wp.updated_at::date as day, count(*)::integer as updates
        from public.watch_progress wp
        join public.profiles p on p.id = wp.user_id
        where wp.updated_at >= current_date - 13
          and p.role = 'user' and p.account_status = 'active'
        group by wp.updated_at::date
      ) activity on activity.day = days.day::date
    ),
    'popularTitles', (
      select coalesce(jsonb_agg(
        jsonb_build_object('title', popular.title, 'mediaType', popular.media_type, 'viewers', popular.viewers)
        order by popular.viewers desc, popular.title
      ), '[]'::jsonb)
      from (
        select mi.title, mi.media_type, count(distinct wp.user_id)::integer as viewers
        from public.watch_progress wp
        join public.media_items mi on mi.id = wp.media_item_id
        join public.profiles p on p.id = wp.user_id
        where wp.position_seconds > 0 and p.role = 'user' and p.account_status = 'active'
        group by mi.id, mi.title, mi.media_type
        order by count(distinct wp.user_id) desc, mi.title
        limit 5
      ) popular
    )
  ) into result;

  return result;
end;
$$;

revoke all on function public.admin_analytics_summary() from public, anon;
grant execute on function public.admin_analytics_summary() to authenticated;
