-- Quem administra a plataforma, as assinaturas e as contas suspensas.
--
-- Nenhuma função dá esse papel. Só quem entra no painel do Supabase muda `administra`, para
-- uma falha no servidor não dar esse poder a ninguém.
alter table public.pessoas
  add administra boolean not null default false,
  -- Nulo para quem pode usar o Kymera.
  add suspensa_em timestamptz,
  add check (not (administra and suspensa_em is not null));
create unique index pessoas_administra on public.pessoas (administra) where administra;

create table public.assinaturas (
  pessoa uuid primary key references public.pessoas on delete cascade,
  plano text not null check (plano in ('lite', 'plus', 'pro')),
  desde timestamptz not null default now(),
  -- Nulo quando não tem prazo.
  ate timestamptz
);
alter table public.assinaturas enable row level security;
revoke all on public.assinaturas from public, anon, authenticated;

-- O plano que vale agora, ou nulo. Quem administra tem o maior, sem prazo.
create function public.plano_da_pessoa(p_pessoa uuid)
returns jsonb language sql stable set search_path = '' as $$
  select case when p.administra then jsonb_build_object('plano', 'pro', 'ate', null)
    when a.pessoa is not null then jsonb_build_object('plano', a.plano, 'ate', a.ate) end
  from public.pessoas p
  left join public.assinaturas a on a.pessoa = p.id and (a.ate is null or a.ate > now())
  where p.id = p_pessoa;
$$;

create or replace function public.ver_conta(p_id uuid, p_steam text)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id, 'nome', p.nome, 'avatar', p.avatar, 'nomeEscolhido', p.nome_escolhido,
    'fotoEscolhida', p.foto_escolhida, 'descricao', p.descricao, 'fundo', p.fundo,
    'administra', p.administra, 'suspensa', p.suspensa_em is not null, 'assinatura', public.plano_da_pessoa(p.id),
    'steamId', (select sujeito from public.logins where pessoa = p.id and provedor = 'steam'),
    'logins', (
      select coalesce(jsonb_agg(jsonb_build_object('provedor', provedor, 'rotulo', rotulo) order by criado_em, provedor), '[]')
      from public.logins where pessoa = p.id)
  )
  from public.pessoas p
  where p.id = coalesce(p_id, (select pessoa from public.logins where provedor = 'steam' and sujeito = p_steam));
$$;

-- Daqui para baixo, o que só quem administra usa. O servidor confere o papel antes de chamar.

create function public.admin_resumo()
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'pessoas', (select count(*) from public.pessoas),
    'servidores', (select count(*) from public.servidores),
    'assinantes', (select count(*) from public.assinaturas a join public.pessoas p on p.id = a.pessoa
      where not p.administra and (a.ate is null or a.ate > now())),
    'suspensas', (select count(*) from public.pessoas where suspensa_em is not null));
$$;

-- As contas mais novas primeiro, até 50, pelo nome ou pelo código de amigo. Quem está invisível continua
-- invisível: não diz quem está online. O e-mail e o SteamID também ficam de fora.
create function public.admin_pessoas(p_busca text)
returns jsonb language sql stable set search_path = '' as $$
  with achadas as (
    select * from public.pessoas
    where position(lower(p_busca) in lower(nome)) > 0
      or codigo = upper(regexp_replace(p_busca, '[^A-Za-z0-9]', '', 'g'))
  )
  select jsonb_build_object('total', (select count(*) from achadas), 'pessoas', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id, 'nome', p.nome, 'avatar', p.avatar, 'codigo', p.codigo, 'criadaEm', p.criada_em,
      'administra', p.administra, 'suspensa', p.suspensa_em is not null, 'assinatura', public.plano_da_pessoa(p.id),
      'logins', (select coalesce(jsonb_agg(provedor order by criado_em, provedor), '[]')
        from public.logins where pessoa = p.id)
    ) order by p.criada_em desc, p.id)
    from (select * from achadas order by criada_em desc, id limit 50) p), '[]'));
$$;

-- Dá, troca ou tira (sem plano) a assinatura. Sem dias, ela não vence. Falso se a conta não existir.
create function public.admin_assinar(p_pessoa uuid, p_plano text, p_dias int)
returns boolean language plpgsql set search_path = '' as $$
begin
  perform from public.pessoas where id = p_pessoa for update;
  if not found then return false; end if;
  if p_plano is null then
    delete from public.assinaturas where pessoa = p_pessoa;
  else
    insert into public.assinaturas (pessoa, plano, ate)
    values (p_pessoa, p_plano, now() + make_interval(days => p_dias))
    on conflict (pessoa) do update set plano = excluded.plano, desde = excluded.desde, ate = excluded.ate;
  end if;
  return true;
