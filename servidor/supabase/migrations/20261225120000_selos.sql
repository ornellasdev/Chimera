-- Selos de verificação: criadores de conteúdo, personalidades e a Staff da Kymera, nas contas, e os servidores oficiais.
--
-- O selo confirma um nome. Se a conta ou o servidor muda de nome, ele para de aparecer, para ninguém ser verificado
-- como uma pessoa e depois se passar por outra. Volta com o nome de antes, ou quando a administração confirma o novo.
alter table public.pessoas
  add verificacao text check (verificacao in ('criador', 'personalidade', 'staff')),
  add nome_verificado text,
  add check ((verificacao is null) = (nome_verificado is null));
-- O nome com que o servidor foi confirmado. Nulo se nunca foi.
alter table public.servidores add oficial_como text;

-- O selo que vale agora, ou nulo.
create function public.selo_da_pessoa(p public.pessoas)
returns text language sql immutable set search_path = '' as $$
  select case when p.nome_verificado = p.nome then p.verificacao end;
$$;

create function public.servidor_oficial(s public.servidores)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(s.oficial_como = s.nome, false);
$$;

-- Daqui até a administração, as mesmas funções de antes, agora com o selo ao lado do nome.

create or replace function public.ver_conta(p_id uuid, p_steam text)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id, 'nome', p.nome, 'avatar', p.avatar, 'nomeEscolhido', p.nome_escolhido,
    'fotoEscolhida', p.foto_escolhida, 'descricao', p.descricao, 'fundo', p.fundo,
    'administra', p.administra, 'verificacao', public.selo_da_pessoa(p), 'suspensa', p.suspensa_em is not null, 'assinatura', public.plano_da_pessoa(p.id),
    'steamId', (select sujeito from public.logins where pessoa = p.id and provedor = 'steam'),
    'logins', (
      select coalesce(jsonb_agg(jsonb_build_object('provedor', provedor, 'rotulo', rotulo) order by criado_em, provedor), '[]')
      from public.logins where pessoa = p.id)
  )
  from public.pessoas p
  where p.id = coalesce(p_id, (select pessoa from public.logins where provedor = 'steam' and sujeito = p_steam));
$$;

create or replace function public.listar_amigos(p_eu uuid)
returns jsonb language sql stable set search_path = '' as $$
  with relacoes as (
    select a.aceita_em is not null as aceita, a.para = p_eu as recebida, p.*, public.selo_da_pessoa(p) as selo,
      coalesce(p.visto_em > now() - interval '7 minutes', false) as presente,
      coalesce(p.celular_em > now() - interval '7 minutes', false) as joga_no_celular
    from public.amizades a
    join public.pessoas p on p.id = case when a.de = p_eu then a.para else a.de end
    where p_eu in (a.de, a.para)
  )
  select jsonb_build_object(
    'codigo', eu.codigo,
    -- Só a Steam tem um nome e uma foto para buscar de novo.
    'perfilVencido', eu.perfil_em < now() - interval '1 day'
      and exists (select from public.logins where pessoa = p_eu and provedor = 'steam'),
    'amigos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id, 'nome', nome, 'avatar', avatar, 'verificacao', selo, 'descricao', descricao,
        'estado', case when joga_no_celular then 'online' when presente then estado else 'offline' end,
        'jogo', case
          when presente and jogo is not null then jsonb_build_object('nome', jogo, 'appId', jogo_steam)
          when joga_no_celular
            then jsonb_build_object('nome', celular_jogo, 'appId', null, 'noCelular', true) end
      ) order by lower(nome), id)
      from relacoes where aceita), '[]'),
    'recebidos', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'nome', nome, 'avatar', avatar, 'verificacao', selo) order by lower(nome), id)
      from relacoes where not aceita and recebida), '[]'),
    'enviados', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'nome', nome, 'avatar', avatar, 'verificacao', selo) order by lower(nome), id)
      from relacoes where not aceita and not recebida), '[]')
  )
  from public.pessoas eu where eu.id = p_eu;
$$;

create or replace function public.mostrar_analise(p_eu uuid, a public.analises)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', a.id, 'recomenda', a.recomenda, 'texto', a.texto, 'spoiler', a.spoiler, 'segundos', a.segundos,
    'em', a.criada_em, 'mudouEm', a.mudou_em, 'minha', a.pessoa = p_eu,
    'autor', jsonb_build_object('id', p.id, 'nome', p.nome, 'avatar', p.avatar, 'verificacao', public.selo_da_pessoa(p)),
    'uteis', (select count(*) from public.votos_nas_analises where analise = a.id),
    'util', exists (select from public.votos_nas_analises where analise = a.id and pessoa = p_eu))
  from public.pessoas p where p.id = a.pessoa;
