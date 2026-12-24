-- Várias formas de entrar em uma conta só.
--
-- A conta passa a ser `pessoas.id`. Cada forma de entrar é uma linha em `logins`, inclusive a Steam.
-- Quem já estava no banco continua com o mesmo id, o mesmo código e as mesmas amizades.

create table public.logins (
  provedor text not null check (provedor in ('steam', 'google', 'epic', 'email')),
  -- Quem a pessoa é nesse provedor: o SteamID, o número da conta ou o e-mail.
  sujeito text not null,
  pessoa uuid not null,
  -- O que a própria pessoa vê para reconhecer o login. Os amigos não veem.
  rotulo text,
  criado_em timestamptz not null default now(),
  primary key (provedor, sujeito),
  unique (pessoa, provedor)
);
insert into public.logins (provedor, sujeito, pessoa) select 'steam', steam_id, id from public.pessoas;

alter table public.amizades add de_id uuid, add para_id uuid;
update public.amizades a set de_id = d.id, para_id = p.id
from public.pessoas d, public.pessoas p where d.steam_id = a.de and p.steam_id = a.para;
-- As chaves e os índices das colunas antigas saem junto com elas.
alter table public.amizades drop column de, drop column para;
alter table public.amizades rename column de_id to de;
alter table public.amizades rename column para_id to para;

alter table public.pessoas drop column steam_id;
alter table public.pessoas drop constraint pessoas_id_key;
alter table public.pessoas add primary key (id);
-- Falso enquanto o nome é só o que o provedor informou.
alter table public.pessoas add nome_escolhido boolean not null default false;

alter table public.logins add foreign key (pessoa) references public.pessoas on delete cascade;
alter table public.amizades
  add primary key (de, para),
  add foreign key (de) references public.pessoas on delete cascade,
  add foreign key (para) references public.pessoas on delete cascade,
  add check (de <> para);
create unique index amizades_par on public.amizades (least(de, para), greatest(de, para));
create index amizades_para on public.amizades (para);

-- Códigos enviados por e-mail. O banco só guarda o resumo assinado de cada um.
create table public.codigos_email (
  id bigint generated always as identity primary key,
  email text not null,
  resumo text not null,
  tentativas int not null default 0,
  usado boolean not null default false,
  enviado_em timestamptz not null default now()
);
create index codigos_email_email on public.codigos_email (email, enviado_em);

alter table public.logins enable row level security;
alter table public.codigos_email enable row level security;
revoke all on public.logins, public.codigos_email from public, anon, authenticated;

drop function
  public.salvar_pessoa(text, text, text, text),
  public.listar_amigos(text),
  public.marcar_presenca(text, text, text, text),
  public.pedir_amizade(text, text),
  public.aceitar_amizade(text, uuid),
  public.desfazer_amizade(text, uuid),
  public.trocar_codigo(text, text),
  public.apagar_pessoa(text);

-- Conta de um login, criada na primeira vez.
create function public.entrar(
  p_provedor text, p_sujeito text, p_rotulo text, p_nome text, p_avatar text, p_codigo text
) returns uuid language plpgsql set search_path = '' as $$
declare
  v_pessoa uuid;
begin
  -- Dois pedidos ao mesmo tempo não criam duas contas.
  perform pg_advisory_xact_lock(hashtextextended(p_provedor || ':' || p_sujeito, 0));
  update public.logins set rotulo = coalesce(p_rotulo, rotulo)
  where provedor = p_provedor and sujeito = p_sujeito returning pessoa into v_pessoa;
  if v_pessoa is not null then return v_pessoa; end if;

  insert into public.pessoas (nome, avatar, codigo) values (p_nome, p_avatar, p_codigo) returning id into v_pessoa;
  insert into public.logins (provedor, sujeito, pessoa, rotulo) values (p_provedor, p_sujeito, v_pessoa, p_rotulo);
  return v_pessoa;
end $$;

-- Procura pelo id ou, nas sessões antigas, pelo SteamID. Nulo se a conta não existir.
create function public.ver_conta(p_id uuid, p_steam text)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id, 'nome', p.nome, 'avatar', p.avatar, 'nomeEscolhido', p.nome_escolhido,
    'steamId', (select sujeito from public.logins where pessoa = p.id and provedor = 'steam'),
    'logins', (
      select coalesce(jsonb_agg(jsonb_build_object('provedor', provedor, 'rotulo', rotulo) order by criado_em, provedor), '[]')
      from public.logins where pessoa = p.id)
  )
  from public.pessoas p
  where p.id = coalesce(p_id, (select pessoa from public.logins where provedor = 'steam' and sujeito = p_steam));
