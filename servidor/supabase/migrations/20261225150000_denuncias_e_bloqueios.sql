-- Bloquear pessoas e denunciar conteúdo à administração.
--
-- Uma denúncia leva à administração uma cópia só do que foi denunciado. Ela continua sem ler o resto das mensagens.
-- Nenhuma denúncia remove, suspende ou bane sozinha, não importa quantas sejam: quem decide é sempre uma pessoa.

-- Até quando vale a suspensão. Nulo em uma sem prazo, que só acaba quando a administração reativar a conta.
alter table public.pessoas
  add suspensa_ate timestamptz,
  -- O motivo que a própria pessoa lê ao tentar entrar.
  add suspensa_por text check (length(suspensa_por) between 1 and 1000),
  add check (suspensa_em is not null or (suspensa_ate is null and suspensa_por is null));

create table public.bloqueios (
  de uuid not null references public.pessoas on delete cascade,
  para uuid not null references public.pessoas on delete cascade,
  criado_em timestamptz not null default now(),
  primary key (de, para),
  check (de <> para)
);
create index bloqueios_para on public.bloqueios (para);

create table public.denuncias (
  id uuid primary key default gen_random_uuid(),
  -- Nulos quando a conta foi apagada. A cópia continua até o prazo dela.
  de uuid references public.pessoas on delete set null,
  acusada uuid references public.pessoas on delete set null,
  tipo text not null check (tipo in ('conversa', 'canal', 'analise', 'pessoa', 'servidor')),
  -- O número da mensagem ou da análise, ou o id da pessoa ou do servidor.
  alvo text not null,
  motivo text not null check (motivo in ('assedio', 'odio', 'menor', 'intima', 'crime', 'sexual', 'autoral', 'golpe', 'falsa', 'idade', 'outro')),
  texto text not null default '' check (length(texto) <= 1000),
  copia jsonb not null,
  criada_em timestamptz not null default now(),
  aberta boolean not null default true,
  -- A última decisão. Continua aqui enquanto uma contestação é analisada.
  decisao text check (decisao in ('manter', 'remover', 'suspender', 'banir')),
  explicacao text check (length(explicacao) between 1 and 1000),
  -- Quantos dias durou a suspensão.
  dias int check (dias between 1 and 365),
  -- O laudo que embasa um banimento por crime. Só a administração vê.
  laudo text check (length(laudo) between 1 and 1000),
  decidida_em timestamptz,
  -- Só uma por denúncia: de quem teve o conteúdo removido ou de quem denunciou, se ele foi mantido.
  contestacao text check (length(contestacao) between 1 and 1000),
  contestada_por text check (contestada_por in ('denunciante', 'autor')),
  vista_pelo_denunciante boolean not null default true,
  vista_pelo_autor boolean not null default true,
  check ((decisao is null) = (decidida_em is null) and (decisao is null) = (explicacao is null)),
  check ((decisao is not distinct from 'suspender') = (dias is not null)),
  check ((contestacao is null) = (contestada_por is null)),
  check (aberta or decisao is not null)
);
create index denuncias_de on public.denuncias (de, criada_em);
create index denuncias_acusada on public.denuncias (acusada, decidida_em);
create index denuncias_alvo on public.denuncias (tipo, alvo);
create index denuncias_abertas on public.denuncias (criada_em) where aberta;
create index denuncias_decididas on public.denuncias (decidida_em) where not aberta;

-- As imagens da mensagem denunciada. O servidor copia cada arquivo para `denuncias/<imagem>`, e o original segue a
-- vida dele: se quem enviou apagar a mensagem, só a cópia fica.
create table public.imagens_denunciadas (
  denuncia uuid not null references public.denuncias on delete cascade,
  imagem uuid not null,
  ordem smallint not null,
  largura int not null,
  altura int not null,
  bytes int not null,
  copiada boolean not null default false,
  primary key (denuncia, imagem)
);
create index imagens_denunciadas_imagem on public.imagens_denunciadas (imagem);

-- Cópias que já podem sair do Storage.
create table public.copias_apagadas (imagem uuid primary key, desde timestamptz not null default now());

alter table public.bloqueios enable row level security;
alter table public.denuncias enable row level security;
alter table public.imagens_denunciadas enable row level security;
alter table public.copias_apagadas enable row level security;
revoke all on public.bloqueios, public.denuncias, public.imagens_denunciadas, public.copias_apagadas
from public, anon, authenticated;

