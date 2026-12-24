-- Servidores privados, com canais de texto e de voz. Só entra quem tem o convite.
create table public.servidores (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(nome) between 1 and 40),
  simbolo text not null check (simbolo ~ '^[a-z]{1,20}$'),
  cor text not null check (cor ~ '^[a-z]{1,20}$'),
  -- Nulo quando ninguém pode entrar.
  convite text unique,
  -- Faz parte do nome do canal de avisos. Muda quando alguém é removido, para essa pessoa parar de ouvir.
  giro int not null default 0,
  criado_em timestamptz not null default now()
);

create table public.membros (
  servidor uuid not null references public.servidores on delete cascade,
  pessoa uuid not null references public.pessoas on delete cascade,
  papel text not null default 'membro' check (papel in ('dono', 'moderador', 'membro')),
  -- Última mensagem que já existia quando a pessoa entrou, para o passado não contar como novo.
  desde bigint not null default 0,
  entrou_em timestamptz not null default now(),
  primary key (servidor, pessoa)
);
create index membros_pessoa on public.membros (pessoa);
create unique index membros_dono on public.membros (servidor) where papel = 'dono';

create table public.canais (
  id bigint generated always as identity primary key,
  servidor uuid not null references public.servidores on delete cascade,
  tipo text not null check (tipo in ('texto', 'voz')),
  nome text not null check (length(nome) between 1 and 40)
);
create index canais_servidor on public.canais (servidor, id);

create table public.mensagens_de_canal (
  id bigint generated always as identity primary key,
  canal bigint not null references public.canais on delete cascade,
  de uuid not null references public.pessoas on delete cascade,
  texto text not null check (length(texto) between 1 and 2000),
  -- Sorteada pelo aplicativo, como nas conversas.
  chave uuid not null,
  enviada_em timestamptz not null default now(),
  unique (de, chave)
);
create index mensagens_de_canal_canal on public.mensagens_de_canal (canal, id);
create index mensagens_de_canal_de on public.mensagens_de_canal (de, enviada_em);

create table public.leituras (
  canal bigint not null references public.canais on delete cascade,
  pessoa uuid not null references public.pessoas on delete cascade,
  lida bigint not null,
  primary key (canal, pessoa)
);
create index leituras_pessoa on public.leituras (pessoa);

alter table public.servidores enable row level security;
alter table public.membros enable row level security;
alter table public.canais enable row level security;
alter table public.mensagens_de_canal enable row level security;
alter table public.leituras enable row level security;
revoke all on public.servidores, public.membros, public.canais, public.mensagens_de_canal, public.leituras
from public, anon, authenticated;

-- Nulo para quem não é do servidor.
create function public.papel_no_servidor(p_eu uuid, p_servidor uuid)
returns text language sql stable set search_path = '' as $$
  select papel from public.membros where servidor = p_servidor and pessoa = p_eu;
$$;

create function public.criar_servidor(p_eu uuid, p_nome text, p_simbolo text, p_cor text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_id uuid;
begin
  -- Dois pedidos ao mesmo tempo não passam do limite.
  perform from public.pessoas where id = p_eu for update;
  if (select count(*) from public.membros where pessoa = p_eu) >= 50 then
    return jsonb_build_object('recusa', 'muitos_servidores');
  end if;
  insert into public.servidores (nome, simbolo, cor) values (p_nome, p_simbolo, p_cor) returning id into v_id;
  insert into public.membros (servidor, pessoa, papel) values (v_id, p_eu, 'dono');
  insert into public.canais (servidor, tipo, nome) values (v_id, 'texto', 'geral'), (v_id, 'voz', 'Sala da galera');
  return jsonb_build_object('id', v_id);
end $$;

-- Os servidores da pessoa, na ordem em que ela entrou, com os canais e quantas mensagens faltam ler.
create function public.listar_servidores(p_eu uuid)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', s.id, 'nome', s.nome, 'simbolo', s.simbolo, 'cor', s.cor, 'papel', m.papel, 'giro', s.giro,
    'canais', (
      select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'tipo', c.tipo, 'nome', c.nome, 'novas', n.novas,
        'ultima', coalesce((select max(id) from public.mensagens_de_canal where canal = c.id), 0)) order by c.id), '[]')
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