$$;

-- Liga mais um login à conta. Se ele já for de outra conta, `p_juntar` traz os logins e os amigos de lá.
create function public.ligar_login(p_eu uuid, p_provedor text, p_sujeito text, p_rotulo text, p_juntar boolean)
returns text language plpgsql set search_path = '' as $$
declare
  v_outra uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('ligar', 0));
  perform pg_advisory_xact_lock(hashtextextended(p_provedor || ':' || p_sujeito, 0));
  if not exists (select from public.pessoas where id = p_eu) then return 'sem_conta'; end if;
  select pessoa into v_outra from public.logins where provedor = p_provedor and sujeito = p_sujeito;
  if v_outra = p_eu then return 'ligado'; end if;
  if exists (select from public.logins where pessoa = p_eu and provedor = p_provedor) then return 'ja_tem'; end if;
  if v_outra is null then
    insert into public.logins (provedor, sujeito, pessoa, rotulo) values (p_provedor, p_sujeito, p_eu, p_rotulo);
    return 'ligado';
  end if;

  if exists (
    select from public.logins a join public.logins b using (provedor) where a.pessoa = p_eu and b.pessoa = v_outra
  ) then return 'conflito'; end if;
  if not p_juntar then return 'outra_conta'; end if;

  -- Quem já é amigo das duas contas fica com uma amizade só, aceita se alguma delas for.
  update public.amizades m set aceita_em = coalesce(m.aceita_em, o.aceita_em)
  from public.amizades o
  where p_eu in (m.de, m.para) and v_outra in (o.de, o.para)
    and case when m.de = p_eu then m.para else m.de end = case when o.de = v_outra then o.para else o.de end;
  delete from public.amizades o
  where v_outra in (o.de, o.para) and (p_eu in (o.de, o.para) or exists (
    select from public.amizades m where p_eu in (m.de, m.para)
      and case when m.de = p_eu then m.para else m.de end = case when o.de = v_outra then o.para else o.de end));
  update public.amizades set
    de = case when de = v_outra then p_eu else de end,
    para = case when para = v_outra then p_eu else para end
  where v_outra in (de, para);
  update public.logins set pessoa = p_eu where pessoa = v_outra;
  delete from public.pessoas where id = v_outra;
  return 'ligado';
end $$;

-- Falso se for o único login, porque a pessoa não conseguiria mais entrar.
create function public.desligar_login(p_eu uuid, p_provedor text)
returns boolean language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('ligar', 0));
  if not exists (select from public.logins where pessoa = p_eu and provedor <> p_provedor) then return false; end if;
  delete from public.logins where pessoa = p_eu and provedor = p_provedor;
  -- A foto só vem da Steam.
  if p_provedor = 'steam' then update public.pessoas set avatar = null where id = p_eu; end if;
  return true;
end $$;

create function public.escolher_nome(p_eu uuid, p_nome text)
returns void language sql set search_path = '' as $$
  update public.pessoas set nome = p_nome, nome_escolhido = true where id = p_eu;
$$;

-- Nome e foto da Steam. O nome que a pessoa escolheu fica.
create function public.atualizar_perfil(p_eu uuid, p_nome text, p_avatar text)
returns void language sql set search_path = '' as $$
  update public.pessoas set
    nome = case when nome_escolhido then nome else p_nome end, avatar = p_avatar, perfil_em = now()
  where id = p_eu;
$$;

-- Registra um código antes do envio. O plano grátis do Resend manda 100 e-mails por dia.
create function public.pedir_codigo_email(p_email text, p_resumo text)
returns text language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('email', 0));
  delete from public.codigos_email where enviado_em < now() - interval '1 day';
  if exists (select from public.codigos_email where email = p_email and enviado_em > now() - interval '1 minute') then
    return 'espera';
  end if;
  if (select count(*) from public.codigos_email where email = p_email and enviado_em > now() - interval '1 hour') >= 5
    or (select count(*) from public.codigos_email where email = p_email) >= 10 then
    return 'limite';
  end if;
  if (select count(*) from public.codigos_email) >= 95 then return 'lotado'; end if;
  insert into public.codigos_email (email, resumo) values (p_email, p_resumo);
  return 'enviar';
end $$;

-- Só vale o último código, por 10 minutos, uma vez e com até 5 tentativas.
create function public.conferir_codigo_email(p_email text, p_resumo text)
returns boolean language plpgsql set search_path = '' as $$
declare
  v_codigo public.codigos_email;