-- Suspensões com prazo.

-- Uma suspensão vencida deixa de valer sozinha.
create function public.esta_suspensa(p public.pessoas)
returns boolean language sql stable set search_path = '' as $$
  select p.suspensa_em is not null and (p.suspensa_ate is null or p.suspensa_ate > now());
$$;

create or replace function public.ver_conta(p_id uuid, p_steam text)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id, 'nome', p.nome, 'avatar', p.avatar, 'nomeEscolhido', p.nome_escolhido,
    'fotoEscolhida', p.foto_escolhida, 'descricao', p.descricao, 'fundo', p.fundo,
    'administra', p.administra, 'verificacao', public.selo_da_pessoa(p), 'suspensa', public.esta_suspensa(p), 'suspensaAte', p.suspensa_ate, 'suspensaPor', p.suspensa_por, 'assinatura', public.plano_da_pessoa(p.id),
    'steamId', (select sujeito from public.logins where pessoa = p.id and provedor = 'steam'),
    'logins', (
      select coalesce(jsonb_agg(jsonb_build_object('provedor', provedor, 'rotulo', rotulo) order by criado_em, provedor), '[]')
      from public.logins where pessoa = p.id)
  )
  from public.pessoas p
  where p.id = coalesce(p_id, (select pessoa from public.logins where provedor = 'steam' and sujeito = p_steam));
$$;

-- Como antes, e agora com o motivo e um prazo em dias. Sem prazo, dura até a administração reativar a conta.
drop function public.admin_suspender(uuid, boolean);
create function public.admin_suspender(p_pessoa uuid, p_suspensa boolean, p_dias int default null, p_motivo text default null)
returns boolean language plpgsql set search_path = '' as $$
begin
  update public.pessoas p set
    suspensa_em = case when not p_suspensa then null when public.esta_suspensa(p) then suspensa_em else now() end,
    -- Uma suspensão nova nunca encurta a que já vale.
    suspensa_ate = case when p_suspensa and p_dias is not null and not (public.esta_suspensa(p) and suspensa_ate is null)
      then greatest(suspensa_ate, now() + make_interval(days => p_dias)) end,
    suspensa_por = case when p_suspensa then coalesce(p_motivo, case when public.esta_suspensa(p) then suspensa_por end) end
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

create or replace function public.admin_pessoas(p_busca text, p_com_selo boolean default false)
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
      'administra', p.administra, 'suspensa', public.esta_suspensa(p), 'suspensaAte', case when public.esta_suspensa(p) then p.suspensa_ate end, 'assinatura', public.plano_da_pessoa(p.id),
      'verificacao', public.selo_da_pessoa(p),
      'seloPausado', case when p.nome_verificado <> p.nome then jsonb_build_object('verificacao', p.verificacao, 'nome', p.nome_verificado) end,
      'logins', (select coalesce(jsonb_agg(provedor order by criado_em, provedor), '[]')
        from public.logins where pessoa = p.id)
    ) order by p.criada_em desc, p.id)
    from public.pessoas p
    where p.id in (select id from achadas order by criada_em desc, id limit 50)), '[]'));
$$;

create or replace function public.juntar_administracao() returns trigger language plpgsql set search_path = '' as $$
declare
  v_administra boolean;
  v_suspensa timestamptz;
  v_ate timestamptz;
  v_por text;
begin
  select administra, case when public.esta_suspensa(p) then suspensa_em end, suspensa_ate, suspensa_por into v_administra, v_suspensa, v_ate, v_por
  from public.pessoas p where id = old.pessoa;
  if v_administra then
    update public.pessoas set administra = false where id = old.pessoa;
    update public.pessoas set administra = true, suspensa_em = null, suspensa_ate = null, suspensa_por = null where id = new.pessoa;
  elsif v_suspensa is not null then
    -- Vale a mais longa das duas.
    update public.pessoas p set
      suspensa_em = case when public.esta_suspensa(p) then suspensa_em else v_suspensa end,
      suspensa_ate = case when v_ate is not null and not (public.esta_suspensa(p) and suspensa_ate is null)
        then greatest(suspensa_ate, v_ate) end,
      suspensa_por = coalesce(case when public.esta_suspensa(p) then suspensa_por end, v_por)
    where id = new.pessoa and not administra;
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

-- Bloqueios.

