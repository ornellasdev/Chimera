-- O bate-papo dos servidores: chat nas salas de voz, reações, mensagens fixadas, busca, canais silenciados e a
-- situação de cada membro. Nas chamadas, a câmera passa a ir junto com a tela.
alter table public.mensagens_de_canal add fixada_em timestamptz;
create index mensagens_de_canal_fixadas on public.mensagens_de_canal (canal, fixada_em) where fixada_em is not null;
alter table public.leituras add silenciado boolean not null default false;
-- Nula nos aplicativos até a 0.24.0, que não recebem a câmera junto com a tela.
alter table public.na_voz add camera boolean;

create table public.reacoes (
  id bigint generated always as identity primary key,
  -- Uma mensagem de um canal ou de uma conversa com um amigo.
  de_canal bigint references public.mensagens_de_canal on delete cascade,
  de_conversa bigint references public.mensagens on delete cascade,
  pessoa uuid not null references public.pessoas on delete cascade,
  emoji text not null check (length(emoji) between 1 and 20),
  check (num_nonnulls(de_canal, de_conversa) = 1),
  unique nulls not distinct (de_canal, de_conversa, emoji, pessoa)
);
create index reacoes_de_conversa on public.reacoes (de_conversa) where de_conversa is not null;
create index reacoes_pessoa on public.reacoes (pessoa);
alter table public.reacoes enable row level security;
revoke all on public.reacoes from public, anon, authenticated;

-- As reações de uma mensagem, na ordem em que cada emoji apareceu, com os primeiros nomes de quem reagiu.
create function public.ver_reacoes(p_eu uuid, p_de_canal bigint, p_de_conversa bigint)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('emoji', emoji, 'quantas', quantas, 'minha', minha, 'nomes', nomes) order by primeira), '[]')
  from (
    select r.emoji, count(*) as quantas, bool_or(r.pessoa = p_eu) as minha, min(r.id) as primeira,
      to_jsonb((array_agg(p.nome order by r.id))[1:10]) as nomes
    from public.reacoes r join public.pessoas p on p.id = r.pessoa
    where r.de_canal = p_de_canal or r.de_conversa = p_de_conversa
    group by r.emoji
  ) x;
$$;

-- Põe ou tira a reação. Falso se a mensagem já tiver 20 emojis diferentes. Quem chama confere se a pessoa pode ler.
create function public.reagir(p_eu uuid, p_de_canal bigint, p_de_conversa bigint, p_emoji text, p_por boolean)
returns boolean language plpgsql set search_path = '' as $$
begin
  if not p_por then
    delete from public.reacoes
    where pessoa = p_eu and emoji = p_emoji and (de_canal = p_de_canal or de_conversa = p_de_conversa);
    return true;
  end if;
  if (select count(distinct emoji) from public.reacoes
      where emoji <> p_emoji and (de_canal = p_de_canal or de_conversa = p_de_conversa)) >= 20 then return false; end if;
  insert into public.reacoes (de_canal, de_conversa, pessoa, emoji) values (p_de_canal, p_de_conversa, p_eu, p_emoji)
  on conflict do nothing;
  return true;
end $$;

-- Ao juntar contas, as reações vão junto. As repetidas somem com a conta antiga.
create function public.juntar_reacoes() returns trigger language plpgsql set search_path = '' as $$
begin
  update public.reacoes r set pessoa = new.pessoa
  where pessoa = old.pessoa and not exists (
    select from public.reacoes outra where outra.pessoa = new.pessoa and outra.emoji = r.emoji
      and outra.de_canal is not distinct from r.de_canal and outra.de_conversa is not distinct from r.de_conversa);
  return null;
end $$;
create trigger juntar_reacoes after update of pessoa on public.logins
for each row when (old.pessoa <> new.pessoa) execute function public.juntar_reacoes();

-- Uma mensagem de canal como o aplicativo a recebe, em qualquer lista.
create function public.mensagem_de_canal(p_eu uuid, m public.mensagens_de_canal)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', m.id, 'minha', m.de = p_eu, 'texto', m.texto, 'em', m.enviada_em, 'fixada', m.fixada_em is not null,
    'autor', jsonb_build_object('id', p.id, 'nome', p.nome, 'avatar', p.avatar),
    'reacoes', public.ver_reacoes(p_eu, m.id, null))
  from public.pessoas p where p.id = m.de;
