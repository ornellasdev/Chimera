-- Música que a pessoa escuta no Spotify, só de quem ligou a opção. Cada aviso substitui o anterior.
alter table public.pessoas
  add musica text check (length(musica) <= 200),
  add musica_artista text check (length(musica_artista) <= 200),
  -- Número da faixa no Spotify, para o link. O Windows não o informa.
  add musica_faixa text check (musica_faixa ~ '^[A-Za-z0-9]{22}$'),
  -- Depois desta hora ninguém mais vê a música, mesmo que o aplicativo tenha fechado sem avisar.
  add musica_ate timestamptz,
  add musica_no_celular boolean not null default false;

-- Um aparelho em silêncio não apaga a música do outro. Diz se a pessoa está invisível, para o celular explicar.
create function public.marcar_musica(
  p_eu uuid, p_musica text, p_artista text, p_faixa text, p_segundos integer, p_no_celular boolean
)
returns boolean language plpgsql set search_path = '' as $$
declare
  v_invisivel boolean;
  v_tem boolean;
begin
  select invisivel into v_invisivel from public.pessoas where id = p_eu;
  v_tem := p_musica is not null and not v_invisivel;
  update public.pessoas set
    musica = case when v_tem then p_musica end,
    musica_artista = case when v_tem then p_artista end,
    musica_faixa = case when v_tem then p_faixa end,
    musica_ate = case when v_tem then now() + make_interval(secs => p_segundos) end,
    musica_no_celular = p_no_celular
  where id = p_eu and (v_tem or musica_no_celular = p_no_celular);
  return v_invisivel;
end $$;
revoke all on function public.marcar_musica(uuid, text, text, text, integer, boolean) from public, anon, authenticated;

-- 'saiu' é o Kymera fechando no computador. Some como 'invisivel', mas não esconde o celular.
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
    invisivel = v_invisivel,
    celular_jogo = case when not v_invisivel then celular_jogo end,
    celular_em = case when not v_invisivel then celular_em end,
    musica = case when not v_invisivel then musica end,
    musica_artista = case when not v_invisivel then musica_artista end,
    musica_faixa = case when not v_invisivel then musica_faixa end,
    musica_ate = case when not v_invisivel then musica_ate end
  where id = p_eu;
  return public.listar_amigos(p_eu);
end $$;

-- Só os amigos aceitos veem a música.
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
            then jsonb_build_object('nome', celular_jogo, 'appId', null, 'noCelular', true) end,
        'musica', case when musica_ate > now()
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