create function public.bloqueou(p_de uuid, p_para uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists (select from public.bloqueios where de = p_de and para = p_para);
$$;

-- Bloquear e pedir amizade ao mesmo tempo não deixa os dois amigos.
create function public.travar_par(p_a uuid, p_b uuid)
returns void language sql set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended('par ' || least(p_a, p_b) || ' ' || greatest(p_a, p_b), 0));
$$;

create function public.listar_bloqueios(p_eu uuid)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id, 'nome', p.nome, 'avatar', p.avatar, 'verificacao', public.selo_da_pessoa(p)) order by lower(p.nome), p.id), '[]')
  from public.bloqueios b join public.pessoas p on p.id = b.para
  where b.de = p_eu;
$$;

-- Desfaz a amizade ou o pedido, o que também encerra a chamada entre os dois e esconde a conversa. A outra pessoa não
-- é avisada. Responde a recusa, ou nulo.
create function public.bloquear(p_eu uuid, p_id uuid)
returns text language plpgsql set search_path = '' as $$
begin
  if p_eu = p_id or not exists (select from public.pessoas where id = p_id) then return 'sumiu'; end if;
  perform public.travar_par(p_eu, p_id);
  if (select count(*) from public.bloqueios where de = p_eu and para <> p_id) >= 1000 then return 'limite'; end if;
  insert into public.bloqueios (de, para) values (p_eu, p_id) on conflict do nothing;
  delete from public.amizades where (de = p_eu and para = p_id) or (de = p_id and para = p_eu);
  -- Cada um sai das partidas do outro, inclusive das que só recebeu o convite.
  delete from public.participantes t using public.partidas p
  where p.codigo = t.partida and ((p.dono = p_eu and t.pessoa = p_id) or (p.dono = p_id and t.pessoa = p_eu));
  -- Os convites feitos só para a outra pessoa, nos servidores de quem bloqueou.
  delete from public.links_de_convite
  where para = p_id and not usado and public.papel_no_servidor(p_eu, servidor) = 'dono';
  return null;
end $$;

create function public.desbloquear(p_eu uuid, p_id uuid)
returns void language sql set search_path = '' as $$
  delete from public.bloqueios where de = p_eu and para = p_id;
$$;

-- Como antes, e agora sem passar por cima de um bloqueio. Quem foi bloqueado não fica sabendo.
create or replace function public.pedir_amizade(p_eu uuid, p_codigo text)
returns text language plpgsql set search_path = '' as $$
declare
  v_para uuid;
  v_atual public.amizades;
begin
  select id into v_para from public.pessoas where codigo = p_codigo;
  if v_para is null then return 'desconhecido'; end if;
  if v_para = p_eu then return 'proprio'; end if;
  perform public.travar_par(p_eu, v_para);
  if public.bloqueou(p_eu, v_para) then return 'bloqueada'; end if;
  if public.bloqueou(v_para, p_eu) then return 'desconhecido'; end if;

  if (select count(*) from public.amizades where p_eu in (de, para)) >= 500 then return 'limite'; end if;
  insert into public.amizades (de, para) values (p_eu, v_para) on conflict do nothing;
  if found then return 'enviado'; end if;

  select * into v_atual from public.amizades
  where (de = p_eu and para = v_para) or (de = v_para and para = p_eu);
  if v_atual.aceita_em is not null then return 'amigos'; end if;
  if v_atual.de = p_eu then return 'enviado'; end if;
  -- A outra pessoa já tinha pedido: os dois querem.
  update public.amizades set aceita_em = now() where de = v_para and para = p_eu;
  return 'aceito';
end $$;

-- Daqui até as denúncias, as mesmas funções de antes, agora sabendo dos bloqueios.

create or replace function public.compartilha_com(p_dela uuid, p_eu uuid)
returns boolean language sql stable set search_path = '' as $$
  select not public.bloqueou(p_dela, p_eu) and not public.bloqueou(p_eu, p_dela) and exists (
    select from public.partilhas s where s.pessoa = p_dela and (
      public.sao_amigos(p_eu, p_dela)
      or (s.com = 'servidores' and exists (
        select from public.membros a join public.membros b on b.servidor = a.servidor
        where a.pessoa = p_eu and b.pessoa = p_dela))));
$$;