$$;

create or replace function public.mensagem_de_canal(p_eu uuid, m public.mensagens_de_canal)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', m.id, 'minha', m.de = p_eu, 'texto', m.texto, 'em', m.enviada_em, 'fixada', m.fixada_em is not null,
    'autor', jsonb_build_object('id', p.id, 'nome', p.nome, 'avatar', p.avatar, 'verificacao', public.selo_da_pessoa(p)),
    'reacoes', public.ver_reacoes(p_eu, m.id, null)) || public.ver_anexos(m.imagens, m.gif, m.id, null)
  from public.pessoas p where p.id = m.de;
$$;

create or replace function public.listar_membros(p_eu uuid, p_servidor uuid)
returns jsonb language sql stable set search_path = '' as $$
  select case when public.papel_no_servidor(p_eu, p_servidor) is not null then (
    select jsonb_agg(jsonb_build_object(
      'id', p.id, 'nome', p.nome, 'avatar', p.avatar, 'verificacao', public.selo_da_pessoa(p), 'papel', m.papel,
      'estado', case when s.no_celular then 'online' when s.presente then p.estado else 'offline' end,
      'jogo', case
        when s.presente and p.jogo is not null then jsonb_build_object('nome', p.jogo, 'appId', p.jogo_steam)
        when s.no_celular then jsonb_build_object('nome', p.celular_jogo, 'appId', null, 'noCelular', true) end
    ) order by array_position(array['dono', 'moderador', 'membro'], m.papel), lower(p.nome), p.id)
    from public.membros m
    join public.pessoas p on p.id = m.pessoa
    cross join lateral (select
      coalesce(p.visto_em > now() - interval '7 minutes', false) as presente,
      coalesce(p.celular_em > now() - interval '7 minutes', false) as no_celular) s
    where m.servidor = p_servidor) end;
$$;

create or replace function public.ver_sala(p_sala text)
returns jsonb language sql volatile set search_path = '' as $$
  select jsonb_build_object(
    'quando', public.entrada_na_voz(clock_timestamp()),
    'pessoas', coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome, 'avatar', p.avatar, 'verificacao', public.selo_da_pessoa(p),
      'entrou', public.entrada_na_voz(v.entrou_em), 'mudo', v.mudo, 'surdo', v.surdo, 'tela', v.tela, 'camera', v.camera)
      order by v.entrou_em, p.id), '[]'))
  from public.na_voz v join public.pessoas p on p.id = v.pessoa
  where v.sala = p_sala;
$$;

create or replace function public.descrever_partida(p_eu uuid, p public.partidas)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'codigo', p.codigo, 'nome', p.nome, 'jogo', jsonb_build_object('nome', p.jogo, 'appId', p.jogo_steam),
    'quando', p.quando, 'vagas', p.vagas, 'lembrar', p.lembrar, 'servidor', p.servidor, 'minha', p.dono = p_eu,
    'dono', (select nome from public.pessoas where id = p.dono),
    'vai', exists (select from public.participantes where partida = p.codigo and pessoa = p_eu and entrou_em is not null),
    'voz', (select jsonb_build_object('canal', c.id, 'nome', c.nome) from public.canais c
      where c.id = p.voz and public.papel_no_servidor(p_eu, c.servidor) is not null),
    'pessoas', (
      select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'nome', q.nome, 'avatar', q.avatar, 'verificacao', public.selo_da_pessoa(q))
        order by t.entrou_em, q.id), '[]')
      from public.participantes t join public.pessoas q on q.id = t.pessoa
      where t.partida = p.codigo and t.entrou_em is not null));
$$;

create or replace function public.listar_servidores(p_eu uuid)
returns jsonb language sql volatile set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', s.id, 'nome', s.nome, 'simbolo', s.simbolo, 'cor', s.cor, 'oficial', public.servidor_oficial(s), 'papel', m.papel, 'giro', s.giro,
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
          where canal = c.id and id > greatest(m.desde, coalesce(l.lida, 0)) and de <> p_eu limit 100) x) n
      where c.servidor = s.id)
  ) order by m.entrou_em, s.id), '[]')
  from public.membros m join public.servidores s on s.id = m.servidor
  where m.pessoa = p_eu;
$$;

