-- Partidas marcadas e jogos em comum.

create table public.partidas (
  -- Vai no link do convite. Saber o código não basta para ver a partida.
  codigo text primary key check (codigo ~ '^[A-Z0-9]{8}$'),
  dono uuid not null references public.pessoas on delete cascade,
  nome text not null check (length(nome) between 1 and 60),
  jogo text not null check (length(jogo) between 1 and 120),
  jogo_steam text check (jogo_steam ~ '^\d{1,10}$'),
  quando timestamptz not null,
  vagas int not null check (vagas between 2 and 20),
  -- Todos que estão nele veem a partida. Nulo quando ela é só dos convidados.
  servidor uuid references public.servidores on delete cascade,
  voz bigint references public.canais on delete set null,
  lembrar boolean not null default true
);
create index partidas_dono on public.partidas (dono);
create index partidas_servidor on public.partidas (servidor);
create index partidas_voz on public.partidas (voz);
create index partidas_quando on public.partidas (quando);

create table public.participantes (
  partida text not null references public.partidas on delete cascade,
  pessoa uuid not null references public.pessoas on delete cascade,
  -- Nulo para quem foi convidado e ainda não disse que vai.
  entrou_em timestamptz,
  primary key (partida, pessoa)
);
create index participantes_pessoa on public.participantes (pessoa);

-- Só existe para quem escolheu compartilhar os jogos. Apagar esta linha apaga a lista inteira.
create table public.partilhas (
  pessoa uuid primary key references public.pessoas on delete cascade,
  com text not null check (com in ('amigos', 'servidores'))
);

create table public.jogos_compartilhados (
  pessoa uuid not null references public.partilhas on delete cascade,
  -- O nome sem acentos, espaços nem sinais, para achar o mesmo jogo em lojas diferentes.
  chave text not null check (length(chave) between 1 and 120),
  loja text not null check (loja in ('steam', 'outra')),
  nome text not null check (length(nome) between 1 and 120),
  jogo_steam text check (jogo_steam ~ '^\d{1,10}$'),
  -- A pessoa tirou este jogo da lista. Ele fica marcado para não voltar sozinho.
  oculto boolean not null default false,
  primary key (pessoa, chave, loja)
);
create index jogos_compartilhados_steam on public.jogos_compartilhados (pessoa, jogo_steam) where jogo_steam is not null;

alter table public.partidas enable row level security;
alter table public.participantes enable row level security;
alter table public.partilhas enable row level security;
alter table public.jogos_compartilhados enable row level security;
revoke all on public.partidas, public.participantes, public.partilhas, public.jogos_compartilhados
from public, anon, authenticated;

create function public.pode_ver_partida(p_eu uuid, p public.partidas)
returns boolean language sql stable set search_path = '' as $$
  select exists (select from public.participantes where partida = p.codigo and pessoa = p_eu)
    or coalesce(public.papel_no_servidor(p_eu, p.servidor) is not null, false);
$$;

-- A partida como esta pessoa a vê. A sala de voz só aparece para quem pode entrar nela.
create function public.descrever_partida(p_eu uuid, p public.partidas)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'codigo', p.codigo, 'nome', p.nome, 'jogo', jsonb_build_object('nome', p.jogo, 'appId', p.jogo_steam),
    'quando', p.quando, 'vagas', p.vagas, 'lembrar', p.lembrar, 'servidor', p.servidor, 'minha', p.dono = p_eu,
    'dono', (select nome from public.pessoas where id = p.dono),
    'vai', exists (select from public.participantes where partida = p.codigo and pessoa = p_eu and entrou_em is not null),
    'voz', (select jsonb_build_object('canal', c.id, 'nome', c.nome) from public.canais c
      where c.id = p.voz and public.papel_no_servidor(p_eu, c.servidor) is not null),
    'pessoas', (
      select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'nome', q.nome, 'avatar', q.avatar)
        order by t.entrou_em, q.id), '[]')
      from public.participantes t join public.pessoas q on q.id = t.pessoa
      where t.partida = p.codigo and t.entrou_em is not null));
$$;

-- Nulo se a partida não existir ou não for para esta pessoa.
create function public.ver_partida(p_eu uuid, p_codigo text)
returns jsonb language sql stable set search_path = '' as $$
  select public.descrever_partida(p_eu, p) from public.partidas p
  where p.codigo = p_codigo and public.pode_ver_partida(p_eu, p);