-- As mensagens de quem a pessoa bloqueou continuam vindo, para a conversa do canal fazer sentido, e o aplicativo as
-- esconde.
create or replace function public.mensagem_de_canal(p_eu uuid, m public.mensagens_de_canal)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', m.id, 'minha', m.de = p_eu, 'texto', m.texto, 'em', m.enviada_em, 'fixada', m.fixada_em is not null,
    'autor', jsonb_build_object('id', p.id, 'nome', p.nome, 'avatar', p.avatar, 'verificacao', public.selo_da_pessoa(p)),
    'reacoes', public.ver_reacoes(p_eu, m.id, null)) || public.ver_anexos(m.imagens, m.gif, m.id, null)
    || case when public.bloqueou(p_eu, m.de) then '{"bloqueada": true}'::jsonb else '{}' end
  from public.pessoas p where p.id = m.de;
$$;

-- Com um bloqueio, nenhum dos dois vê se o outro está online nem o que joga.
create or replace function public.listar_membros(p_eu uuid, p_servidor uuid)
returns jsonb language sql stable set search_path = '' as $$
  select case when public.papel_no_servidor(p_eu, p_servidor) is not null then (
    select jsonb_agg(jsonb_build_object(
      'id', p.id, 'nome', p.nome, 'avatar', p.avatar, 'verificacao', public.selo_da_pessoa(p), 'papel', m.papel,
      'estado', case when s.no_celular then 'online' when s.presente then p.estado else 'offline' end,
      'jogo', case
        when s.presente and p.jogo is not null then jsonb_build_object('nome', p.jogo, 'appId', p.jogo_steam)
        when s.no_celular then jsonb_build_object('nome', p.celular_jogo, 'appId', null, 'noCelular', true) end
    ) || case when b.meu then '{"bloqueada": true}'::jsonb else '{}' end
    order by array_position(array['dono', 'moderador', 'membro'], m.papel), lower(p.nome), p.id)
    from public.membros m
    join public.pessoas p on p.id = m.pessoa
    cross join lateral (select public.bloqueou(p_eu, p.id) as meu, public.bloqueou(p.id, p_eu) as dela) b
    cross join lateral (select
      not b.meu and not b.dela and coalesce(p.visto_em > now() - interval '7 minutes', false) as presente,
      not b.meu and not b.dela and coalesce(p.celular_em > now() - interval '7 minutes', false) as no_celular) s
    where m.servidor = p_servidor) end;
$$;

-- O que uma pessoa bloqueada escreve não conta como novo.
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
          where canal = c.id and id > greatest(m.desde, coalesce(l.lida, 0)) and de <> p_eu
            and de not in (select para from public.bloqueios where de = p_eu) limit 100) x) n
      where c.servidor = s.id)
  ) order by m.entrou_em, s.id), '[]')
  from public.membros m join public.servidores s on s.id = m.servidor
  where m.pessoa = p_eu;
$$;

create or replace function public.ver_analises(p_eu uuid, p_jogo bigint, p_ordem text, p_recomenda boolean, p_pular int)
returns jsonb language sql stable set search_path = '' as $$
  with do_jogo as (
    select a.* from public.analises a join public.pessoas p on p.id = a.pessoa
    where a.jogo = p_jogo and not public.esta_suspensa(p) and not public.bloqueou(p_eu, a.pessoa)
  ), pagina as (
    select a.*, row_number() over (order by case when p_ordem = 'uteis' then v.votos end desc nulls last, a.criada_em desc, a.id desc) as lugar
    from do_jogo a
    cross join lateral (select count(*) as votos from public.votos_nas_analises where analise = a.id) v
    where a.pessoa <> p_eu and (p_recomenda is null or a.recomenda = p_recomenda)
    order by lugar limit 20 offset p_pular
  )
  select jsonb_build_object(
    'total', (select count(*) from do_jogo),
    'recomendam', (select count(*) from do_jogo where recomenda),
    'minha', (select public.mostrar_analise(p_eu, a) from public.analises a where a.jogo = p_jogo and a.pessoa = p_eu),
    'analises', coalesce((
      select jsonb_agg(public.mostrar_analise(p_eu, a) order by g.lugar)
      from pagina g join public.analises a on a.id = g.id), '[]'));
$$;

-- Denúncias.