create function public.mudar_servidor(p_eu uuid, p_servidor uuid, p_nome text, p_simbolo text, p_cor text)
returns boolean language sql set search_path = '' as $$
  update public.servidores set nome = p_nome, simbolo = p_simbolo, cor = p_cor
  where id = p_servidor and public.papel_no_servidor(p_eu, p_servidor) = 'dono'
  returning true;
$$;

create function public.apagar_servidor(p_eu uuid, p_servidor uuid)
returns boolean language sql set search_path = '' as $$
  delete from public.servidores
  where id = p_servidor and public.papel_no_servidor(p_eu, p_servidor) = 'dono'
  returning true;
$$;

-- Nulo se a pessoa não puder convidar. Com `p_novo`, o convite antigo deixa de valer.
create function public.ver_convite(p_eu uuid, p_servidor uuid, p_novo text)
returns jsonb language plpgsql set search_path = '' as $$
begin
  if coalesce(public.papel_no_servidor(p_eu, p_servidor), 'membro') = 'membro' then return null; end if;
  if p_novo is not null then update public.servidores set convite = p_novo where id = p_servidor; end if;
  return (select jsonb_build_object('convite', convite) from public.servidores where id = p_servidor);
end $$;

create function public.cancelar_convite(p_eu uuid, p_servidor uuid)
returns boolean language sql set search_path = '' as $$
  update public.servidores set convite = null
  where id = p_servidor and public.papel_no_servidor(p_eu, p_servidor) in ('dono', 'moderador')
  returning true;
$$;

create function public.aceitar_convite(p_eu uuid, p_convite text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_servidor public.servidores;
begin
  perform from public.pessoas where id = p_eu for update;
  -- A trava também impede que duas pessoas ocupem a última vaga.
  select * into v_servidor from public.servidores where convite = p_convite for update;
  if v_servidor.id is null then return jsonb_build_object('recusa', 'convite'); end if;
  if public.papel_no_servidor(p_eu, v_servidor.id) is not null then
    return jsonb_build_object('id', v_servidor.id, 'giro', v_servidor.giro);
  end if;
  if (select count(*) from public.membros where pessoa = p_eu) >= 50 then
    return jsonb_build_object('recusa', 'muitos_servidores');
  end if;
  if (select count(*) from public.membros where servidor = v_servidor.id) >= 100 then
    return jsonb_build_object('recusa', 'lotado');
  end if;
  insert into public.membros (servidor, pessoa, desde) values (v_servidor.id, p_eu, coalesce((
    select max(m.id) from public.mensagens_de_canal m join public.canais c on c.id = m.canal
    where c.servidor = v_servidor.id), 0));
  return jsonb_build_object('id', v_servidor.id, 'giro', v_servidor.giro);
end $$;

-- Nulo para quem não é do servidor.
create function public.listar_membros(p_eu uuid, p_servidor uuid)
returns jsonb language sql stable set search_path = '' as $$
  select case when public.papel_no_servidor(p_eu, p_servidor) is not null then (
    select jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome, 'avatar', p.avatar, 'papel', m.papel)
      order by array_position(array['dono', 'moderador', 'membro'], m.papel), lower(p.nome), p.id)
    from public.membros m join public.pessoas p on p.id = m.pessoa where m.servidor = p_servidor) end;
$$;

-- Só o dono muda papéis. Passar o servidor adiante deixa o dono antigo como moderador.
create function public.mudar_papel(p_eu uuid, p_servidor uuid, p_pessoa uuid, p_papel text)
returns boolean language plpgsql set search_path = '' as $$
begin
  perform from public.servidores where id = p_servidor for update;
  if p_eu = p_pessoa or public.papel_no_servidor(p_eu, p_servidor) is distinct from 'dono'
    or public.papel_no_servidor(p_pessoa, p_servidor) is null then return false; end if;
  if p_papel = 'dono' then
    update public.membros set papel = 'moderador' where servidor = p_servidor and pessoa = p_eu;
  end if;
  update public.membros set papel = p_papel where servidor = p_servidor and pessoa = p_pessoa;
  return true;
