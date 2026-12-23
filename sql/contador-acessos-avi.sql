-- Contador discreto de acessos (pagina inicial do AVI + EDI).
-- Sem dados pessoais: apenas um total agregado por pagina.
-- Acesso direto a tabela e negado (RLS ligado, sem policies);
-- o navegador so pode chamar as duas RPCs abaixo.

create table if not exists public.avi_page_views (
  page text primary key,
  total bigint not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.avi_page_views enable row level security;
revoke all on public.avi_page_views from anon, authenticated;

create or replace function public.avi_increment_page_view(p_page text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total bigint;
begin
  if p_page is null or p_page not in ('home') then
    raise exception 'pagina invalida';
  end if;

  insert into public.avi_page_views (page, total, updated_at)
  values (p_page, 1, now())
  on conflict (page) do update
    set total = public.avi_page_views.total + 1,
        updated_at = now()
  returning total into v_total;

  return v_total;
end;
$$;

create or replace function public.avi_get_page_views(p_page text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total bigint;
begin
  if p_page is null or p_page not in ('home') then
    raise exception 'pagina invalida';
  end if;

  select total into v_total
  from public.avi_page_views
  where page = p_page;

  return coalesce(v_total, 0);
end;
$$;

revoke all on function public.avi_increment_page_view(text) from public;
revoke all on function public.avi_get_page_views(text) from public;
grant execute on function public.avi_increment_page_view(text) to anon, authenticated;
grant execute on function public.avi_get_page_views(text) to anon, authenticated;