-- Copia o que a pessoa vê e quer denunciar. Nada do que está em volta vai junto. Responde a recusa ou o id, com as
-- imagens que o servidor ainda precisa copiar.
create function public.denunciar(p_eu uuid, p_tipo text, p_alvo text, p_motivo text, p_texto text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_id uuid;
  v_acusada uuid;
  v_copia jsonb;
begin
  if p_tipo = 'conversa' then
    select m.de, jsonb_build_object('texto', m.texto, 'gif', m.gif, 'imagens', m.imagens, 'em', m.enviada_em)
    into v_acusada, v_copia
    from public.mensagens m join public.conversas c on c.id = m.conversa
    where m.id = p_alvo::bigint and p_eu in (c.a, c.b);
  elsif p_tipo = 'canal' then
    select m.de, jsonb_build_object('texto', m.texto, 'gif', m.gif, 'imagens', m.imagens, 'em', m.enviada_em,
      'canal', c.nome, 'servidor', s.nome)
    into v_acusada, v_copia
    from public.mensagens_de_canal m join public.canais c on c.id = m.canal join public.servidores s on s.id = c.servidor
    where m.id = p_alvo::bigint and public.papel_no_servidor(p_eu, s.id) is not null;
  elsif p_tipo = 'analise' then
    select pessoa, jsonb_build_object('texto', texto, 'jogo', jogo::text, 'recomenda', recomenda, 'em', coalesce(mudou_em, criada_em))
    into v_acusada, v_copia from public.analises where id = p_alvo::bigint;
  elsif p_tipo = 'pessoa' then
    -- A descrição só vai se quem denuncia a vê.
    select p.id, jsonb_build_object('texto', case when public.sao_amigos(p_eu, p.id) then p.descricao else '' end,
      -- O Postgres quebra o base64 em linhas.
      'foto', (select replace(encode(imagem, 'base64'), chr(10), '') from public.fotos where pessoa = p.id))
    into v_acusada, v_copia from public.pessoas p where p.id = p_alvo::uuid;
  else
    select m.pessoa, jsonb_build_object('servidor', s.nome, 'simbolo', s.simbolo, 'cor', s.cor)
    into v_acusada, v_copia
    from public.servidores s join public.membros m on m.servidor = s.id and m.papel = 'dono'
    where s.id = p_alvo::uuid and public.papel_no_servidor(p_eu, s.id) is not null;
  end if;
  if v_acusada is null then return jsonb_build_object('recusa', 'sumiu'); end if;
  if v_acusada = p_eu then return jsonb_build_object('recusa', 'propria'); end if;

  -- Dois pedidos ao mesmo tempo não passam do limite nem viram duas denúncias.
  perform from public.pessoas where id = p_eu for no key update;
  select id into v_id from public.denuncias where de = p_eu and tipo = p_tipo and alvo = lower(p_alvo) and aberta;
  if v_id is not null then return jsonb_build_object('id', v_id, 'imagens', '[]'::jsonb); end if;
  if (select count(*) from public.denuncias where de = p_eu and criada_em > now() - interval '1 day') >= 20 then
    return jsonb_build_object('recusa', 'limite');
  end if;
  insert into public.denuncias (de, acusada, tipo, alvo, motivo, texto, copia)
  values (p_eu, v_acusada, p_tipo, lower(p_alvo), p_motivo, p_texto,
    v_copia || jsonb_build_object('nome', (select nome from public.pessoas where id = v_acusada)))
  returning id into v_id;
  -- O plano grátis guarda 1 GB. Com 200 MB de cópias, as novas denúncias vão sem as imagens, e a administração vê isso.
  if p_tipo in ('conversa', 'canal') and (select coalesce(sum(bytes), 0) from public.imagens_denunciadas) < 200 * 1024 * 1024 then
    insert into public.imagens_denunciadas (denuncia, imagem, ordem, largura, altura, bytes)
    select v_id, id, ordem, largura, altura, bytes from public.imagens
    where (p_tipo = 'canal' and de_canal = p_alvo::bigint) or (p_tipo = 'conversa' and de_conversa = p_alvo::bigint);
  end if;
  return jsonb_build_object('id', v_id, 'imagens', (
    select coalesce(jsonb_agg(imagem), '[]') from public.imagens_denunciadas where denuncia = v_id));
end $$;

create function public.imagens_copiadas(p_imagens uuid[])
returns void language sql set search_path = '' as $$
  update public.imagens_denunciadas set copiada = true where imagem = any (p_imagens);
$$;

create function public.lembrar_copia() returns trigger language plpgsql set search_path = '' as $$
begin
  insert into public.copias_apagadas (imagem) values (old.imagem) on conflict do nothing;
  return null;
end $$;
create trigger lembrar_copia after delete on public.imagens_denunciadas
for each row execute function public.lembrar_copia();

-- As cópias duram 180 dias depois da decisão. As denúncias que envolvem crianças ou adolescentes não saem sozinhas,
-- porque a lei pede para preservá-las. Responde os arquivos que podem sair, até 100 por vez.
create function public.copias_para_apagar()
returns jsonb language plpgsql set search_path = '' as $$
begin
  delete from public.denuncias where not aberta and motivo <> 'menor' and decidida_em < now() - interval '180 days';
  -- A mesma imagem pode estar em outra denúncia.
  delete from public.copias_apagadas c where exists (select from public.imagens_denunciadas where imagem = c.imagem);
  return (select coalesce(jsonb_agg(imagem), '[]')
    from (select imagem from public.copias_apagadas order by desde limit 100) x);
end $$;

create function public.copias_foram_apagadas(p_imagens uuid[])
returns void language sql set search_path = '' as $$
  delete from public.copias_apagadas where imagem = any (p_imagens);
$$;

-- As denúncias que a pessoa fez, e as decisões sobre o que ela publicou. Quem teve algo removido vê a decisão, e nunca
-- quem denunciou, o que essa pessoa escreveu nem quando. De um conteúdo mantido, o autor não fica sabendo.
create function public.minhas_denuncias(p_eu uuid)
returns jsonb language sql stable set search_path = '' as $$
  with feitas as (
    select d.*, 'denunciante' as papel, not vista_pelo_denunciante as nova,
      not aberta and decisao = 'manter' and contestacao is null as contesta, coalesce(decidida_em, criada_em) as quando
    from public.denuncias d where de = p_eu
  ), recebidas as (
    -- Várias pessoas podem ter denunciado a mesma coisa, e a decisão foi uma só.
    select distinct on (tipo, alvo, decidida_em) d.*, 'autor' as papel, not vista_pelo_autor as nova,
      not aberta and decisao <> 'manter' and contestacao is null as contesta, decidida_em as quando
    from public.denuncias d
    where acusada = p_eu and decisao is not null and (decisao <> 'manter' or contestada_por = 'autor')
    order by tipo, alvo, decidida_em, contestacao nulls last, id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id, 'papel', papel, 'tipo', tipo, 'motivo', motivo, 'quando', quando, 'emAnalise', aberta,
    'decisao', decisao, 'dias', dias, 'explicacao', explicacao, 'nova', nova, 'podeContestar', contesta,
    'contestada', contestacao is not null and contestada_por = papel,
    'trecho', left(coalesce(nullif(copia->>'texto', ''), copia->>'servidor', ''), 200),
    'nome', case when papel = 'denunciante' then copia->>'nome' end
  ) order by quando desc, id), '[]')
  from (select * from (select * from feitas union all select * from recebidas) t order by quando desc, id limit 50) x;
