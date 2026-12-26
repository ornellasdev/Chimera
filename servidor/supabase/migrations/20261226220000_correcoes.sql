-- Correções da 0.46.1: moderação, mensagens repetidas, música de contas suspensas e o modo invisível.

-- Como antes, e agora a música também some com a suspensão.
create or replace function public.admin_suspender(p_pessoa uuid, p_suspensa boolean, p_dias int default null, p_motivo text default null)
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
    update public.pessoas set visto_em = null, jogo = null, jogo_steam = null, celular_em = null, celular_jogo = null,
      musica = null, musica_artista = null, musica_faixa = null, musica_ate = null
    where id = p_pessoa;
    with fora as (delete from public.na_voz where pessoa = p_pessoa returning sala)
    insert into public.salas_a_avisar select sala from fora on conflict do nothing;
  end if;
  return true;
end $$;
revoke all on function public.admin_suspender(uuid, boolean, int, text) from public, anon, authenticated;

-- Como antes, com três correções. Trocar a suspensão pelo banimento atualiza todas as denúncias daquela decisão, e não
-- só a escolhida. O laudo vale para todas as denúncias que a decisão fecha, e não só para a escolhida. E o autor ainda
-- pode contestar quando a decisão mudou porque quem denunciou contestou antes.
create or replace function public.admin_decidir(p_id uuid, p_decisao text, p_explicacao text, p_dias int, p_laudo text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  d public.denuncias;
  v_mudou jsonb := '{}';
begin
  select * into d from public.denuncias where id = p_id
    and (aberta or (decisao = 'suspender' and p_decisao = 'banir')) for update;
  if d.id is null then return jsonb_build_object('recusa', 'decidida'); end if;
  if p_decisao = 'banir' and p_laudo is null and exists (
    select from public.denuncias
    where motivo in ('menor', 'intima', 'crime') and (id = p_id or (tipo = d.tipo and alvo = d.alvo
      and contestada_por is not distinct from d.contestada_por
      and (aberta or (not d.aberta and decisao = 'suspender' and decidida_em = d.decidida_em))))
  ) then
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
  where id = p_id or (tipo = d.tipo and alvo = d.alvo and contestada_por is not distinct from d.contestada_por and (
    (aberta and (p_decisao <> 'manter' or motivo = d.motivo or contestada_por = 'autor'))
    -- As irmãs da suspensão já estavam fechadas, com a mesma hora da decisão.
    or (not d.aberta and not aberta and decisao = 'suspender' and decidida_em = d.decidida_em)));
  return v_mudou;
end $$;
revoke all on function public.admin_decidir(uuid, text, text, int, text) from public, anon, authenticated;

-- Como antes, e o autor também pode contestar uma remoção que veio da contestação de quem denunciou.
create or replace function public.minhas_denuncias(p_eu uuid)
returns jsonb language sql stable set search_path = '' as $$
  with feitas as (
    select d.*, 'denunciante' as papel, not vista_pelo_denunciante as nova,
      not aberta and decisao = 'manter' and contestacao is null as contesta, coalesce(decidida_em, criada_em) as quando
    from public.denuncias d where de = p_eu
  ), recebidas as (
    -- Várias pessoas podem ter denunciado a mesma coisa, e a decisão foi uma só.
    select distinct on (tipo, alvo, decidida_em) d.*, 'autor' as papel, not vista_pelo_autor as nova,
      not aberta and decisao <> 'manter' and (contestacao is null or contestada_por = 'denunciante') as contesta,
      decidida_em as quando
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
revoke all on function public.minhas_denuncias(uuid) from public, anon, authenticated;

create or replace function public.contestar(p_eu uuid, p_id uuid, p_texto text)
returns boolean language plpgsql set search_path = '' as $$
begin
  update public.denuncias d set aberta = true, contestacao = p_texto,
    contestada_por = case when d.decisao = 'manter' then 'denunciante' else 'autor' end
  from public.denuncias esta
  where esta.id = p_id and not d.aberta and (
    (d.id = p_id and d.decisao = 'manter' and d.de = p_eu and d.contestacao is null)
    or (d.decisao <> 'manter' and d.acusada = p_eu and (d.contestacao is null or d.contestada_por = 'denunciante')
      and d.tipo = esta.tipo and d.alvo = esta.alvo and d.decidida_em = esta.decidida_em));
  return found;
end $$;
revoke all on function public.contestar(uuid, uuid, text) from public, anon, authenticated;

-- O prazo de uma suspensão que já acabou não diz mais nada.
create or replace function public.mostrar_denuncia(d public.denuncias)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', d.id, 'tipo', d.tipo, 'motivo', d.motivo, 'texto', d.texto, 'criadaEm', d.criada_em, 'aberta', d.aberta,
    'copia', d.copia - 'foto', 'decisao', d.decisao, 'explicacao', d.explicacao, 'dias', d.dias, 'laudo', d.laudo, 'decididaEm', d.decidida_em,
    'contestacao', d.contestacao, 'contestadaPor', d.contestada_por,
    'de', (select jsonb_build_object('id', p.id, 'nome', p.nome, 'avatar', p.avatar, 'verificacao', public.selo_da_pessoa(p))
      from public.pessoas p where p.id = d.de),
    'acusada', (select jsonb_build_object('id', p.id, 'nome', p.nome, 'avatar', p.avatar, 'verificacao', public.selo_da_pessoa(p),
      'suspensa', public.esta_suspensa(p), 'suspensaAte', case when public.esta_suspensa(p) then p.suspensa_ate end)
      from public.pessoas p where p.id = d.acusada),
    -- Ajuda a ver quem repete, e quantas pessoas reclamaram da mesma coisa.
    'mesmoAlvo', (select count(*) from public.denuncias where tipo = d.tipo and alvo = d.alvo and id <> d.id),
    'jaPunida', (select count(distinct (tipo, alvo)) from public.denuncias
      where acusada = d.acusada and decisao <> 'manter' and (tipo, alvo) <> (d.tipo, d.alvo)));
$$;
revoke all on function public.mostrar_denuncia(public.denuncias) from public, anon, authenticated;

-- Fechar o Kymera num computador não tira o modo invisível que a pessoa escolheu.
create or replace function public.marcar_presenca(p_eu uuid, p_estado text, p_jogo text, p_jogo_steam text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_aqui boolean := p_estado not in ('invisivel', 'saiu');
  v_invisivel boolean := p_estado = 'invisivel';
begin
  update public.pessoas set
    estado = case when p_estado = 'ausente' then 'ausente' else 'online' end,
    jogo = case when v_aqui then p_jogo end,
    jogo_steam = case when v_aqui then p_jogo_steam end,
    visto_em = case when v_aqui then now() end,
    invisivel = case when p_estado = 'saiu' then invisivel else v_invisivel end,
    celular_jogo = case when not v_invisivel then celular_jogo end,
    celular_em = case when not v_invisivel then celular_em end,
    musica = case when not v_invisivel then musica end,
    musica_artista = case when not v_invisivel then musica_artista end,
    musica_faixa = case when not v_invisivel then musica_faixa end,
    musica_ate = case when not v_invisivel then musica_ate end
  where id = p_eu;
  return public.listar_amigos(p_eu);
end $$;
revoke all on function public.marcar_presenca(uuid, text, text, text) from public, anon, authenticated;

-- Como antes, e a mesma chave só repete a mensagem na mesma conversa. Num envio repetido, as imagens não mudam de dono.
create or replace function public.enviar_mensagem(p_eu uuid, p_para uuid, p_texto text, p_chave uuid,
  p_imagens uuid[] default '{}', p_gif jsonb default null)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_conversa bigint;
  v_id bigint;
  v_onde bigint;
begin
  if not public.sao_amigos(p_eu, p_para) then return jsonb_build_object('recusa', 'amigos'); end if;
  select m.id into v_id from public.mensagens m join public.conversas c on c.id = m.conversa
  where m.de = p_eu and m.chave = p_chave and c.a = least(p_eu, p_para) and c.b = greatest(p_eu, p_para);
  if v_id is not null then return jsonb_build_object('id', v_id); end if;
  if (select count(*) from public.mensagens where de = p_eu and enviada_em > now() - interval '1 minute') >= 60 then
    return jsonb_build_object('recusa', 'limite');
  end if;
  insert into public.conversas (a, b) values (least(p_eu, p_para), greatest(p_eu, p_para)) on conflict do nothing;
  -- A trava faz os números das mensagens da conversa aparecerem em ordem para quem lê.
  select id into v_conversa from public.conversas
  where a = least(p_eu, p_para) and b = greatest(p_eu, p_para) for update;
  -- O mesmo envio pode ter chegado duas vezes ao mesmo tempo. A chave usada em outra conversa não vale aqui.
  select id, conversa into v_id, v_onde from public.mensagens where de = p_eu and chave = p_chave;
  if v_id is not null and v_onde = v_conversa then return jsonb_build_object('id', v_id); end if;
  if v_id is not null then return jsonb_build_object('recusa', 'amigos'); end if;
  if not public.separar_imagens(p_eu, p_imagens) then return jsonb_build_object('recusa', 'imagem'); end if;
  insert into public.mensagens (conversa, de, texto, chave, imagens, gif)
  values (v_conversa, p_eu, p_texto, p_chave, cardinality(p_imagens), p_gif) returning id into v_id;
  update public.imagens set de_conversa = v_id, ordem = array_position(p_imagens, id) where id = any (p_imagens);
  update public.conversas set
    lida_a = case when a = p_eu then greatest(lida_a, v_id) else lida_a end,
    lida_b = case when b = p_eu then greatest(lida_b, v_id) else lida_b end
  where id = v_conversa;
  return jsonb_build_object('id', v_id);
end $$;
revoke all on function public.enviar_mensagem(uuid, uuid, text, uuid, uuid[], jsonb) from public, anon, authenticated;

create or replace function public.enviar_no_canal(p_eu uuid, p_canal bigint, p_texto text, p_chave uuid,
  p_imagens uuid[] default '{}', p_gif jsonb default null)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_servidor uuid;
  v_id bigint;
  v_onde bigint;
begin
  -- A trava faz os números das mensagens do canal aparecerem em ordem para quem lê.
  select servidor into v_servidor from public.canais
  where id = p_canal and public.papel_no_servidor(p_eu, servidor) is not null for update;
  if v_servidor is null then return jsonb_build_object('recusa', 'canal'); end if;
  select id, canal into v_id, v_onde from public.mensagens_de_canal where de = p_eu and chave = p_chave;
  if v_id is null then
    if (select count(*) from public.mensagens_de_canal
        where de = p_eu and enviada_em > now() - interval '1 minute') >= 60 then
      return jsonb_build_object('recusa', 'limite');
    end if;
    if not public.separar_imagens(p_eu, p_imagens) then return jsonb_build_object('recusa', 'imagem'); end if;
    insert into public.mensagens_de_canal (canal, de, texto, chave, imagens, gif)
    values (p_canal, p_eu, p_texto, p_chave, cardinality(p_imagens), p_gif)
    on conflict (de, chave) do nothing
    returning id into v_id;
    if v_id is null then
      -- Chegou ao mesmo tempo por outro caminho. As imagens ficam com a mensagem que entrou primeiro.
      select id, canal into v_id, v_onde from public.mensagens_de_canal where de = p_eu and chave = p_chave;
    else
      v_onde := p_canal;
      update public.imagens set de_canal = v_id, ordem = array_position(p_imagens, id) where id = any (p_imagens);
      insert into public.leituras (canal, pessoa, lida) values (p_canal, p_eu, v_id)
      on conflict (canal, pessoa) do update set lida = greatest(leituras.lida, excluded.lida);
    end if;
  end if;
  -- A mesma chave em outro canal não é a mesma mensagem.
  if v_onde is distinct from p_canal then return jsonb_build_object('recusa', 'canal'); end if;
  return jsonb_build_object('id', v_id, 'servidor', v_servidor,
    'giro', (select giro from public.servidores where id = v_servidor));
end $$;
revoke all on function public.enviar_no_canal(uuid, bigint, text, uuid, uuid[], jsonb) from public, anon, authenticated;

-- Como antes, e agora a música de uma conta suspensa não aparece aos amigos.
create or replace function public.listar_amigos(p_eu uuid)
returns jsonb language sql stable set search_path = '' as $$
  with relacoes as (
    select a.aceita_em is not null as aceita, a.para = p_eu as recebida, p.*, public.selo_da_pessoa(p) as selo,
      public.esta_suspensa(p) as suspensa,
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
            then jsonb_build_object('nome', celular_jogo, 'appId', null, 'noCelular', true) end,
        'musica', case when not suspensa and musica_ate > now()
          then jsonb_build_object('nome', musica, 'artista', musica_artista, 'faixa', musica_faixa) end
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
revoke all on function public.listar_amigos(uuid) from public, anon, authenticated;

-- Quem já recebeu o pedido da outra pessoa pode aceitar pelo código mesmo com o limite de 500 linhas cheio.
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

  select * into v_atual from public.amizades
  where (de = p_eu and para = v_para) or (de = v_para and para = p_eu);
  if v_atual.de is not null then
    if v_atual.aceita_em is not null then return 'amigos'; end if;
    if v_atual.de = p_eu then return 'enviado'; end if;
    -- A outra pessoa já tinha pedido: os dois querem.
    update public.amizades set aceita_em = now() where de = v_para and para = p_eu;
    return 'aceito';
  end if;

  if (select count(*) from public.amizades where p_eu in (de, para)) >= 500 then return 'limite'; end if;
  insert into public.amizades (de, para) values (p_eu, v_para) on conflict do nothing;
  return 'enviado';
end $$;
revoke all on function public.pedir_amizade(uuid, text) from public, anon, authenticated;

-- Juntar contas agora preserva também os canais silenciados.
create or replace function public.juntar_servidores() returns trigger language plpgsql set search_path = '' as $$
declare
  v record;
begin
  for v in select * from public.membros where pessoa = old.pessoa loop
    delete from public.membros where servidor = v.servidor and pessoa = old.pessoa;
    insert into public.membros (servidor, pessoa, papel, desde, entrou_em)
    values (v.servidor, new.pessoa, v.papel, v.desde, v.entrou_em)
    -- Vale o papel mais alto dos dois.
    on conflict (servidor, pessoa) do update set
      papel = case
        when 'dono' in (membros.papel, excluded.papel) then 'dono'
        when 'moderador' in (membros.papel, excluded.papel) then 'moderador'
        else 'membro' end,
      desde = least(membros.desde, excluded.desde),
      entrou_em = least(membros.entrou_em, excluded.entrou_em);
  end loop;
  update public.mensagens_de_canal set de = new.pessoa where de = old.pessoa;
  insert into public.leituras (canal, pessoa, lida, silenciado)
  select canal, new.pessoa, lida, silenciado from public.leituras where pessoa = old.pessoa
  on conflict (canal, pessoa) do update set
    lida = greatest(leituras.lida, excluded.lida),
    silenciado = leituras.silenciado or excluded.silenciado;
  delete from public.leituras where pessoa = old.pessoa;
  return null;
end $$;
revoke all on function public.juntar_servidores() from public, anon, authenticated;

-- Quem parou de dar sinal há mais de 150 segundos não ocupa mais lugar na sala.
create or replace function public.entrar_na_voz(p_eu uuid, p_canal bigint, p_amigo uuid, p_bilhete uuid, p_mudo boolean, p_surdo boolean,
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
  delete from public.na_voz where sala = v_sala and visto_em < now() - interval '150 seconds';
  if (select count(*) from public.na_voz where sala = v_sala and pessoa <> p_eu) >= 8 then
    return jsonb_build_object('recusa', 'lotada');
  end if;
  delete from public.na_voz where pessoa = p_eu returning sala into v_antes;
  insert into public.na_voz (pessoa, canal, amigo, sala, bilhete, mudo, surdo, camera, entrou_em)
  values (p_eu, p_canal, p_amigo, v_sala, p_bilhete, p_mudo, p_surdo, p_camera, clock_timestamp());
  return jsonb_build_object('sala', v_sala, 'antes', case when v_antes <> v_sala then v_antes end);
end $$;
revoke all on function public.entrar_na_voz(uuid, bigint, uuid, uuid, boolean, boolean, boolean) from public, anon, authenticated;