create or replace function public.espiar_convite(p_eu uuid, p_convite text)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'nome', s.nome, 'simbolo', s.simbolo, 'cor', s.cor, 'oficial', public.servidor_oficial(s),
    'venceEm', a.vence_em,
    'pessoas', (select count(*) from public.membros where servidor = s.id),
    'dentro', public.papel_no_servidor(p_eu, s.id) is not null)
  from public.achar_convite(p_eu, p_convite) a join public.servidores s on s.id = a.servidor;
$$;

-- As listas da administração mostram também os selos parados por troca de nome, e podem trazer só quem tem selo.

drop function public.admin_pessoas(text);
create function public.admin_pessoas(p_busca text, p_com_selo boolean default false)
returns jsonb language sql stable set search_path = '' as $$
  with achadas as (
    select * from public.pessoas
    where (position(lower(p_busca) in lower(nome)) > 0
      or codigo = upper(regexp_replace(p_busca, '[^A-Za-z0-9]', '', 'g')))
      and (verificacao is not null or not p_com_selo)
  )
  select jsonb_build_object('total', (select count(*) from achadas), 'pessoas', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id, 'nome', p.nome, 'avatar', p.avatar, 'codigo', p.codigo, 'criadaEm', p.criada_em,
      'administra', p.administra, 'suspensa', p.suspensa_em is not null, 'assinatura', public.plano_da_pessoa(p.id),
      'verificacao', public.selo_da_pessoa(p),
      'seloPausado', case when p.nome_verificado <> p.nome then jsonb_build_object('verificacao', p.verificacao, 'nome', p.nome_verificado) end,
      'logins', (select coalesce(jsonb_agg(provedor order by criado_em, provedor), '[]')
        from public.logins where pessoa = p.id)
    ) order by p.criada_em desc, p.id)
    from public.pessoas p
    where p.id in (select id from achadas order by criada_em desc, id limit 50)), '[]'));
$$;

drop function public.admin_servidores(text);
create function public.admin_servidores(p_busca text, p_com_selo boolean default false)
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
      'oficial', coalesce(s.oficial_como = s.nome, false), 'seloPausado', nullif(s.oficial_como, s.nome),
      'dono', s.nome_do_dono, 'pessoas', (select count(*) from public.membros where servidor = s.id)
    ) order by s.criado_em desc, s.id)
    from (select * from achados order by criado_em desc, id limit 50) s), '[]'));
$$;

create or replace function public.admin_resumo()
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'pessoas', (select count(*) from public.pessoas),
    'servidores', (select count(*) from public.servidores),
    'assinantes', (select count(*) from public.assinaturas a join public.pessoas p on p.id = a.pessoa
      where not p.administra and (a.ate is null or a.ate > now())),
    'suspensas', (select count(*) from public.pessoas where suspensa_em is not null),
    'verificadas', (select count(*) from public.pessoas where verificacao is not null)
      + (select count(*) from public.servidores where oficial_como is not null));
$$;

-- Dá, troca ou tira (sem verificação) o selo. O nome é o que a administração viu na tela: se ele mudou desde então, ou
-- se a conta não existe, responde falso e nada muda.
create function public.admin_verificar(p_pessoa uuid, p_nome text, p_verificacao text)
returns boolean language sql set search_path = '' as $$
  update public.pessoas set verificacao = p_verificacao, nome_verificado = case when p_verificacao is not null then nome end
  where id = p_pessoa and nome = p_nome
  returning true;
$$;

create function public.admin_oficializar(p_servidor uuid, p_nome text, p_oficial boolean)
returns boolean language sql set search_path = '' as $$
  update public.servidores set oficial_como = case when p_oficial then nome end
  where id = p_servidor and nome = p_nome
  returning true;
$$;

-- Ao juntar contas, o selo vem junto se a que fica não tiver um. Ele só aparece se o nome também for o mesmo.
create function public.juntar_selos() returns trigger language plpgsql set search_path = '' as $$
begin
  update public.pessoas nova set verificacao = velha.verificacao, nome_verificado = velha.nome_verificado
  from public.pessoas velha
  where nova.id = new.pessoa and velha.id = old.pessoa and nova.verificacao is null;
  return null;
end $$;
create trigger juntar_selos after update of pessoa on public.logins
for each row when (old.pessoa <> new.pessoa) execute function public.juntar_selos();

-- No Supabase, funções novas em `public` nascem abertas à internet.
revoke all on function
  public.selo_da_pessoa(public.pessoas),
  public.servidor_oficial(public.servidores),
  public.admin_pessoas(text, boolean),
  public.admin_servidores(text, boolean),
  public.admin_verificar(uuid, text, text),
  public.admin_oficializar(uuid, text, boolean),
  public.juntar_selos()
from public, anon, authenticated;