$$;

create function public.denuncias_vistas(p_eu uuid)
returns void language sql set search_path = '' as $$
  update public.denuncias set
    vista_pelo_denunciante = vista_pelo_denunciante or de is not distinct from p_eu,
    vista_pelo_autor = vista_pelo_autor or acusada is not distinct from p_eu
  where (de = p_eu and not vista_pelo_denunciante) or (acusada = p_eu and not vista_pelo_autor);
$$;

-- Reabre a denúncia, uma vez só. Quando é o autor, reabre a decisão para todos que denunciaram. Falso se não der.
create function public.contestar(p_eu uuid, p_id uuid, p_texto text)
returns boolean language plpgsql set search_path = '' as $$
begin
  update public.denuncias d set aberta = true, contestacao = p_texto,
    contestada_por = case when d.decisao = 'manter' then 'denunciante' else 'autor' end
  from public.denuncias esta
  where esta.id = p_id and not d.aberta and d.contestacao is null and (
    (d.id = p_id and d.decisao = 'manter' and d.de = p_eu)
    or (d.decisao <> 'manter' and d.acusada = p_eu
      and d.tipo = esta.tipo and d.alvo = esta.alvo and d.decidida_em = esta.decidida_em));
  return found;
end $$;

-- Só quem administra usa. O servidor confere o papel antes de chamar.