end $$;

-- A própria pessoa sai, o dono remove qualquer um e o moderador remove membros. O dono não sai sem
-- passar o servidor adiante. Quem é removido não volta com o convite antigo.
create function public.remover_membro(p_eu uuid, p_servidor uuid, p_pessoa uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_meu text;
  v_dele text;
  v_giro int;
begin
  select giro into v_giro from public.servidores where id = p_servidor for update;
  v_meu := public.papel_no_servidor(p_eu, p_servidor);
  v_dele := public.papel_no_servidor(p_pessoa, p_servidor);
  if v_meu is null or v_dele is null then return jsonb_build_object('recusa', 'sumiu'); end if;
  if v_dele = 'dono' then return jsonb_build_object('recusa', 'dono'); end if;
  if p_eu <> p_pessoa then
    if v_meu = 'membro' or (v_meu = 'moderador' and v_dele <> 'membro') then
      return jsonb_build_object('recusa', 'permissao');
    end if;
    update public.servidores set convite = null where id = p_servidor;
  end if;
  update public.servidores set giro = giro + 1 where id = p_servidor;
  delete from public.membros where servidor = p_servidor and pessoa = p_pessoa;
  delete from public.leituras l using public.canais c
  where c.id = l.canal and c.servidor = p_servidor and l.pessoa = p_pessoa;
  -- O giro de antes, que é onde todos ainda estão ouvindo.
  return jsonb_build_object('giro', v_giro);
end $$;

create function public.criar_canal(p_eu uuid, p_servidor uuid, p_tipo text, p_nome text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_id bigint;
begin
  perform from public.servidores where id = p_servidor for update;
  if public.papel_no_servidor(p_eu, p_servidor) is distinct from 'dono' then
    return jsonb_build_object('recusa', 'permissao');
  end if;
  if (select count(*) from public.canais where servidor = p_servidor) >= 30 then
    return jsonb_build_object('recusa', 'muitos_canais');
  end if;
  insert into public.canais (servidor, tipo, nome) values (p_servidor, p_tipo, p_nome) returning id into v_id;
  return jsonb_build_object('id', v_id, 'servidor', p_servidor);
end $$;

-- Devolve o servidor do canal, para avisar quem está nele.
create function public.renomear_canal(p_eu uuid, p_canal bigint, p_nome text)
returns uuid language sql set search_path = '' as $$
  update public.canais set nome = p_nome
  where id = p_canal and public.papel_no_servidor(p_eu, servidor) = 'dono'
  returning servidor;
$$;

create function public.apagar_canal(p_eu uuid, p_canal bigint)
returns uuid language sql set search_path = '' as $$
  delete from public.canais where id = p_canal and public.papel_no_servidor(p_eu, servidor) = 'dono'
  returning servidor;
$$;

create function public.enviar_no_canal(p_eu uuid, p_canal bigint, p_texto text, p_chave uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_servidor uuid;
  v_id bigint;
begin
  -- A trava faz os números das mensagens do canal aparecerem em ordem para quem lê.
  select servidor into v_servidor from public.canais
  where id = p_canal and tipo = 'texto' and public.papel_no_servidor(p_eu, servidor) is not null for update;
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

-- As últimas 50 mensagens, ou as 50 anteriores a `p_antes`. Nulo se a pessoa não puder ler.
create function public.ler_canal(p_eu uuid, p_canal bigint, p_antes bigint)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('mensagens', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', m.id, 'minha', m.de = p_eu, 'texto', m.texto, 'em', m.enviada_em,
      'autor', jsonb_build_object('id', p.id, 'nome', p.nome, 'avatar', p.avatar)) order by m.id)
    from (
      select * from public.mensagens_de_canal
      where canal = p_canal and (p_antes is null or id < p_antes) order by id desc limit 50
    ) m join public.pessoas p on p.id = m.de), '[]'))
  from public.canais c
  where c.id = p_canal and c.tipo = 'texto' and public.papel_no_servidor(p_eu, c.servidor) is not null;
