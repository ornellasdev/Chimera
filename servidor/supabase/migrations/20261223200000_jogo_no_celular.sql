-- Jogo aberto no celular. Fica separado do jogo do computador, para um aviso não apagar o outro.
alter table public.pessoas
  add celular_jogo text check (length(celular_jogo) <= 120),
  add celular_em timestamptz,
  -- Escolhido no computador. Vale também para o celular, até o computador dizer o contrário.
  add invisivel boolean not null default false;

-- Diz se a pessoa está invisível, para o celular explicar por que os amigos não veem o jogo.
create function public.marcar_jogo_no_celular(p_eu uuid, p_jogo text)
returns boolean language sql set search_path = '' as $$
  update public.pessoas set
    celular_jogo = case when not invisivel then p_jogo end,
    celular_em = case when not invisivel and p_jogo is not null then now() end
  where id = p_eu
  returning invisivel;
$$;
revoke all on function public.marcar_jogo_no_celular(uuid, text) from public, anon, authenticated;

create or replace function public.marcar_presenca(p_eu uuid, p_estado text, p_jogo text, p_jogo_steam text)
returns jsonb language plpgsql set search_path = '' as $$
begin
  update public.pessoas set
    estado = case when p_estado = 'ausente' then 'ausente' else 'online' end,
    jogo = case when p_estado <> 'invisivel' then p_jogo end,
    jogo_steam = case when p_estado <> 'invisivel' then p_jogo_steam end,
    visto_em = case when p_estado <> 'invisivel' then now() end,
    invisivel = p_estado = 'invisivel',
    celular_jogo = case when p_estado <> 'invisivel' then celular_jogo end,
    celular_em = case when p_estado <> 'invisivel' then celular_em end
  where id = p_eu;
  return public.listar_amigos(p_eu);
end $$;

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
        'id', id, 'nome', nome, 'avatar', avatar,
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
