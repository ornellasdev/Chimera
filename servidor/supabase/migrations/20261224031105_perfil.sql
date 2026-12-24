-- Foto, descrição e arte que a pessoa escolhe para o próprio perfil. O nome já existia.
alter table public.pessoas
  add descricao text not null default '' check (length(descricao) <= 190),
  -- Jogo da arte do perfil, como `steam:100`. Nulo para usar o mais jogado.
  add fundo text check (fundo ~ '^steam:\d{1,10}$'),
  -- Verdadeiro quando `avatar` é uma foto enviada, que a da Steam não substitui.
  add foto_escolhida boolean not null default false;

-- Cada foto nova ganha um id novo, para nenhum aparelho mostrar a antiga guardada.
create table public.fotos (
  id uuid primary key,
  pessoa uuid not null unique references public.pessoas on delete cascade,
  imagem bytea not null check (octet_length(imagem) <= 81920)
);
alter table public.fotos enable row level security;
revoke all on public.fotos from public, anon, authenticated;

-- O que vier nulo fica como está. O fundo vazio volta ao jogo mais jogado. Com `p_trocar_foto`, a
-- imagem em base64 vira a foto ou, sem ela, a foto enviada sai e vale `p_avatar`.
create function public.editar_perfil(
  p_eu uuid, p_nome text, p_descricao text, p_fundo text,
  p_trocar_foto boolean, p_avatar text, p_foto uuid, p_imagem text
) returns void language plpgsql set search_path = '' as $$
begin
  update public.pessoas set
    nome = coalesce(p_nome, nome),
    nome_escolhido = nome_escolhido or p_nome is not null,
    descricao = coalesce(p_descricao, descricao),
    fundo = case when p_fundo is null then fundo else nullif(p_fundo, '') end,
    avatar = case when p_trocar_foto then p_avatar else avatar end,
    foto_escolhida = case when p_trocar_foto then p_foto is not null else foto_escolhida end
  where id = p_eu;
  if not found or not p_trocar_foto then return; end if;
  if p_foto is null then
    delete from public.fotos where pessoa = p_eu;
  else
    insert into public.fotos (id, pessoa, imagem) values (p_foto, p_eu, decode(p_imagem, 'base64'))
    on conflict (pessoa) do update set id = excluded.id, imagem = excluded.imagem;
  end if;
end $$;

-- Em base64, ou nulo se a foto foi trocada ou apagada.
create function public.ver_foto(p_id uuid)
returns text language sql stable set search_path = '' as $$
  select encode(imagem, 'base64') from public.fotos where id = p_id;
$$;

-- No Supabase, funções novas em `public` nascem abertas à internet.
revoke all on function
  public.editar_perfil(uuid, text, text, text, boolean, text, uuid, text),
  public.ver_foto(uuid)
from public, anon, authenticated;

create or replace function public.ver_conta(p_id uuid, p_steam text)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id, 'nome', p.nome, 'avatar', p.avatar, 'nomeEscolhido', p.nome_escolhido,
    'fotoEscolhida', p.foto_escolhida, 'descricao', p.descricao, 'fundo', p.fundo,
    'steamId', (select sujeito from public.logins where pessoa = p.id and provedor = 'steam'),
    'logins', (
      select coalesce(jsonb_agg(jsonb_build_object('provedor', provedor, 'rotulo', rotulo) order by criado_em, provedor), '[]')
      from public.logins where pessoa = p.id)
  )
  from public.pessoas p
  where p.id = coalesce(p_id, (select pessoa from public.logins where provedor = 'steam' and sujeito = p_steam));
$$;

create or replace function public.desligar_login(p_eu uuid, p_provedor text)
returns boolean language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('ligar', 0));
  if not exists (select from public.logins where pessoa = p_eu and provedor <> p_provedor) then return false; end if;
  delete from public.logins where pessoa = p_eu and provedor = p_provedor;
  -- A foto da Steam sai com ela. A que a pessoa enviou fica.
  if p_provedor = 'steam' then
    update public.pessoas set avatar = null where id = p_eu and not foto_escolhida;
  end if;
  return true;
end $$;

-- Nome e foto da Steam. O que a pessoa escolheu fica.
create or replace function public.atualizar_perfil(p_eu uuid, p_nome text, p_avatar text)
returns void language sql set search_path = '' as $$
  update public.pessoas set
    nome = case when nome_escolhido then nome else p_nome end,
    avatar = case when foto_escolhida then avatar else p_avatar end,
    perfil_em = now()
  where id = p_eu;
$$;

-- Só amigos aceitos veem a descrição. O resto é igual ao de antes.
-- O jogo do computador vem primeiro. Quem joga no celular aparece online mesmo longe do computador.
create or replace function public.listar_amigos(p_eu uuid)
returns jsonb language sql stable set search_path = '' as $$
  with relacoes as (
    select a.aceita_em is not null as aceita, a.para = p_eu as recebida, p.*,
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
        'id', id, 'nome', nome, 'avatar', avatar, 'descricao', descricao,
        'estado', case when joga_no_celular then 'online' when presente then estado else 'offline' end,
        'jogo', case
          when presente and jogo is not null then jsonb_build_object('nome', jogo, 'appId', jogo_steam)
          when joga_no_celular
            then jsonb_build_object('nome', celular_jogo, 'appId', null, 'noCelular', true) end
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