end $$;

-- Quem é suspenso some para os amigos e sai da chamada. Falso para quem administra e para contas que não existem.
create function public.admin_suspender(p_pessoa uuid, p_suspensa boolean)
returns boolean language plpgsql set search_path = '' as $$
begin
  update public.pessoas set suspensa_em = case when p_suspensa then coalesce(suspensa_em, now()) end
  where id = p_pessoa and not administra;
  if not found then return false; end if;
  if p_suspensa then
    update public.pessoas set visto_em = null, jogo = null, jogo_steam = null, celular_em = null, celular_jogo = null
    where id = p_pessoa;
    with fora as (delete from public.na_voz where pessoa = p_pessoa returning sala)
    insert into public.salas_a_avisar select sala from fora on conflict do nothing;
  end if;
  return true;
end $$;

-- Os servidores mais novos primeiro, até 50, pelo nome dele ou do dono. Nada do que está escrito neles.
create function public.admin_servidores(p_busca text)
returns jsonb language sql stable set search_path = '' as $$
  with achados as (
    select s.*, d.id as dono, d.nome as nome_do_dono
    from public.servidores s
    join public.membros m on m.servidor = s.id and m.papel = 'dono'
    join public.pessoas d on d.id = m.pessoa
    where position(lower(p_busca) in lower(s.nome)) > 0 or position(lower(p_busca) in lower(d.nome)) > 0
  )
  select jsonb_build_object('total', (select count(*) from achados), 'servidores', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', s.id, 'nome', s.nome, 'simbolo', s.simbolo, 'cor', s.cor, 'criadoEm', s.criado_em,
      'dono', s.nome_do_dono, 'pessoas', (select count(*) from public.membros where servidor = s.id)
    ) order by s.criado_em desc, s.id)
    from (select * from achados order by criado_em desc, id limit 50) s), '[]'));
$$;

-- Quem é o dono e em que giro o servidor está. É em nome do dono que a administração age. Nulo se não existir.
create function public.admin_servidor(p_servidor uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('dono', m.pessoa, 'giro', s.giro)
  from public.servidores s join public.membros m on m.servidor = s.id and m.papel = 'dono'
  where s.id = p_servidor;
$$;

-- Ao juntar contas, a que fica administra se uma delas administrar, e a melhor assinatura vale. Juntar também não
-- serve para escapar de uma suspensão.
create function public.juntar_administracao() returns trigger language plpgsql set search_path = '' as $$
declare
  v_administra boolean;
  v_suspensa timestamptz;
begin
  select administra, suspensa_em into v_administra, v_suspensa from public.pessoas where id = old.pessoa;
  if v_administra then
    update public.pessoas set administra = false where id = old.pessoa;
    update public.pessoas set administra = true, suspensa_em = null where id = new.pessoa;
  elsif v_suspensa is not null then
    update public.pessoas set suspensa_em = coalesce(suspensa_em, v_suspensa) where id = new.pessoa and not administra;
  end if;
  insert into public.assinaturas (pessoa, plano, desde, ate)
  select new.pessoa, plano, desde, ate from public.assinaturas where pessoa = old.pessoa
  on conflict (pessoa) do update set plano = excluded.plano, desde = excluded.desde, ate = excluded.ate
  -- Uma vencida perde para qualquer outra. Depois valem o maior plano e o maior prazo.
  where (coalesce(excluded.ate, 'infinity') > now(), array_position(array['lite', 'plus', 'pro'], excluded.plano),
      coalesce(excluded.ate, 'infinity'))
    > (coalesce(assinaturas.ate, 'infinity') > now(), array_position(array['lite', 'plus', 'pro'], assinaturas.plano),
      coalesce(assinaturas.ate, 'infinity'));
  delete from public.assinaturas where pessoa = old.pessoa;
  return null;
end $$;
create trigger juntar_administracao after update of pessoa on public.logins
for each row when (old.pessoa <> new.pessoa) execute function public.juntar_administracao();

-- No Supabase, funções novas em `public` nascem abertas à internet.
revoke all on function
  public.plano_da_pessoa(uuid),
  public.admin_resumo(),
  public.admin_pessoas(text),
  public.admin_assinar(uuid, text, int),
  public.admin_suspender(uuid, boolean),
  public.admin_servidores(text),
  public.admin_servidor(uuid),
  public.juntar_administracao()
from public, anon, authenticated;
