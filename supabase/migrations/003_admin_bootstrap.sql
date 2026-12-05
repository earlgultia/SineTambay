-- STEP 3: Promote your first administrator after registering that email.
-- Replace the placeholder with the exact email used for Supabase Auth, then
-- run this in Supabase SQL Editor. The SQL editor has trusted database access.
-- Do not expose service_role credentials to the browser.

update public.profiles p
set role = 'superadmin', account_status = 'active'
from auth.users u
where p.id = u.id
  and lower(u.email) = lower('REPLACE_WITH_YOUR_ADMIN_EMAIL@example.com');

-- Verify exactly one account was promoted:
select p.id, p.email, p.role, p.account_status
from public.profiles p
where p.role = 'superadmin';