$$;

create function public.marcar_canal_lido(p_eu uuid, p_canal bigint, p_ate bigint)
returns void language sql set search_path = '' as $$
  insert into public.leituras (canal, pessoa, lida)
  select c.id, p_eu, m.ate from public.canais c
  cross join lateral (select max(id) as ate from public.mensagens_de_canal where canal = c.id and id <= p_ate) m
  where c.id = p_canal and m.ate is not null and public.papel_no_servidor(p_eu, c.servidor) is not null
  on conflict (canal, pessoa) do update set lida = greatest(leituras.lida, excluded.lida);
$$;

-- Quem escreveu apaga, e o dono e os moderadores apagam qualquer uma. Devolve onde ela estava.
create function public.apagar_do_canal(p_eu uuid, p_id bigint)
returns jsonb language sql set search_path = '' as $$
  with apagada as (
    delete from public.mensagens_de_canal m using public.canais c
    where m.id = p_id and c.id = m.canal and (
      (m.de = p_eu and public.papel_no_servidor(p_eu, c.servidor) is not null)
      or public.papel_no_servidor(p_eu, c.servidor) in ('dono', 'moderador'))
    returning m.canal, c.servidor)
  select jsonb_build_object('canal', a.canal, 'servidor', s.id, 'giro', s.giro)
  from apagada a join public.servidores s on s.id = a.servidor;
$$;

-- O servidor continua quando o dono apaga a conta: passa para o moderador mais antigo ou, sem um,
-- para o membro mais antigo. Vazio, ele some.
create function public.suceder_dono() returns trigger language plpgsql set search_path = '' as $$
declare
  v_servidor uuid;
  v_novo uuid;
begin
  for v_servidor in select servidor from public.membros where pessoa = old.id and papel = 'dono' loop
    select pessoa into v_novo from public.membros where servidor = v_servidor and pessoa <> old.id
    order by papel = 'moderador' desc, entrou_em, pessoa limit 1;
    if v_novo is null then
      delete from public.servidores where id = v_servidor;
    else
      delete from public.membros where servidor = v_servidor and pessoa = old.id;
      update public.membros set papel = 'dono' where servidor = v_servidor and pessoa = v_novo;
    end if;
  end loop;
  return old;
end $$;
create trigger suceder_dono before delete on public.pessoas
for each row execute function public.suceder_dono();

-- Juntar contas traz os servidores e as mensagens da outra, como já fazia com os amigos e as conversas.
create function public.juntar_servidores() returns trigger language plpgsql set search_path = '' as $$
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
  insert into public.leituras (canal, pessoa, lida)
  select canal, new.pessoa, lida from public.leituras where pessoa = old.pessoa
  on conflict (canal, pessoa) do update set lida = greatest(leituras.lida, excluded.lida);
  delete from public.leituras where pessoa = old.pessoa;
  return null;
end $$;
create trigger juntar_servidores after update of pessoa on public.logins
for each row when (old.pessoa <> new.pessoa) execute function public.juntar_servidores();

revoke all on function
  public.papel_no_servidor(uuid, uuid),
  public.criar_servidor(uuid, text, text, text),
  public.listar_servidores(uuid),
  public.mudar_servidor(uuid, uuid, text, text, text),
  public.apagar_servidor(uuid, uuid),
  public.ver_convite(uuid, uuid, text),
  public.cancelar_convite(uuid, uuid),
  public.aceitar_convite(uuid, text),
  public.listar_membros(uuid, uuid),
  public.mudar_papel(uuid, uuid, uuid, text),
  public.remover_membro(uuid, uuid, uuid),
  public.criar_canal(uuid, uuid, text, text),
  public.renomear_canal(uuid, bigint, text),
  public.apagar_canal(uuid, bigint),
  public.enviar_no_canal(uuid, bigint, text, uuid),
  public.ler_canal(uuid, bigint, bigint),
  public.marcar_canal_lido(uuid, bigint, bigint),
  public.apagar_do_canal(uuid, bigint),
  public.suceder_dono(),
  public.juntar_servidores()
from public, anon, authenticated;