create function public.mostrar_denuncia(d public.denuncias)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', d.id, 'tipo', d.tipo, 'motivo', d.motivo, 'texto', d.texto, 'criadaEm', d.criada_em, 'aberta', d.aberta,
    'copia', d.copia - 'foto', 'decisao', d.decisao, 'explicacao', d.explicacao, 'dias', d.dias, 'laudo', d.laudo, 'decididaEm', d.decidida_em,
    'contestacao', d.contestacao, 'contestadaPor', d.contestada_por,
    'de', (select jsonb_build_object('id', p.id, 'nome', p.nome, 'avatar', p.avatar, 'verificacao', public.selo_da_pessoa(p))
      from public.pessoas p where p.id = d.de),
    'acusada', (select jsonb_build_object('id', p.id, 'nome', p.nome, 'avatar', p.avatar, 'verificacao', public.selo_da_pessoa(p),
      'suspensa', public.esta_suspensa(p), 'suspensaAte', p.suspensa_ate) from public.pessoas p where p.id = d.acusada),
    -- Ajuda a ver quem repete, e quantas pessoas reclamaram da mesma coisa.
    'mesmoAlvo', (select count(*) from public.denuncias where tipo = d.tipo and alvo = d.alvo and id <> d.id),
    'jaPunida', (select count(distinct (tipo, alvo)) from public.denuncias
      where acusada = d.acusada and decisao <> 'manter' and (tipo, alvo) <> (d.tipo, d.alvo)));
$$;

-- As abertas começam pelas mais graves e antigas. As decididas, pelas mais novas.
create function public.admin_denuncias(p_abertas boolean)
returns jsonb language sql stable set search_path = '' as $$
  with ordenadas as (
    select id, row_number() over (order by
      case when p_abertas then motivo not in ('menor', 'intima', 'crime') end,
      case when p_abertas then criada_em end, decidida_em desc, id) as lugar
    from public.denuncias where aberta = p_abertas
  )
  select jsonb_build_object('total', (select count(*) from ordenadas), 'denuncias', coalesce((
    select jsonb_agg(public.mostrar_denuncia(d) order by o.lugar)
    from ordenadas o join public.denuncias d on d.id = o.id where o.lugar <= 50), '[]'));
$$;

-- Uma só, com a foto do perfil e as imagens.
create function public.admin_denuncia(p_id uuid)
returns jsonb language sql stable set search_path = '' as $$
  select public.mostrar_denuncia(d) || jsonb_build_object('foto', d.copia->'foto', 'imagens', (
    select coalesce(jsonb_agg(jsonb_build_object('id', imagem, 'largura', largura, 'altura', altura, 'copiada', copiada) order by ordem), '[]')
    from public.imagens_denunciadas where denuncia = d.id))
  from public.denuncias d where d.id = p_id;
$$;

