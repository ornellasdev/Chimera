-- Selos por cor. Contas: azul (criador, personalidade), dourado (parceiro), vermelho (staff) e preto e branco (identidade).
-- Servidores: azul (comunidade) e dourado (oficial).
alter table public.pessoas
  drop constraint pessoas_verificacao_check,
  add constraint pessoas_verificacao_check check (verificacao in ('criador', 'personalidade', 'parceiro', 'staff')),
  -- A pessoa confirmou quem é. Ainda não há como: nada no Kymera liga isto, e nenhum documento é pedido ou guardado.
  add identidade_verificada boolean not null default false;

-- `oficial_como` continua a guardar o nome confirmado, agora para os dois selos.
alter table public.servidores add selo text check (selo in ('comunidade', 'oficial'));
update public.servidores set selo = 'oficial' where oficial_como is not null;
alter table public.servidores add check ((selo is null) = (oficial_como is null));

-- O selo que vale agora, ou nulo. O que a administração dá vem antes do de identidade.
create or replace function public.selo_da_pessoa(p public.pessoas)
returns text language sql immutable set search_path = '' as $$
  select coalesce(case when p.nome_verificado = p.nome then p.verificacao end, case when p.identidade_verificada then 'identidade' end);
$$;

create function public.selo_do_servidor(s public.servidores)
returns text language sql immutable set search_path = '' as $$
  select case when s.oficial_como = s.nome then s.selo end;
$$;

-- As mesmas funções de antes, agora com `selo`. `oficial` fica para os aplicativos até a 0.37.0.

create or replace function public.listar_servidores(p_eu uuid)
returns jsonb language sql volatile set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', s.id, 'nome', s.nome, 'simbolo', s.simbolo, 'cor', s.cor, 'oficial', public.selo_do_servidor(s) is not distinct from 'oficial', 'selo', public.selo_do_servidor(s), 'papel', m.papel, 'giro', s.giro,
    'canais', (
      select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'tipo', c.tipo, 'nome', c.nome, 'novas', n.novas,
        'silenciado', coalesce(l.silenciado, false),
        'ultima', coalesce((select max(id) from public.mensagens_de_canal where canal = c.id), 0))
        || case when c.tipo = 'voz' then public.ver_sala('canal ' || c.id) else '{}' end order by c.id), '[]')
      from public.canais c
      left join public.leituras l on l.canal = c.id and l.pessoa = p_eu
      cross join lateral (
        select count(*) as novas from (
          select from public.mensagens_de_canal
          where canal = c.id and id > greatest(m.desde, coalesce(l.lida, 0)) and de <> p_eu
            and de not in (select para from public.bloqueios where de = p_eu) limit 100) x) n
      where c.servidor = s.id)
  ) order by m.entrou_em, s.id), '[]')
  from public.membros m join public.servidores s on s.id = m.servidor
  where m.pessoa = p_eu;
$$;

create or replace function public.espiar_convite(p_eu uuid, p_convite text)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'nome', s.nome, 'simbolo', s.simbolo, 'cor', s.cor, 'oficial', public.selo_do_servidor(s) is not distinct from 'oficial', 'selo', public.selo_do_servidor(s),
    'venceEm', a.vence_em,
    'pessoas', (select count(*) from public.membros where servidor = s.id),
    'dentro', public.papel_no_servidor(p_eu, s.id) is not null)
  from public.achar_convite(p_eu, p_convite) a join public.servidores s on s.id = a.servidor;
$$;

create or replace function public.admin_servidores(p_busca text, p_com_selo boolean default false)
returns jsonb language sql stable set search_path = '' as $$
  with achados as (
    select s.*, d.id as dono, d.nome as nome_do_dono
    from public.servidores s
    join public.membros m on m.servidor = s.id and m.papel = 'dono'
    join public.pessoas d on d.id = m.pessoa
    where (position(lower(p_busca) in lower(s.nome)) > 0 or position(lower(p_busca) in lower(d.nome)) > 0)
      and (s.oficial_como is not null or not p_com_selo)
  )
  select jsonb_build_object('total', (select count(*) from achados), 'servidores', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', s.id, 'nome', s.nome, 'simbolo', s.simbolo, 'cor', s.cor, 'criadoEm', s.criado_em,
      'selo', case when s.oficial_como = s.nome then s.selo end,
      'seloPausado', case when s.oficial_como <> s.nome then jsonb_build_object('selo', s.selo, 'nome', s.oficial_como) end,
      'dono', s.nome_do_dono, 'pessoas', (select count(*) from public.membros where servidor = s.id)
    ) order by s.criado_em desc, s.id)
    from (select * from achados order by criado_em desc, id limit 50) s), '[]'));
$$;

drop function public.servidor_oficial(public.servidores);
drop function public.admin_oficializar(uuid, text, boolean);

-- Dá, troca ou tira (sem selo) o selo de um servidor, com as mesmas regras de `admin_verificar`.
create function public.admin_selar_servidor(p_servidor uuid, p_nome text, p_selo text)
returns boolean language sql set search_path = '' as $$
  update public.servidores set selo = p_selo, oficial_como = case when p_selo is not null then nome end
  where id = p_servidor and nome = p_nome
  returning true;
$$;

-- Ao juntar contas, a identidade confirmada também vem junto.
create or replace function public.juntar_selos() returns trigger language plpgsql set search_path = '' as $$
begin
  update public.pessoas nova set verificacao = velha.verificacao, nome_verificado = velha.nome_verificado
  from public.pessoas velha
  where nova.id = new.pessoa and velha.id = old.pessoa and nova.verificacao is null;
  update public.pessoas nova set identidade_verificada = true
  from public.pessoas velha
  where nova.id = new.pessoa and velha.id = old.pessoa and velha.identidade_verificada;
  return null;
end $$;

-- No Supabase, funções novas em `public` nascem abertas à internet.
revoke all on function
  public.selo_do_servidor(public.servidores),
  public.admin_selar_servidor(uuid, text, text)
from public, anon, authenticated;