$$;

create function public.le_o_canal(p_eu uuid, p_canal bigint)
returns boolean language sql stable set search_path = '' as $$
  select exists (select from public.canais where id = p_canal and public.papel_no_servidor(p_eu, servidor) is not null);
$$;

-- Como antes, e agora também nas salas de voz.
create or replace function public.ler_canal(p_eu uuid, p_canal bigint, p_antes bigint)
returns jsonb language sql stable set search_path = '' as $$
  select case when public.le_o_canal(p_eu, p_canal) then jsonb_build_object('mensagens', coalesce((
    select jsonb_agg(public.mensagem_de_canal(p_eu, m) order by m.id)
    from (
      select * from public.mensagens_de_canal
      where canal = p_canal and (p_antes is null or id < p_antes) order by id desc limit 50
    ) m), '[]')) end;
$$;

create or replace function public.enviar_no_canal(p_eu uuid, p_canal bigint, p_texto text, p_chave uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_servidor uuid;
  v_id bigint;
begin
  -- A trava faz os números das mensagens do canal aparecerem em ordem para quem lê.
  select servidor into v_servidor from public.canais
  where id = p_canal and public.papel_no_servidor(p_eu, servidor) is not null for update;
  if v_servidor is null then return jsonb_build_object('recusa', 'canal'); end if;
  select id into v_id from public.mensagens_de_canal where de = p_eu and chave = p_chave;
  if v_id is null then
    if (select count(*) from public.mensagens_de_canal
        where de = p_eu and enviada_em > now() - interval '1 minute') >= 60 then
      return jsonb_build_object('recusa', 'limite');
    end if;
    insert into public.mensagens_de_canal (canal, de, texto, chave) values (p_canal, p_eu, p_texto, p_chave)
    on conflict (de, chave) do update set chave = excluded.chave
    returning id into v_id;
    insert into public.leituras (canal, pessoa, lida) values (p_canal, p_eu, v_id)
    on conflict (canal, pessoa) do update set lida = greatest(leituras.lida, excluded.lida);
  end if;
  return jsonb_build_object('id', v_id, 'servidor', v_servidor,
    'giro', (select giro from public.servidores where id = v_servidor));
end $$;

-- “Já volto” é achado por “ja”.
create function public.sem_acento(p_texto text)
returns text language sql immutable set search_path = '' as $$
  select translate(lower(p_texto), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn');
$$;

-- As 50 mensagens mais novas com o texto. Nulo se a pessoa não puder ler.
create function public.buscar_no_canal(p_eu uuid, p_canal bigint, p_busca text)
returns jsonb language sql stable set search_path = '' as $$
  select case when public.le_o_canal(p_eu, p_canal) then jsonb_build_object('mensagens', coalesce((
    select jsonb_agg(public.mensagem_de_canal(p_eu, m) order by m.id desc)
    from (
      select * from public.mensagens_de_canal
      where canal = p_canal and position(public.sem_acento(p_busca) in public.sem_acento(texto)) > 0
      order by id desc limit 50
    ) m), '[]')) end;
$$;

-- Da que foi fixada por último para a primeira.
create function public.ver_fixadas(p_eu uuid, p_canal bigint)
returns jsonb language sql stable set search_path = '' as $$
  select case when public.le_o_canal(p_eu, p_canal) then jsonb_build_object('mensagens', coalesce((
    select jsonb_agg(public.mensagem_de_canal(p_eu, m) order by m.fixada_em desc, m.id desc)
    from public.mensagens_de_canal m where canal = p_canal and fixada_em is not null), '[]')) end;
$$;

-- Onde a mensagem está e o papel da pessoa ali, para avisar o servidor. Nulo se ela não puder ler.
create function public.lugar_da_mensagem(p_eu uuid, p_id bigint)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('canal', c.id, 'servidor', s.id, 'giro', s.giro, 'papel', e.papel)
  from public.mensagens_de_canal m
  join public.canais c on c.id = m.canal
  join public.servidores s on s.id = c.servidor
  join public.membros e on e.servidor = s.id and e.pessoa = p_eu
  where m.id = p_id;
$$;

create function public.reagir_no_canal(p_eu uuid, p_id bigint, p_emoji text, p_por boolean)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_lugar jsonb := public.lugar_da_mensagem(p_eu, p_id);
begin
  if v_lugar is null then return jsonb_build_object('recusa', 'mensagem'); end if;
  if not public.reagir(p_eu, p_id, null, p_emoji, p_por) then return jsonb_build_object('recusa', 'muitas_reacoes'); end if;
  return v_lugar;
end $$;

-- O dono e os moderadores fixam, até 50 por canal.
create function public.fixar_no_canal(p_eu uuid, p_id bigint, p_fixar boolean)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_lugar jsonb := public.lugar_da_mensagem(p_eu, p_id);
begin
  if v_lugar is null then return jsonb_build_object('recusa', 'mensagem'); end if;
  if v_lugar->>'papel' = 'membro' then return jsonb_build_object('recusa', 'permissao'); end if;
  if p_fixar and (select count(*) from public.mensagens_de_canal
      where canal = (v_lugar->>'canal')::bigint and fixada_em is not null and id <> p_id) >= 50 then
    return jsonb_build_object('recusa', 'muitas_fixadas');
  end if;
  update public.mensagens_de_canal set fixada_em = case when p_fixar then coalesce(fixada_em, now()) end where id = p_id;
  return v_lugar;
end $$;

-- Só muda para a própria pessoa: o canal para de mostrar que há mensagens novas.
create function public.silenciar_canal(p_eu uuid, p_canal bigint, p_silenciado boolean)
returns boolean language plpgsql set search_path = '' as $$
begin
  if not public.le_o_canal(p_eu, p_canal) then return false; end if;
  insert into public.leituras (canal, pessoa, lida, silenciado) values (p_canal, p_eu, 0, p_silenciado)
  on conflict (canal, pessoa) do update set silenciado = excluded.silenciado;
  return true;
end $$;

-- Como antes, e agora com os canais que a pessoa silenciou.
create or replace function public.listar_servidores(p_eu uuid)
returns jsonb language sql volatile set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', s.id, 'nome', s.nome, 'simbolo', s.simbolo, 'cor', s.cor, 'papel', m.papel, 'giro', s.giro,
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

-- Como antes, e agora com a situação e o jogo de cada um, como os amigos veem. Quem está invisível aparece offline.
create or replace function public.listar_membros(p_eu uuid, p_servidor uuid)
returns jsonb language sql stable set search_path = '' as $$
  select case when public.papel_no_servidor(p_eu, p_servidor) is not null then (
    select jsonb_agg(jsonb_build_object(
      'id', p.id, 'nome', p.nome, 'avatar', p.avatar, 'papel', m.papel,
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

-- Como antes, e agora com as reações.
create or replace function public.ler_conversa(p_eu uuid, p_com uuid, p_antes bigint)
returns jsonb language sql stable set search_path = '' as $$
  select case when public.sao_amigos(p_eu, p_com) then jsonb_build_object(
    'mensagens', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'minha', de = p_eu, 'texto', texto, 'em', enviada_em,
        'reacoes', public.ver_reacoes(p_eu, null, id)) order by id)
      from (
        select m.* from public.mensagens m join public.conversas c on c.id = m.conversa
        where c.a = least(p_eu, p_com) and c.b = greatest(p_eu, p_com) and (p_antes is null or m.id < p_antes)
        order by m.id desc limit 50
      ) ultimas), '[]')) end;
$$;

-- Devolve o amigo da conversa, para avisá-lo.
create function public.reagir_na_conversa(p_eu uuid, p_id bigint, p_emoji text, p_por boolean)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_amigo uuid;
begin
  select case when c.a = p_eu then c.b else c.a end into v_amigo
  from public.mensagens m join public.conversas c on c.id = m.conversa where m.id = p_id and p_eu in (c.a, c.b);
  if v_amigo is null or not public.sao_amigos(p_eu, v_amigo) then return jsonb_build_object('recusa', 'mensagem'); end if;
  if not public.reagir(p_eu, null, p_id, p_emoji, p_por) then return jsonb_build_object('recusa', 'muitas_reacoes'); end if;
  return jsonb_build_object('amigo', v_amigo);
end $$;

-- Como antes, e agora com a câmera separada da tela.
create or replace function public.ver_sala(p_sala text)
returns jsonb language sql volatile set search_path = '' as $$
  select jsonb_build_object(
    'quando', public.entrada_na_voz(clock_timestamp()),
    'pessoas', coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome, 'avatar', p.avatar,
      'entrou', public.entrada_na_voz(v.entrou_em), 'mudo', v.mudo, 'surdo', v.surdo, 'tela', v.tela, 'camera', v.camera)
      order by v.entrou_em, p.id), '[]'))
  from public.na_voz v join public.pessoas p on p.id = v.pessoa
  where v.sala = p_sala;
