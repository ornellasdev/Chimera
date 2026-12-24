-- Análises dos jogos, escritas por quem usa o Kymera, e alertas de preço. O jogo é o número dele na loja da
-- Steam, que serve também para os jogos da Epic, da GOG e os adicionados à mão.
create table public.analises (
  id bigint generated always as identity primary key,
  jogo bigint not null check (jogo between 1 and 9999999999),
  pessoa uuid not null references public.pessoas on delete cascade,
  recomenda boolean not null,
  texto text not null check (length(texto) between 1 and 2000),
  -- Quem escreveu avisa que o texto conta partes da história.
  spoiler boolean not null default false,
  -- Tempo de jogo que o aplicativo informou, ou nulo.
  segundos bigint check (segundos >= 0),
  criada_em timestamptz not null default now(),
  mudou_em timestamptz,
  unique (jogo, pessoa)
);
create index analises_pessoa on public.analises (pessoa);

create table public.votos_nas_analises (
  analise bigint not null references public.analises on delete cascade,
  pessoa uuid not null references public.pessoas on delete cascade,
  primary key (analise, pessoa)
);
create index votos_nas_analises_pessoa on public.votos_nas_analises (pessoa);

create table public.alertas_de_preco (
  pessoa uuid not null references public.pessoas on delete cascade,
  jogo bigint not null check (jogo between 1 and 9999999999),
  -- A pessoa quer saber quando o preço chegar a este valor.
  centavos int not null check (centavos > 0),
  criado_em timestamptz not null default now(),
  primary key (pessoa, jogo)
);

alter table public.analises enable row level security;
alter table public.votos_nas_analises enable row level security;
alter table public.alertas_de_preco enable row level security;
revoke all on public.analises, public.votos_nas_analises, public.alertas_de_preco from public, anon, authenticated;

-- O que uma pessoa vê de uma análise. As de contas suspensas ficam de fora em `ver_analises`.
create function public.mostrar_analise(p_eu uuid, a public.analises)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', a.id, 'recomenda', a.recomenda, 'texto', a.texto, 'spoiler', a.spoiler, 'segundos', a.segundos,
    'em', a.criada_em, 'mudouEm', a.mudou_em, 'minha', a.pessoa = p_eu,
    'autor', jsonb_build_object('id', p.id, 'nome', p.nome, 'avatar', p.avatar),
    'uteis', (select count(*) from public.votos_nas_analises where analise = a.id),
    'util', exists (select from public.votos_nas_analises where analise = a.id and pessoa = p_eu))
  from public.pessoas p where p.id = a.pessoa;
$$;

-- Até 20 por vez. O resumo conta todas, sem olhar o filtro. A da própria pessoa vem separada.
create function public.ver_analises(p_eu uuid, p_jogo bigint, p_ordem text, p_recomenda boolean, p_pular int)
returns jsonb language sql stable set search_path = '' as $$
  with do_jogo as (
    select a.* from public.analises a join public.pessoas p on p.id = a.pessoa
    where a.jogo = p_jogo and p.suspensa_em is null
  ), pagina as (
    select a.*, row_number() over (order by case when p_ordem = 'uteis' then v.votos end desc nulls last, a.criada_em desc, a.id desc) as lugar
    from do_jogo a
    cross join lateral (select count(*) as votos from public.votos_nas_analises where analise = a.id) v
    where a.pessoa <> p_eu and (p_recomenda is null or a.recomenda = p_recomenda)
    order by lugar limit 20 offset p_pular
  )
  select jsonb_build_object(
    'total', (select count(*) from do_jogo),
    'recomendam', (select count(*) from do_jogo where recomenda),
    'minha', (select public.mostrar_analise(p_eu, a) from public.analises a where a.jogo = p_jogo and a.pessoa = p_eu),
    'analises', coalesce((
      select jsonb_agg(public.mostrar_analise(p_eu, a) order by g.lugar)
      from pagina g join public.analises a on a.id = g.id), '[]'));
$$;

