-- As chamadas passam a ir direto de um aparelho ao outro. O servidor só entrega a cada um a
-- descrição da conexão do outro, então não há mais sessões nem gasto na Cloudflare para guardar.
drop trigger guardar_sessao_da_voz on public.na_voz;
drop function public.guardar_sessao_da_voz();
drop function public.entrar_na_voz(uuid, bigint, uuid, uuid);
drop function public.confirmar_voz(uuid, uuid, text, boolean, boolean);
drop function public.sessoes_da_sala(text);
drop function public.ver_uso_da_voz();
drop function public.guardar_uso_da_voz(bigint);
drop function public.limpar_voz(boolean);
drop function public.manter_voz(uuid, uuid, boolean, boolean, boolean);
drop table public.sessoes_a_fechar, public.uso_da_voz;
alter table public.na_voz drop column sessao;

-- Muda a cada entrada. É por ela que os aparelhos sabem que a conexão antiga não vale mais.
create function public.entrada_na_voz(p_quando timestamptz)
returns bigint language sql immutable set search_path = '' as $$
  select floor(extract(epoch from p_quando) * 1000)::bigint;
$$;

create or replace function public.ver_sala(p_sala text)
returns jsonb language sql volatile set search_path = '' as $$
  select jsonb_build_object(
    'quando', public.entrada_na_voz(clock_timestamp()),
    'pessoas', coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome, 'avatar', p.avatar,
      'entrou', public.entrada_na_voz(v.entrou_em), 'mudo', v.mudo, 'surdo', v.surdo, 'tela', v.tela)
      order by v.entrou_em, p.id), '[]'))
  from public.na_voz v join public.pessoas p on p.id = v.pessoa
  where v.sala = p_sala;
$$;

create function public.entrar_na_voz(p_eu uuid, p_canal bigint, p_amigo uuid, p_bilhete uuid, p_mudo boolean, p_surdo boolean)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_sala text;
  v_antes text;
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
  delete from public.na_voz where pessoa = p_eu returning sala into v_antes;
  insert into public.na_voz (pessoa, canal, amigo, sala, bilhete, mudo, surdo, entrou_em)
  values (p_eu, p_canal, p_amigo, v_sala, p_bilhete, p_mudo, p_surdo, clock_timestamp());
  return jsonb_build_object('sala', v_sala, 'antes', case when v_antes <> v_sala then v_antes end);
end $$;

-- Sinal de vida, com o que mudou. Nulo para quem não está mais na chamada.
create function public.manter_voz(p_eu uuid, p_bilhete uuid, p_mudo boolean, p_surdo boolean, p_tela boolean)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_antes public.na_voz;
begin
  select * into v_antes from public.na_voz where pessoa = p_eu and bilhete = p_bilhete for update;
  if v_antes.pessoa is null then return null; end if;
  update public.na_voz set visto_em = now(), mudo = coalesce(p_mudo, mudo), surdo = coalesce(p_surdo, surdo),
    tela = coalesce(p_tela, tela)
  where pessoa = p_eu;
  return jsonb_build_object('sala', v_antes.sala, 'mudou',
    (v_antes.mudo, v_antes.surdo, v_antes.tela) is distinct from
    (coalesce(p_mudo, v_antes.mudo), coalesce(p_surdo, v_antes.surdo), coalesce(p_tela, v_antes.tela)));
end $$;

-- Salas de onde alguém foi tirado pelo banco. Os aparelhos que ficaram precisam saber na hora, porque
-- são eles que cortam a conexão com quem saiu.
create table public.salas_a_avisar (sala text primary key);
alter table public.salas_a_avisar enable row level security;
revoke all on public.salas_a_avisar from public, anon, authenticated;

create or replace function public.tirar_membro_da_voz() returns trigger language plpgsql set search_path = '' as $$
begin
  with fora as (
    delete from public.na_voz v using public.canais c
    where v.pessoa = old.pessoa and c.id = v.canal and c.servidor = old.servidor returning v.sala
  )
  insert into public.salas_a_avisar select sala from fora on conflict do nothing;
  return null;
end $$;

create or replace function public.tirar_amigos_da_voz() returns trigger language plpgsql set search_path = '' as $$
begin
  with fora as (
    delete from public.na_voz where sala = public.sala_de_amigos(old.de, old.para) returning sala
  )
  insert into public.salas_a_avisar select distinct sala from fora on conflict do nothing;
  return null;
end $$;

-- Tira quem parou de dar sinal e devolve as salas que mudaram.
create function public.limpar_voz()
returns jsonb language sql volatile set search_path = '' as $$
  with sumidos as (
    delete from public.na_voz where visto_em < now() - interval '150 seconds' returning sala
  ), avisar as (
    delete from public.salas_a_avisar returning sala
  )
  select coalesce(jsonb_agg(sala), '[]') from (select sala from sumidos union select sala from avisar) s;
$$;

-- As entradas das duas pessoas, se elas estão na mesma chamada. É o que deixa uma falar com a outra.
create function public.juntos_na_voz(p_eu uuid, p_bilhete uuid, p_com uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('eu', public.entrada_na_voz(eu.entrou_em), 'com', public.entrada_na_voz(com.entrou_em))
  from public.na_voz eu join public.na_voz com on com.sala = eu.sala and com.pessoa <> eu.pessoa
  where eu.pessoa = p_eu and eu.bilhete = p_bilhete and com.pessoa = p_com;
$$;

create or replace function public.chamadas_de_amigos(p_eu uuid)
returns jsonb language sql volatile set search_path = '' as $$
  select coalesce(jsonb_agg(public.ver_sala(v.sala) || jsonb_build_object('amigo', v.pessoa)), '[]')
  from public.na_voz v where v.amigo = p_eu and v.visto_em > now() - interval '150 seconds';
$$;

revoke all on function
  public.entrada_na_voz(timestamptz),
  public.entrar_na_voz(uuid, bigint, uuid, uuid, boolean, boolean),
  public.manter_voz(uuid, uuid, boolean, boolean, boolean),
  public.limpar_voz(),
  public.juntos_na_voz(uuid, uuid, uuid)
from public, anon, authenticated;