begin
  select * into v_codigo from public.codigos_email where email = p_email order by id desc limit 1 for update;
  if v_codigo.id is null or v_codigo.usado or v_codigo.tentativas >= 5
    or v_codigo.enviado_em < now() - interval '10 minutes' then return false; end if;
  update public.codigos_email set tentativas = tentativas + 1, usado = v_codigo.resumo = p_resumo
  where id = v_codigo.id;
  return v_codigo.resumo = p_resumo;
end $$;

-- Daqui para baixo, as funções dos amigos, que agora recebem a conta no lugar do SteamID.

create function public.listar_amigos(p_eu uuid)
returns jsonb language sql stable set search_path = '' as $$
  with relacoes as (
    select a.aceita_em is not null as aceita, a.para = p_eu as recebida, p.*,
      coalesce(p.visto_em > now() - interval '7 minutes', false) as presente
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
        'id', id, 'nome', nome, 'avatar', avatar,
        'estado', case when presente then estado else 'offline' end,
        'jogo', case when presente and jogo is not null
          then jsonb_build_object('nome', jogo, 'appId', jogo_steam) end
      ) order by lower(nome), id)
      from relacoes where aceita), '[]'),
    'recebidos', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'nome', nome, 'avatar', avatar) order by lower(nome), id)
      from relacoes where not aceita and recebida), '[]'),
    'enviados', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'nome', nome, 'avatar', avatar) order by lower(nome), id)
      from relacoes where not aceita and not recebida), '[]')
  )
  from public.pessoas eu where eu.id = p_eu;
$$;

create function public.marcar_presenca(p_eu uuid, p_estado text, p_jogo text, p_jogo_steam text)
returns jsonb language plpgsql set search_path = '' as $$
begin
  update public.pessoas set
    estado = case when p_estado = 'ausente' then 'ausente' else 'online' end,
    jogo = case when p_estado <> 'invisivel' then p_jogo end,
    jogo_steam = case when p_estado <> 'invisivel' then p_jogo_steam end,
    visto_em = case when p_estado <> 'invisivel' then now() end
  where id = p_eu;
  return public.listar_amigos(p_eu);
end $$;

create function public.pedir_amizade(p_eu uuid, p_codigo text)
returns text language plpgsql set search_path = '' as $$
declare
  v_para uuid;
  v_atual public.amizades;
begin
  select id into v_para from public.pessoas where codigo = p_codigo;
  if v_para is null then return 'desconhecido'; end if;
  if v_para = p_eu then return 'proprio'; end if;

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

-- Só quem recebeu o pedido aceita.
create function public.aceitar_amizade(p_eu uuid, p_id uuid)
returns boolean language plpgsql set search_path = '' as $$
begin
  update public.amizades set aceita_em = coalesce(aceita_em, now()) where para = p_eu and de = p_id;
  return found;
end $$;

-- Recusa, cancela ou desfaz, conforme a situação.
create function public.desfazer_amizade(p_eu uuid, p_id uuid)
returns void language sql set search_path = '' as $$
  delete from public.amizades where (de = p_eu and para = p_id) or (para = p_eu and de = p_id);
$$;

create function public.trocar_codigo(p_eu uuid, p_codigo text)
returns void language sql set search_path = '' as $$
  update public.pessoas set codigo = p_codigo where id = p_eu;
$$;

-- As amizades e os logins saem junto com a pessoa.
create function public.apagar_pessoa(p_eu uuid)
returns void language sql set search_path = '' as $$
  delete from public.codigos_email
  where email in (select sujeito from public.logins where pessoa = p_eu and provedor = 'email');
  delete from public.pessoas where id = p_eu;
$$;

-- No Supabase, funções novas em `public` nascem abertas à internet.
revoke all on function
  public.entrar(text, text, text, text, text, text),
  public.ver_conta(uuid, text),
  public.ligar_login(uuid, text, text, text, boolean),
  public.desligar_login(uuid, text),
  public.escolher_nome(uuid, text),
  public.atualizar_perfil(uuid, text, text),
  public.pedir_codigo_email(text, text),
  public.conferir_codigo_email(text, text),
  public.listar_amigos(uuid),
  public.marcar_presenca(uuid, text, text, text),
  public.pedir_amizade(uuid, text),
  public.aceitar_amizade(uuid, uuid),
  public.desfazer_amizade(uuid, uuid),
  public.trocar_codigo(uuid, text),
  public.apagar_pessoa(uuid)
from public, anon, authenticated;