-- `manter` não muda nada. `remover` apaga só o que foi denunciado: a mensagem, a análise, a foto enviada e a descrição
-- do perfil, ou o servidor. `suspender`, por alguns dias, e `banir`, sem prazo, fazem o mesmo com a conta fora, mas não
-- apagam o servidor. Banir por um crime exige o laudo da investigação, e os três motivos abaixo são sempre crimes. Enquanto
-- ele não sai, dá para suspender e, depois, trocar a suspensão pelo banimento.
-- Responde a recusa, ou quem precisa saber que algo mudou.
create function public.admin_decidir(p_id uuid, p_decisao text, p_explicacao text, p_dias int, p_laudo text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  d public.denuncias;
  v_mudou jsonb := '{}';
begin
  select * into d from public.denuncias where id = p_id
    and (aberta or (decisao = 'suspender' and p_decisao = 'banir')) for update;
  if d.id is null then return jsonb_build_object('recusa', 'decidida'); end if;
  if p_decisao = 'banir' and d.motivo in ('menor', 'intima', 'crime') and p_laudo is null then
    return jsonb_build_object('recusa', 'laudo');
  end if;
  if p_decisao in ('suspender', 'banir') then
    if d.acusada is null or not public.admin_suspender(d.acusada, true, case when p_decisao = 'suspender' then p_dias end, p_explicacao) then return jsonb_build_object('recusa', 'conta'); end if;
    v_mudou := jsonb_build_object('suspensa', d.acusada);
  end if;
  if p_decisao <> 'manter' then
    if d.tipo = 'conversa' then
      with apagada as (delete from public.mensagens where id = d.alvo::bigint returning conversa)
      select v_mudou || jsonb_build_object('pessoas', jsonb_build_array(c.a, c.b)) into v_mudou
      from (select 1) um left join apagada on true left join public.conversas c on c.id = apagada.conversa;
    elsif d.tipo = 'canal' then
      with apagada as (delete from public.mensagens_de_canal where id = d.alvo::bigint returning canal)
      select v_mudou || coalesce(jsonb_build_object('canal', c.id, 'servidor', s.id, 'giro', s.giro), '{}') into v_mudou
      from (select 1) um left join apagada on true left join public.canais c on c.id = apagada.canal
      left join public.servidores s on s.id = c.servidor;
    elsif d.tipo = 'analise' then
      delete from public.analises where id = d.alvo::bigint;
    elsif d.tipo = 'pessoa' then
      update public.pessoas set descricao = '', avatar = case when foto_escolhida then null else avatar end, foto_escolhida = false
      where id = d.acusada;
      delete from public.fotos where pessoa = d.acusada;
    elsif p_decisao = 'remover' then
      select v_mudou || jsonb_build_object('servidor', id, 'giro', giro) into v_mudou
      from (select 1) um left join public.servidores on id = d.alvo::uuid;
      delete from public.servidores where id = d.alvo::uuid;
    end if;
  end if;
  -- Quem denunciou a mesma coisa recebe a mesma resposta. O que foi mantido por um motivo pode cair por outro.
  update public.denuncias set aberta = false, decisao = p_decisao, explicacao = p_explicacao, decidida_em = now(),
    dias = case when p_decisao = 'suspender' then p_dias end, laudo = case when p_decisao = 'banir' then p_laudo end,
    vista_pelo_denunciante = false,
    vista_pelo_autor = p_decisao = 'manter' and contestada_por is distinct from 'autor'
  where id = p_id or (aberta and tipo = d.tipo and alvo = d.alvo and contestada_por is not distinct from d.contestada_por
    and (p_decisao <> 'manter' or motivo = d.motivo or contestada_por = 'autor'));
  return v_mudou;
end $$;

create or replace function public.admin_resumo()
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'pessoas', (select count(*) from public.pessoas),
    'servidores', (select count(*) from public.servidores),
    'assinantes', (select count(*) from public.assinaturas a join public.pessoas p on p.id = a.pessoa
      where not p.administra and (a.ate is null or a.ate > now())),
    'suspensas', (select count(*) from public.pessoas p where public.esta_suspensa(p)),
    'denuncias', (select count(*) from public.denuncias where aberta),
    'verificadas', (select count(*) from public.pessoas where verificacao is not null)
      + (select count(*) from public.servidores where oficial_como is not null));
$$;

-- Ao juntar contas, os bloqueios e as denúncias vêm junto. Um bloqueio de uma delas vale mais que a amizade da outra.
create function public.juntar_bloqueios() returns trigger language plpgsql set search_path = '' as $$
begin
  insert into public.bloqueios (de, para, criado_em)
  select new.pessoa, para, criado_em from public.bloqueios where de = old.pessoa and para <> new.pessoa
  union all
  select de, new.pessoa, criado_em from public.bloqueios where para = old.pessoa and de <> new.pessoa
  on conflict do nothing;
  delete from public.amizades where new.pessoa in (de, para) and (public.bloqueou(de, para) or public.bloqueou(para, de));
  update public.denuncias set de = new.pessoa where de = old.pessoa;
  update public.denuncias set acusada = new.pessoa where acusada = old.pessoa;
  return null;
end $$;
create trigger juntar_bloqueios after update of pessoa on public.logins
for each row when (old.pessoa <> new.pessoa) execute function public.juntar_bloqueios();

-- No Supabase, funções novas em `public` nascem abertas à internet.
revoke all on function
  public.esta_suspensa(public.pessoas),
  public.admin_suspender(uuid, boolean, int, text),
  public.bloqueou(uuid, uuid),
  public.travar_par(uuid, uuid),
  public.listar_bloqueios(uuid),
  public.bloquear(uuid, uuid),
  public.desbloquear(uuid, uuid),
  public.denunciar(uuid, text, text, text, text),
  public.imagens_copiadas(uuid[]),
  public.lembrar_copia(),
  public.copias_para_apagar(),
  public.copias_foram_apagadas(uuid[]),
  public.minhas_denuncias(uuid),
  public.denuncias_vistas(uuid),
  public.contestar(uuid, uuid, text),
  public.mostrar_denuncia(public.denuncias),
  public.admin_denuncias(boolean),
  public.admin_denuncia(uuid),
  public.admin_decidir(uuid, text, text, int, text),
  public.juntar_bloqueios()
from public, anon, authenticated;
