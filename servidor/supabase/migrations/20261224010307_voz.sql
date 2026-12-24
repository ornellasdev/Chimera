-- Quem está em uma chamada, em um canal de voz ou com um amigo. O som e a imagem passam pela
-- Cloudflare, e aqui fica só quem pode ouvir quem.
create table public.na_voz (
  -- Uma pessoa fica em uma chamada por vez, em um aparelho só.
  pessoa uuid primary key references public.pessoas on delete cascade,
  canal bigint references public.canais on delete cascade,
  amigo uuid references public.pessoas on delete cascade,
  -- Igual para todos que estão na mesma chamada.
  sala text not null,
  -- Sorteado a cada entrada. O aparelho antigo não mexe na chamada do novo.
  bilhete uuid not null,
  -- Conexão na Cloudflare, assim que ela existir.
  sessao text,
  mudo boolean not null default false,
  surdo boolean not null default false,
  tela boolean not null default false,
  entrou_em timestamptz not null default now(),
  visto_em timestamptz not null default now(),
  check (num_nonnulls(canal, amigo) = 1)
);
create index na_voz_sala on public.na_voz (sala);
create index na_voz_canal on public.na_voz (canal);
create index na_voz_amigo on public.na_voz (amigo);

-- Conexões de quem saiu, foi removido ou sumiu. O servidor as fecha na Cloudflare, para ninguém
-- continuar ouvindo nem gastando.
create table public.sessoes_a_fechar (sessao text primary key);

-- Quanto a conta usou na Cloudflare nos últimos 31 dias. Só existe uma linha.
create table public.uso_da_voz (
  unico boolean primary key default true check (unico),
  bytes bigint not null default 0,
  conferido_em timestamptz not null default '-infinity',
  tentado_em timestamptz not null default '-infinity'
);
insert into public.uso_da_voz default values;

alter table public.na_voz enable row level security;
alter table public.sessoes_a_fechar enable row level security;
alter table public.uso_da_voz enable row level security;
revoke all on public.na_voz, public.sessoes_a_fechar, public.uso_da_voz from public, anon, authenticated;

create function public.guardar_sessao_da_voz() returns trigger language plpgsql set search_path = '' as $$
begin
  if old.sessao is not null and (tg_op = 'DELETE' or new.sessao is distinct from old.sessao) then
    insert into public.sessoes_a_fechar values (old.sessao) on conflict do nothing;
  end if;
  return null;
end $$;
create trigger guardar_sessao_da_voz after delete or update of sessao on public.na_voz
for each row execute function public.guardar_sessao_da_voz();

-- Quem sai do servidor ou deixa de ser amigo sai também da chamada.
create function public.tirar_membro_da_voz() returns trigger language plpgsql set search_path = '' as $$
begin
  delete from public.na_voz v using public.canais c
  where v.pessoa = old.pessoa and c.id = v.canal and c.servidor = old.servidor;
  return null;
end $$;
create trigger tirar_membro_da_voz after delete on public.membros
for each row execute function public.tirar_membro_da_voz();

create function public.sala_de_amigos(p_a uuid, p_b uuid)
returns text language sql immutable set search_path = '' as $$
  select least(p_a, p_b)::text || ' ' || greatest(p_a, p_b)::text;
$$;

create function public.tirar_amigos_da_voz() returns trigger language plpgsql set search_path = '' as $$
begin
  delete from public.na_voz where sala = public.sala_de_amigos(old.de, old.para);
  return null;
end $$;
create trigger tirar_amigos_da_voz after delete on public.amizades
for each row execute function public.tirar_amigos_da_voz();

-- Quem está na sala, com a hora da leitura para o aplicativo ignorar avisos que chegam fora de ordem.
create function public.ver_sala(p_sala text)
returns jsonb language sql volatile set search_path = '' as $$
  select jsonb_build_object(
    'quando', floor(extract(epoch from clock_timestamp()) * 1000),
    'pessoas', coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome, 'avatar', p.avatar,
      -- Muda a cada entrada, para os outros saberem que a conexão é nova.
      'entrou', floor(extract(epoch from v.entrou_em) * 1000), 'mudo', v.mudo, 'surdo', v.surdo, 'tela', v.tela) order by v.entrou_em, p.id), '[]'))
  from public.na_voz v join public.pessoas p on p.id = v.pessoa
  where v.sala = p_sala and v.sessao is not null;
$$;

