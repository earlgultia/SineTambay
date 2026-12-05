-- STEP 5: Allow active superadmins to approve regular accounts safely from the app.
-- This function changes account_status only. It cannot create or promote admins.

create or replace function public.admin_set_account_status(target_user_id uuid, new_status text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'superadmin' and p.account_status = 'active'
  ) then
    raise exception 'An active superadmin account is required.' using errcode = '42501';
  end if;

  if new_status is null or new_status not in ('pending', 'active', 'inactive') then
    raise exception 'Invalid account status.' using errcode = '22023';
  end if;

  if target_user_id = auth.uid() then
    raise exception 'You cannot change your own account status.' using errcode = '42501';
  end if;

  update public.profiles
  set account_status = new_status
  where id = target_user_id and role = 'user';

  if not found then
    raise exception 'Regular user account not found.' using errcode = 'P0002';
  end if;

  return true;
end;
$$;

revoke all on function public.admin_set_account_status(uuid, text) from public, anon;
grant execute on function public.admin_set_account_status(uuid, text) to authenticated;
