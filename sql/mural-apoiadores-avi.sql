-- Mural de Apoiadores do AVI + EDI.
-- Nome so aparece apos aprovacao manual (status = 'approved').
-- Visitante pode enviar (pending) e ler apenas aprovados.

create table if not exists public.avi_supporters (
  id uuid primary key default gen_random_uuid(),
  display_name text not null check (char_length(trim(display_name)) between 2 and 60),
  message text check (message is null or char_length(message) <= 140),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now()
);

alter table public.avi_supporters enable row level security;

drop policy if exists avi_supporters_insert_pending on public.avi_supporters;
create policy avi_supporters_insert_pending
  on public.avi_supporters for insert
  to anon, authenticated
  with check (status = 'pending');

drop policy if exists avi_supporters_select_approved on public.avi_supporters;
create policy avi_supporters_select_approved
  on public.avi_supporters for select
  to anon, authenticated
  using (status = 'approved');

revoke all on public.avi_supporters from anon, authenticated;
grant insert (display_name, message, status) on public.avi_supporters to anon, authenticated;
grant select (id, display_name, message, status, created_at) on public.avi_supporters to anon, authenticated;