$$;

-- O valor padrão deixa a função que já está no ar continuar chamando.
drop function public.entrar_na_voz(uuid, bigint, uuid, uuid, boolean, boolean);
create function public.entrar_na_voz(p_eu uuid, p_canal bigint, p_amigo uuid, p_bilhete uuid, p_mudo boolean, p_surdo boolean,
  p_camera boolean default null)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_sala text;
  v_antes text;
begin
  if p_canal is not null then
    if not exists (select from public.canais c where c.id = p_canal and c.tipo = 'voz'
      and public.papel_no_servidor(p_eu, c.servidor) is not null) then
      return jsonb_build_object('recusa', 'canal');
    end if;
    v_sala := 'canal ' || p_canal;
  else
    if not public.sao_amigos(p_eu, p_amigo) then return jsonb_build_object('recusa', 'amigo'); end if;
    v_sala := public.sala_de_amigos(p_eu, p_amigo);
  end if;
  -- Duas entradas ao mesmo tempo não passam do limite.
  perform pg_advisory_xact_lock(hashtextextended(v_sala, 0));
  if (select count(*) from public.na_voz where sala = v_sala and pessoa <> p_eu) >= 8 then
    return jsonb_build_object('recusa', 'lotada');
  end if;
  delete from public.na_voz where pessoa = p_eu returning sala into v_antes;
  insert into public.na_voz (pessoa, canal, amigo, sala, bilhete, mudo, surdo, camera, entrou_em)
  values (p_eu, p_canal, p_amigo, v_sala, p_bilhete, p_mudo, p_surdo, p_camera, clock_timestamp());
  return jsonb_build_object('sala', v_sala, 'antes', case when v_antes <> v_sala then v_antes end);