-- Entra ou recusa. A pessoa só aparece para os outros depois de `confirmar_voz`.
create function public.entrar_na_voz(p_eu uuid, p_canal bigint, p_amigo uuid, p_bilhete uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_sala text;
  v_antes public.na_voz;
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
  delete from public.na_voz where pessoa = p_eu returning * into v_antes;
  insert into public.na_voz (pessoa, canal, amigo, sala, bilhete) values (p_eu, p_canal, p_amigo, v_sala, p_bilhete);
  return jsonb_build_object('sala', v_sala,
    'antes', case when v_antes.sala is not null and v_antes.sala <> v_sala then v_antes.sala end);
end $$;

create function public.confirmar_voz(p_eu uuid, p_bilhete uuid, p_sessao text, p_mudo boolean, p_surdo boolean)
returns boolean language sql set search_path = '' as $$
  update public.na_voz set sessao = p_sessao, mudo = p_mudo, surdo = p_surdo
  where pessoa = p_eu and bilhete = p_bilhete returning true;
$$;

-- Sinal de vida, com o que mudou. Nulo para quem não está mais na chamada.
create function public.manter_voz(p_eu uuid, p_bilhete uuid, p_mudo boolean, p_surdo boolean, p_tela boolean)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_antes public.na_voz;
begin
  select * into v_antes from public.na_voz
  where pessoa = p_eu and bilhete = p_bilhete and sessao is not null for update;
  if v_antes.pessoa is null then return null; end if;
  update public.na_voz set visto_em = now(), mudo = coalesce(p_mudo, mudo), surdo = coalesce(p_surdo, surdo),
    tela = coalesce(p_tela, tela)
  where pessoa = p_eu;
  return jsonb_build_object('sala', v_antes.sala, 'sessao', v_antes.sessao, 'mudou',
    (v_antes.mudo, v_antes.surdo, v_antes.tela) is distinct from
    (coalesce(p_mudo, v_antes.mudo), coalesce(p_surdo, v_antes.surdo), coalesce(p_tela, v_antes.tela)));
end $$;

create function public.sair_da_voz(p_eu uuid, p_bilhete uuid)
returns text language sql set search_path = '' as $$
  delete from public.na_voz where pessoa = p_eu and bilhete = p_bilhete returning sala;
$$;

-- As conexões das pessoas na mesma chamada.
create function public.sessoes_da_sala(p_sala text)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_object_agg(pessoa, sessao), '{}') from public.na_voz where sala = p_sala and sessao is not null;
$$;

-- Quem precisa saber do que mudou na sala: o servidor do canal ou os dois amigos.
create function public.ouvintes_da_sala(p_sala text)
returns jsonb language sql stable set search_path = '' as $$
  select case when p_sala like 'canal %' then (
    select jsonb_build_object('canal', c.id, 'servidor', s.id, 'giro', s.giro)
    from public.canais c join public.servidores s on s.id = c.servidor
    where c.id = split_part(p_sala, ' ', 2)::bigint)
  else jsonb_build_object('amigos', to_jsonb(string_to_array(p_sala, ' '))) end;
$$;

-- Tira quem parou de dar sinal. Devolve as salas que mudaram e as conexões que faltam fechar.
create function public.limpar_voz(p_todos boolean)
returns jsonb language sql volatile set search_path = '' as $$
  with sumidos as (
    delete from public.na_voz where p_todos or visto_em < now() - interval '150 seconds' returning sala, sessao
  ), fechar as (
    delete from public.sessoes_a_fechar returning sessao
  )
  select jsonb_build_object(
    'salas', (select coalesce(jsonb_agg(distinct sala), '[]') from sumidos),
    'sessoes', (select coalesce(jsonb_agg(sessao), '[]') from (
      select sessao from fechar union select sessao from sumidos where sessao is not null) s));
$$;

-- Chamadas de amigos que esperam a pessoa atender.
create function public.chamadas_de_amigos(p_eu uuid)
returns jsonb language sql volatile set search_path = '' as $$
  select coalesce(jsonb_agg(public.ver_sala(v.sala) || jsonb_build_object('amigo', v.pessoa)), '[]')
  from public.na_voz v where v.amigo = p_eu and v.sessao is not null and v.visto_em > now() - interval '150 seconds';
$$;

-- Como antes, e agora com quem está em cada canal de voz.
create or replace function public.listar_servidores(p_eu uuid)
returns jsonb language sql volatile set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', s.id, 'nome', s.nome, 'simbolo', s.simbolo, 'cor', s.cor, 'papel', m.papel, 'giro', s.giro,
    'canais', (
      select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'tipo', c.tipo, 'nome', c.nome, 'novas', n.novas,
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

-- Verdadeiro em `conferir` para um só pedido a cada 10 minutos, que é quem pergunta à Cloudflare.
create function public.ver_uso_da_voz()
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_conferir boolean;
begin
  update public.uso_da_voz set tentado_em = now() where tentado_em < now() - interval '10 minutes';
  v_conferir := found;
  return (select jsonb_build_object('conferir', v_conferir, 'bytes', bytes,
    'recente', conferido_em > now() - interval '1 hour') from public.uso_da_voz);
end $$;

create function public.guardar_uso_da_voz(p_bytes bigint)
returns void language sql set search_path = '' as $$
  update public.uso_da_voz set bytes = p_bytes, conferido_em = now();
$$;

revoke all on function
  public.guardar_sessao_da_voz(),
  public.tirar_membro_da_voz(),
  public.sala_de_amigos(uuid, uuid),
  public.tirar_amigos_da_voz(),
  public.ver_sala(text),
  public.entrar_na_voz(uuid, bigint, uuid, uuid),
  public.confirmar_voz(uuid, uuid, text, boolean, boolean),
  public.manter_voz(uuid, uuid, boolean, boolean, boolean),
  public.sair_da_voz(uuid, uuid),
  public.sessoes_da_sala(text),
  public.ouvintes_da_sala(text),
  public.limpar_voz(boolean),
  public.chamadas_de_amigos(uuid),
  public.ver_uso_da_voz(),
  public.guardar_uso_da_voz(bigint)
from public, anon, authenticated;
