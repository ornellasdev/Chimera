-- O que os amigos aceitos veem no perfil de cada pessoa. O aplicativo soma os jogos e as conquistas no aparelho
-- e envia só este resumo.
create table public.resumos_do_perfil (
  pessoa uuid primary key references public.pessoas on delete cascade,
  -- Nulo até o aplicativo enviar o primeiro.
  resumo jsonb check (length(resumo::text) <= 8192),
  -- Partes que a pessoa não quer mostrar. Vazio mostra tudo.
  escondidas text[] not null default '{}'
    check (escondidas <@ array['nivel', 'horas', 'jogos', 'jogados', 'conquistas']),
  do_celular boolean not null default false,
  mudou_em timestamptz not null default now()
);
alter table public.resumos_do_perfil enable row level security;
revoke all on public.resumos_do_perfil from public, anon, authenticated;

-- O celular só conhece os jogos da Steam e os saves, então não troca um resumo recente do computador.
create function public.guardar_resumo(p_eu uuid, p_resumo jsonb, p_do_celular boolean)
returns void language sql set search_path = '' as $$
  insert into public.resumos_do_perfil as r (pessoa, resumo, do_celular) values (p_eu, p_resumo, p_do_celular)
  on conflict (pessoa) do update
    set resumo = excluded.resumo, do_celular = excluded.do_celular, mudou_em = now()
    where not p_do_celular or r.do_celular or r.resumo is null or r.mudou_em < now() - interval '30 days';
$$;

create function public.ver_escondidas(p_eu uuid)
returns jsonb language sql stable set search_path = '' as $$
  select to_jsonb(escondidas) from public.resumos_do_perfil where pessoa = p_eu;
$$;

create function public.esconder_do_perfil(p_eu uuid, p_escondidas text[])
returns void language sql set search_path = '' as $$
  insert into public.resumos_do_perfil (pessoa, escondidas) values (p_eu, p_escondidas)
  on conflict (pessoa) do update set escondidas = excluded.escondidas;
$$;

-- Nulo para quem não é amigo aceito. As partes escondidas nem saem do banco.
create function public.ver_perfil_do_amigo(p_eu uuid, p_amigo uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('fundo', p.fundo, 'resumo', case
    when r.resumo is null then null
    else
      r.resumo
      - array(select unnest(r.escondidas))
      - case when 'conquistas' = any (r.escondidas) then 'vitrine' else '' end
      -- O tempo de cada jogo é parte das horas.
      || case when 'horas' = any (r.escondidas) and not 'jogados' = any (r.escondidas) then
        jsonb_build_object('jogados', (
          select coalesce(jsonb_agg(j - 'segundos' order by n), '[]')
          from jsonb_array_elements(r.resumo -> 'jogados') with ordinality as t (j, n)))
        else '{}' end
      -- O progresso dentro do nível deixaria calcular as horas ou as conquistas.
      || case when r.escondidas && array['horas', 'conquistas'] and not 'nivel' = any (r.escondidas) then
        jsonb_build_object('nivel', jsonb_build_object('numero', r.resumo -> 'nivel' -> 'numero'))
        else '{}' end
  end)
  from public.amizades a
  join public.pessoas p on p.id = p_amigo
  left join public.resumos_do_perfil r on r.pessoa = p_amigo
  where least(a.de, a.para) = least(p_eu, p_amigo) and greatest(a.de, a.para) = greatest(p_eu, p_amigo)
    and a.aceita_em is not null;
$$;

-- Ao juntar contas, o resumo da que sai só vale se a outra não tiver um. O que alguma escondia continua escondido.
create function public.juntar_resumo() returns trigger language plpgsql set search_path = '' as $$
begin
  insert into public.resumos_do_perfil as r (pessoa, resumo, escondidas, do_celular, mudou_em)
  select new.pessoa, resumo, escondidas, do_celular, mudou_em from public.resumos_do_perfil where pessoa = old.pessoa
  on conflict (pessoa) do update set
    resumo = coalesce(r.resumo, excluded.resumo),
    do_celular = case when r.resumo is null then excluded.do_celular else r.do_celular end,
    escondidas = array(select distinct unnest(r.escondidas || excluded.escondidas));
  delete from public.resumos_do_perfil where pessoa = old.pessoa;
  return null;
end $$;
create trigger juntar_resumo after update of pessoa on public.logins
for each row when (old.pessoa <> new.pessoa) execute function public.juntar_resumo();

-- No Supabase, funções novas em `public` nascem abertas à internet.
revoke all on function
  public.guardar_resumo(uuid, jsonb, boolean),
  public.ver_escondidas(uuid),
  public.esconder_do_perfil(uuid, text[]),
  public.ver_perfil_do_amigo(uuid, uuid),
  public.juntar_resumo()
from public, anon, authenticated;
