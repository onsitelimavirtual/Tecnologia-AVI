-- Concede administracao do AVI a conta do responsavel.
-- O front e as RPCs administrativas leem app_metadata.avi_role = 'admin'.

update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"avi_role":"admin"}'::jsonb
where lower(email) = 'onsite.limavirtual@gmail.com';

select email, raw_app_meta_data ->> 'avi_role' as avi_role
from auth.users
where lower(email) = 'onsite.limavirtual@gmail.com';

-- Moderacao do Mural de Apoiadores pelo painel administrativo.
drop policy if exists avi_supporters_admin_select on public.avi_supporters;
create policy avi_supporters_admin_select
  on public.avi_supporters for select
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'avi_role') = 'admin');

drop policy if exists avi_supporters_admin_update on public.avi_supporters;
create policy avi_supporters_admin_update
  on public.avi_supporters for update
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'avi_role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'avi_role') = 'admin');

drop policy if exists avi_supporters_admin_delete on public.avi_supporters;
create policy avi_supporters_admin_delete
  on public.avi_supporters for delete
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'avi_role') = 'admin');

grant select, update, delete on public.avi_supporters to authenticated;
