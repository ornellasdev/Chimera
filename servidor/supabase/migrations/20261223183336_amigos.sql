-- Amigos: quem usa o Kymera, os pedidos de amizade e quem está online.
--
-- A sessão do Kymera não é do Supabase Auth, então o banco não sabe quem está pedindo. Por isso
-- ninguém chega às tabelas nem às funções pela internet: só a função `kymera`, que confere a sessão e
-- passa o SteamID de quem pediu em `p_eu`.

create table public.pessoas (
  steam_id text primary key check (steam_id ~ '^\d{17}$'),
  -- Identifica a pessoa para os amigos, sem mostrar o SteamID.
  id uuid not null unique default gen_random_uuid(),
  -- Quem recebe o código pode pedir amizade.
  codigo text not null unique check (codigo ~ '^[A-Z0-9]{8}$'),
  nome text not null,
  avatar text,
  perfil_em timestamptz not null default now(),
  estado text not null default 'online' check (estado in ('online', 'ausente')),
  jogo text check (length(jogo) <= 120),
  jogo_steam text check (jogo_steam ~ '^\d{1,10}$'),
  -- Nulo para quem está invisível ou fechou o Kymera.
  visto_em timestamptz,
  criada_em timestamptz not null default now()
);

create table public.amizades (
  de text not null references public.pessoas on delete cascade,
  para text not null references public.pessoas on delete cascade,
  criada_em timestamptz not null default now(),
  -- Nulo enquanto é só um pedido.
  aceita_em timestamptz,
  primary key (de, para),
  check (de <> para)
);
-- Duas pessoas têm no máximo uma linha, não importa quem pediu.
create unique index amizades_par on public.amizades (least(de, para), greatest(de, para));
create index amizades_para on public.amizades (para);

alter table public.pessoas enable row level security;
alter table public.amizades enable row level security;
revoke all on public.pessoas, public.amizades from public, anon, authenticated;

create function public.salvar_pessoa(p_eu text, p_nome text, p_avatar text, p_codigo text)
returns void language sql set search_path = '' as $$
  insert into public.pessoas (steam_id, nome, avatar, codigo)
  values (p_eu, p_nome, p_avatar, p_codigo)
  on conflict (steam_id) do update
    set nome = excluded.nome, avatar = excluded.avatar, perfil_em = now();
$$;

-- Só amigos aceitos veem a situação e o jogo. Um pedido mostra apenas nome e foto.
create function public.listar_amigos(p_eu text)
returns jsonb language sql stable set search_path = '' as $$
  with relacoes as (
    select a.aceita_em is not null as aceita, a.para = p_eu as recebida, p.*,
      coalesce(p.visto_em > now() - interval '7 minutes', false) as presente
    from public.amizades a
    join public.pessoas p on p.steam_id = case when a.de = p_eu then a.para else a.de end
    where p_eu in (a.de, a.para)
  )
  select jsonb_build_object(
    'codigo', eu.codigo,
    'perfilVencido', eu.perfil_em < now() - interval '1 day',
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
  from public.pessoas eu where eu.steam_id = p_eu;
$$;

-- Nulo quando a pessoa ainda não foi salva.
create function public.marcar_presenca(p_eu text, p_estado text, p_jogo text, p_jogo_steam text)
returns jsonb language plpgsql set search_path = '' as $$
begin
  update public.pessoas set
    estado = case when p_estado = 'ausente' then 'ausente' else 'online' end,
    jogo = case when p_estado <> 'invisivel' then p_jogo end,
    jogo_steam = case when p_estado <> 'invisivel' then p_jogo_steam end,
    visto_em = case when p_estado <> 'invisivel' then now() end
  where steam_id = p_eu;
  return public.listar_amigos(p_eu);
end $$;

create function public.pedir_amizade(p_eu text, p_codigo text)
returns text language plpgsql set search_path = '' as $$
declare
  v_para text;
  v_atual public.amizades;
begin
  if not exists (select from public.pessoas where steam_id = p_eu) then return 'sem_cadastro'; end if;
  select steam_id into v_para from public.pessoas where codigo = p_codigo;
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
create function public.aceitar_amizade(p_eu text, p_id uuid)
returns boolean language plpgsql set search_path = '' as $$
begin
  update public.amizades set aceita_em = coalesce(aceita_em, now())
  where para = p_eu and de = (select steam_id from public.pessoas where id = p_id);
  return found;
end $$;

-- Recusa, cancela ou desfaz, conforme a situação.
create function public.desfazer_amizade(p_eu text, p_id uuid)
returns void language sql set search_path = '' as $$
  delete from public.amizades a using public.pessoas p
  where p.id = p_id and ((a.de = p_eu and a.para = p.steam_id) or (a.para = p_eu and a.de = p.steam_id));
$$;

create function public.trocar_codigo(p_eu text, p_codigo text)
returns void language sql set search_path = '' as $$
  update public.pessoas set codigo = p_codigo where steam_id = p_eu;
$$;

create function public.apagar_pessoa(p_eu text)
returns void language sql set search_path = '' as $$
  delete from public.pessoas where steam_id = p_eu;
$$;

-- No Supabase, funções novas em `public` nascem abertas à internet.
revoke all on function
  public.salvar_pessoa(text, text, text, text),
  public.listar_amigos(text),
  public.marcar_presenca(text, text, text, text),
  public.pedir_amizade(text, text),
  public.aceitar_amizade(text, uuid),
  public.desfazer_amizade(text, uuid),
  public.trocar_codigo(text, text),
  public.apagar_pessoa(text)
from public, anon, authenticated;
