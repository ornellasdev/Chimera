-- Conta do RetroAchievements de cada pessoa, para valer em todos os aparelhos dela. O texto vem cifrado do
-- servidor, então quem lê só o banco não vê a chave.
create table public.ligacoes_retro (
  pessoa uuid primary key references public.pessoas on delete cascade,
  cifrada text not null check (length(cifrada) <= 1000)
);
alter table public.ligacoes_retro enable row level security;
revoke all on public.ligacoes_retro from public, anon, authenticated;

create function public.ver_retro(p_eu uuid)
returns text language sql stable set search_path = '' as $$
  select cifrada from public.ligacoes_retro where pessoa = p_eu;
$$;

-- Nulo desliga a conta em todos os aparelhos.
create function public.guardar_retro(p_eu uuid, p_cifrada text)
returns void language plpgsql set search_path = '' as $$
begin
  if p_cifrada is null then
    delete from public.ligacoes_retro where pessoa = p_eu;
    return;
  end if;
  insert into public.ligacoes_retro (pessoa, cifrada) values (p_eu, p_cifrada)
  on conflict (pessoa) do update set cifrada = excluded.cifrada;
end $$;

-- Ao juntar contas, a ligação vem junto se a que fica não tiver uma.
create function public.juntar_retro() returns trigger language plpgsql set search_path = '' as $$
begin
  update public.ligacoes_retro set pessoa = new.pessoa
  where pessoa = old.pessoa and not exists (select from public.ligacoes_retro where pessoa = new.pessoa);
  return null;
end $$;
create trigger juntar_retro after update of pessoa on public.logins
for each row when (old.pessoa <> new.pessoa) execute function public.juntar_retro();

-- No Supabase, funções novas em `public` nascem abertas à internet.
revoke all on function
  public.ver_retro(uuid),
  public.guardar_retro(uuid, text),
  public.juntar_retro()
from public, anon, authenticated;