end $$;

drop function public.manter_voz(uuid, uuid, boolean, boolean, boolean);
create function public.manter_voz(p_eu uuid, p_bilhete uuid, p_mudo boolean, p_surdo boolean, p_tela boolean,
  p_camera boolean default null)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_antes public.na_voz;
  v_agora public.na_voz;
begin
  select * into v_antes from public.na_voz where pessoa = p_eu and bilhete = p_bilhete for update;
  if v_antes.pessoa is null then return null; end if;
  update public.na_voz set visto_em = now(), mudo = coalesce(p_mudo, mudo), surdo = coalesce(p_surdo, surdo),
    tela = coalesce(p_tela, tela), camera = coalesce(p_camera, camera)
  where pessoa = p_eu returning * into v_agora;
  return jsonb_build_object('sala', v_antes.sala, 'mudou',
    (v_antes.mudo, v_antes.surdo, v_antes.tela, v_antes.camera) is distinct from
    (v_agora.mudo, v_agora.surdo, v_agora.tela, v_agora.camera));
end $$;

-- No Supabase, funções novas em `public` nascem abertas à internet.
revoke all on function
  public.ver_reacoes(uuid, bigint, bigint),
  public.reagir(uuid, bigint, bigint, text, boolean),
  public.juntar_reacoes(),
  public.mensagem_de_canal(uuid, public.mensagens_de_canal),
  public.le_o_canal(uuid, bigint),
  public.sem_acento(text),
  public.buscar_no_canal(uuid, bigint, text),
  public.ver_fixadas(uuid, bigint),
  public.lugar_da_mensagem(uuid, bigint),
  public.reagir_no_canal(uuid, bigint, text, boolean),
  public.fixar_no_canal(uuid, bigint, boolean),
  public.silenciar_canal(uuid, bigint, boolean),
  public.reagir_na_conversa(uuid, bigint, text, boolean),
  public.entrar_na_voz(uuid, bigint, uuid, uuid, boolean, boolean, boolean),
  public.manter_voz(uuid, uuid, boolean, boolean, boolean, boolean)
from public, anon, authenticated;