$$;

-- As que ainda vão acontecer ou começaram há pouco. As antigas são apagadas aqui, sete dias depois da hora.
create function public.listar_partidas(p_eu uuid)
returns jsonb language plpgsql set search_path = '' as $$
begin
  delete from public.partidas where quando < now() - interval '7 days';
  return (
    select coalesce(jsonb_agg(public.descrever_partida(p_eu, p) order by p.quando, p.codigo), '[]')
    from public.partidas p
    where p.quando > now() - interval '6 hours' and p.codigo in (
      select partida from public.participantes where pessoa = p_eu
      union
      select q.codigo from public.partidas q join public.membros m on m.servidor = q.servidor where m.pessoa = p_eu));
end $$;

-- Quem precisa saber que a partida mudou.
create function public.ouvintes_da_partida(p_codigo text)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('servidor', s.id, 'giro', s.giro, 'pessoas', (
    select coalesce(jsonb_agg(pessoa), '[]') from public.participantes where partida = p.codigo))
  from public.partidas p left join public.servidores s on s.id = p.servidor where p.codigo = p_codigo;
$$;

-- Cria a partida e manda o convite: no canal, se houver um, e na conversa com cada amigo convidado.
-- Se algum envio for recusado, nada fica pela metade.
create function public.criar_partida(p_eu uuid, p_codigo text, p_nome text, p_jogo text, p_jogo_steam text,
  p_quando timestamptz, p_vagas int, p_canal bigint, p_voz bigint, p_lembrar boolean, p_convidados uuid[], p_texto text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_servidor uuid;
  v_envio jsonb;
  v_no_canal jsonb;
  v_amigo uuid;
  v_recusa text;
begin
  -- Dois pedidos ao mesmo tempo não passam do limite.
  perform from public.pessoas where id = p_eu for update;
  if p_quando < now() - interval '1 hour' or p_quando > now() + interval '90 days' then
    return jsonb_build_object('recusa', 'quando');
  end if;
  if (select count(*) from public.partidas where dono = p_eu and quando > now()) >= 20 then
    return jsonb_build_object('recusa', 'muitas_partidas');
  end if;
  if p_canal is not null then
    select servidor into v_servidor from public.canais
    where id = p_canal and tipo = 'texto' and public.papel_no_servidor(p_eu, servidor) is not null;
    if v_servidor is null then return jsonb_build_object('recusa', 'canal'); end if;
  end if;
  if p_voz is not null and not exists (
    select from public.canais where id = p_voz and tipo = 'voz' and servidor = v_servidor
  ) then return jsonb_build_object('recusa', 'voz'); end if;

  begin
    insert into public.partidas (codigo, dono, nome, jogo, jogo_steam, quando, vagas, servidor, voz, lembrar)
    values (p_codigo, p_eu, p_nome, p_jogo, p_jogo_steam, p_quando, p_vagas, v_servidor, p_voz, p_lembrar);
    insert into public.participantes (partida, pessoa, entrou_em) values (p_codigo, p_eu, now());
    if p_canal is not null then
      v_no_canal := public.enviar_no_canal(p_eu, p_canal, p_texto, gen_random_uuid());
      v_recusa := v_no_canal ->> 'recusa';
      if v_recusa is not null then raise exception using errcode = 'KY001'; end if;
    end if;
    -- Sempre na mesma ordem, para dois convites cruzados não travarem um ao outro.
    for v_amigo in select distinct id from unnest(p_convidados) id order by id loop
      v_envio := public.enviar_mensagem(p_eu, v_amigo, p_texto, gen_random_uuid());
      v_recusa := v_envio ->> 'recusa';
      if v_recusa is not null then raise exception using errcode = 'KY001'; end if;
      insert into public.participantes (partida, pessoa) values (p_codigo, v_amigo);
    end loop;
  exception when sqlstate 'KY001' then
    return jsonb_build_object('recusa', v_recusa);
  end;
  return jsonb_build_object('mensagem', v_no_canal -> 'id');
end $$;

-- Diz que vai, ou desiste. Quem desiste continua vendo a partida e pode mudar de ideia.
create function public.responder_partida(p_eu uuid, p_codigo text, p_vai boolean)
returns text language plpgsql set search_path = '' as $$
declare
  v_partida public.partidas;
begin
  -- A trava impede que duas pessoas ocupem a última vaga.
  select * into v_partida from public.partidas where codigo = p_codigo for update;
  if v_partida.codigo is null or not public.pode_ver_partida(p_eu, v_partida) then return 'sumiu'; end if;
  if not p_vai then
    if v_partida.dono = p_eu then return 'dono'; end if;
    update public.participantes set entrou_em = null where partida = p_codigo and pessoa = p_eu;
    return 'ok';
  end if;
  if exists (select from public.participantes where partida = p_codigo and pessoa = p_eu and entrou_em is not null) then
    return 'ok';
  end if;
  if (select count(*) from public.participantes where partida = p_codigo and entrou_em is not null) >= v_partida.vagas then
    return 'lotada';
  end if;
  insert into public.participantes (partida, pessoa, entrou_em) values (p_codigo, p_eu, now())
  on conflict (partida, pessoa) do update set entrou_em = excluded.entrou_em;
  return 'ok';
end $$;

create function public.cancelar_partida(p_eu uuid, p_codigo text)
returns boolean language sql set search_path = '' as $$
  delete from public.partidas where codigo = p_codigo and dono = p_eu returning true;
$$;

-- Quem sai de um servidor, ou é removido, sai das partidas dele. As que a pessoa criou nele acabam.
create function public.sair_das_partidas() returns trigger language plpgsql set search_path = '' as $$
begin
  delete from public.partidas where servidor = old.servidor and dono = old.pessoa;
  delete from public.participantes t using public.partidas p
  where p.codigo = t.partida and p.servidor = old.servidor and t.pessoa = old.pessoa;
  return null;
end $$;
create trigger sair_das_partidas after delete on public.membros
for each row execute function public.sair_das_partidas();

-- Nulo em `com` para quem não compartilha. `ocultos` são os jogos que a pessoa tirou da lista.
create function public.ver_partilha(p_eu uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'com', (select com from public.partilhas where pessoa = p_eu),
    'ocultos', (select coalesce(jsonb_agg(distinct nome), '[]') from public.jogos_compartilhados
      where pessoa = p_eu and oculto));
$$;

-- Troca a lista pela de agora. O celular só conhece os jogos da Steam, e com `p_so_steam` não mexe nos outros.
-- Sem `oculto`, um jogo continua como a pessoa o deixou. O servidor já manda cada jogo uma vez só.
create function public.guardar_jogos(p_eu uuid, p_jogos jsonb, p_so_steam boolean)
returns boolean language plpgsql set search_path = '' as $$
begin
  -- Quem parou de compartilhar em outro aparelho não volta a mandar a lista.
  perform from public.partilhas where pessoa = p_eu for update;
  if not found then return false; end if;
  update public.jogos_compartilhados j set oculto = n.oculto
  from jsonb_to_recordset(p_jogos) as n (chave text, oculto boolean)
  where j.pessoa = p_eu and j.chave = n.chave and n.oculto is not null;
  delete from public.jogos_compartilhados j
  where j.pessoa = p_eu and not j.oculto and (j.loja = 'steam' or not p_so_steam) and (j.chave, j.loja) not in (
    select n.chave, n.loja from jsonb_to_recordset(p_jogos) as n (chave text, loja text));
  insert into public.jogos_compartilhados (pessoa, chave, loja, nome, jogo_steam, oculto)
  select p_eu, n.chave, n.loja, n.nome, n.steam, coalesce(n.oculto, exists (
    select from public.jogos_compartilhados o where o.pessoa = p_eu and o.chave = n.chave and o.oculto))
  from jsonb_to_recordset(p_jogos) as n (chave text, loja text, nome text, steam text, oculto boolean)
  on conflict (pessoa, chave, loja) do update set nome = excluded.nome, jogo_steam = excluded.jogo_steam;
  return true;
end $$;

-- Sem `p_com`, para de compartilhar e apaga a lista do servidor. A lista chega junto com a escolha, para nenhum
-- jogo oculto aparecer entre uma coisa e outra.
create function public.mudar_partilha(p_eu uuid, p_com text, p_jogos jsonb, p_so_steam boolean)
returns void language plpgsql set search_path = '' as $$
begin
  if p_com is null then
    delete from public.partilhas where pessoa = p_eu;
    return;
  end if;
  insert into public.partilhas (pessoa, com) values (p_eu, p_com) on conflict (pessoa) do update set com = excluded.com;
  perform public.guardar_jogos(p_eu, p_jogos, p_so_steam);
end $$;

-- Se `p_dela` escolheu mostrar os jogos em comum a esta pessoa.
create function public.compartilha_com(p_dela uuid, p_eu uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select from public.partilhas s where s.pessoa = p_dela and (
      public.sao_amigos(p_eu, p_dela)
      or (s.com = 'servidores' and exists (
        select from public.membros a join public.membros b on b.servidor = a.servidor
        where a.pessoa = p_eu and b.pessoa = p_dela))));
$$;

-- Os jogos que todos têm e escolheram compartilhar. Nunca diz o que alguém tem e os outros não. Quem não
-- compartilha com esta pessoa fica de fora da conta, e `faltam` diz quem é.
create function public.jogos_em_comum(p_eu uuid, p_pessoas uuid[])
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  v_quem uuid[];
begin
  if not exists (select from public.partilhas where pessoa = p_eu) then return null; end if;
  select coalesce(array_agg(distinct id), '{}') into v_quem from unnest(p_pessoas) id
  where id <> p_eu and public.compartilha_com(id, p_eu);
  return jsonb_build_object(
    'faltam', (select coalesce(jsonb_agg(distinct id), '[]') from unnest(p_pessoas) id where id <> p_eu and id <> all (v_quem)),
    'jogos', case when cardinality(v_quem) = 0 then '[]' else (
      select coalesce(jsonb_agg(jsonb_build_object('nome', m.nome, 'appId', m.jogo_steam) order by lower(m.nome)), '[]')
      from (
        select distinct on (chave) chave, nome, jogo_steam from public.jogos_compartilhados
        where pessoa = p_eu and not oculto order by chave, loja desc
      ) m
      where not exists (
        select from unnest(v_quem) q where not exists (
          select from public.jogos_compartilhados d where d.pessoa = q and not d.oculto and d.chave = m.chave)
        and not exists (
          select from public.jogos_compartilhados d where d.pessoa = q and not d.oculto and d.jogo_steam = m.jogo_steam))
    ) end);
end $$;

-- Juntar contas traz as partidas da outra. A lista de jogos fica a da conta que continua: o aplicativo manda a
-- lista nova sozinho, e a escolha da conta apagada não vale por esta. Roda antes de `juntar_servidores`,
-- que tira a conta antiga dos servidores.
create function public.juntar_partidas() returns trigger language plpgsql set search_path = '' as $$
begin
  update public.partidas set dono = new.pessoa where dono = old.pessoa;
  insert into public.participantes (partida, pessoa, entrou_em)
  select partida, new.pessoa, entrou_em from public.participantes where pessoa = old.pessoa
  on conflict (partida, pessoa) do update set entrou_em = coalesce(participantes.entrou_em, excluded.entrou_em);
  delete from public.participantes where pessoa = old.pessoa;
  return null;
end $$;
create trigger juntar_partidas after update of pessoa on public.logins
for each row when (old.pessoa <> new.pessoa) execute function public.juntar_partidas();

revoke all on function
  public.pode_ver_partida(uuid, public.partidas),
  public.descrever_partida(uuid, public.partidas),
  public.ver_partida(uuid, text),
  public.listar_partidas(uuid),
  public.ouvintes_da_partida(text),
  public.criar_partida(uuid, text, text, text, text, timestamptz, int, bigint, bigint, boolean, uuid[], text),
  public.responder_partida(uuid, text, boolean),
  public.cancelar_partida(uuid, text),
  public.sair_das_partidas(),
  public.ver_partilha(uuid),
  public.mudar_partilha(uuid, text, jsonb, boolean),
  public.guardar_jogos(uuid, jsonb, boolean),
  public.compartilha_com(uuid, uuid),
  public.jogos_em_comum(uuid, uuid[]),
  public.juntar_partidas()
from public, anon, authenticated;