-- Cada pessoa tem uma análise por jogo. Escrever de novo muda a que existe, e os votos continuam.
create function public.escrever_analise(p_eu uuid, p_jogo bigint, p_recomenda boolean, p_texto text, p_spoiler boolean, p_segundos bigint)
returns void language sql set search_path = '' as $$
  insert into public.analises (jogo, pessoa, recomenda, texto, spoiler, segundos)
  values (p_jogo, p_eu, p_recomenda, p_texto, p_spoiler, p_segundos)
  on conflict (jogo, pessoa) do update set
    recomenda = excluded.recomenda, texto = excluded.texto, spoiler = excluded.spoiler,
    segundos = excluded.segundos, mudou_em = now();
$$;

-- Quem escreveu apaga a sua, e quem administra a plataforma apaga qualquer uma.
create function public.apagar_analise(p_eu uuid, p_id bigint)
returns boolean language plpgsql set search_path = '' as $$
begin
  delete from public.analises
  where id = p_id and (pessoa = p_eu or exists (select from public.pessoas where id = p_eu and administra));
  return found;
end $$;

-- Falso se a análise não existir mais ou for da própria pessoa.
create function public.votar_na_analise(p_eu uuid, p_id bigint, p_util boolean)
returns boolean language plpgsql set search_path = '' as $$
begin
  perform from public.analises where id = p_id and pessoa <> p_eu for key share;
  if not found then return false; end if;
  if p_util then
    insert into public.votos_nas_analises (analise, pessoa) values (p_id, p_eu) on conflict do nothing;
  else
    delete from public.votos_nas_analises where analise = p_id and pessoa = p_eu;
  end if;
  return true;
end $$;

create function public.listar_alertas(p_eu uuid)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('jogo', jogo::text, 'centavos', centavos) order by criado_em, jogo), '[]')
  from public.alertas_de_preco where pessoa = p_eu;
$$;

-- Falso se a pessoa já tiver 50 alertas.
create function public.criar_alerta(p_eu uuid, p_jogo bigint, p_centavos int)
returns boolean language plpgsql set search_path = '' as $$
begin
  perform from public.pessoas where id = p_eu for update;
  if (select count(*) from public.alertas_de_preco where pessoa = p_eu and jogo <> p_jogo) >= 50 then return false; end if;
  insert into public.alertas_de_preco (pessoa, jogo, centavos) values (p_eu, p_jogo, p_centavos)
  on conflict (pessoa, jogo) do update set centavos = excluded.centavos, criado_em = now();
  return true;
end $$;

create function public.apagar_alerta(p_eu uuid, p_jogo bigint)
returns void language sql set search_path = '' as $$
  delete from public.alertas_de_preco where pessoa = p_eu and jogo = p_jogo;
$$;

-- Ao juntar contas, vêm junto as análises, os votos e os alertas. Onde as duas têm, vale o da conta que fica.
create function public.juntar_analises() returns trigger language plpgsql set search_path = '' as $$
begin
  update public.analises a set pessoa = new.pessoa where pessoa = old.pessoa
    and not exists (select from public.analises where jogo = a.jogo and pessoa = new.pessoa);
  insert into public.votos_nas_analises (analise, pessoa)
  select v.analise, new.pessoa from public.votos_nas_analises v where v.pessoa = old.pessoa
  on conflict do nothing;
  -- Ninguém vota na própria análise.
  delete from public.votos_nas_analises v using public.analises a
  where a.id = v.analise and a.pessoa = new.pessoa and v.pessoa in (old.pessoa, new.pessoa);
  insert into public.alertas_de_preco (pessoa, jogo, centavos, criado_em)
  select new.pessoa, jogo, centavos, criado_em from public.alertas_de_preco where pessoa = old.pessoa
  on conflict do nothing;
  return null;
end $$;
create trigger juntar_analises after update of pessoa on public.logins
for each row when (old.pessoa <> new.pessoa) execute function public.juntar_analises();

-- No Supabase, funções novas em `public` nascem abertas à internet.
revoke all on function
  public.mostrar_analise(uuid, public.analises),
  public.ver_analises(uuid, bigint, text, boolean, int),
  public.escrever_analise(uuid, bigint, boolean, text, boolean, bigint),
  public.apagar_analise(uuid, bigint),
  public.votar_na_analise(uuid, bigint, boolean),
  public.listar_alertas(uuid),
  public.criar_alerta(uuid, bigint, int),
  public.apagar_alerta(uuid, bigint),
  public.juntar_analises()
from public, anon, authenticated;
