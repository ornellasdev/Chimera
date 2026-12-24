-- Convites com prazo. O código fixo do servidor continua em `servidores.convite`, e estes valem por algumas
-- horas ou dias, para quem tiver o link ou para uma pessoa só.
create table public.links_de_convite (
  codigo text primary key check (codigo ~ '^[A-Z0-9]{8}$'),
  servidor uuid not null references public.servidores on delete cascade,
  -- Nulo quando vale para quem tiver o link.
  para uuid references public.pessoas on delete cascade,
  -- O convite de uma pessoa só serve uma vez, e fica até vencer para ela ainda ver de que servidor era.
  usado boolean not null default false,
  vence_em timestamptz not null
);
create index links_de_convite_servidor on public.links_de_convite (servidor);
create index links_de_convite_para on public.links_de_convite (para) where para is not null;

alter table public.links_de_convite enable row level security;
revoke all on public.links_de_convite from public, anon, authenticated;

-- O servidor de um convite que vale para esta pessoa, fixo ou com prazo. Quem já está nele vê qualquer um.
create function public.achar_convite(p_eu uuid, p_convite text)
returns table (servidor uuid, vence_em timestamptz) language sql stable set search_path = '' as $$
  select l.servidor, l.vence_em from public.links_de_convite l
  where l.codigo = p_convite and l.vence_em > now()
    and (l.para is null or (l.para = p_eu and not l.usado) or public.papel_no_servidor(p_eu, l.servidor) is not null)
  union all
  select s.id, null from public.servidores s where s.convite = p_convite
  limit 1;
$$;

-- O que a pessoa vê antes de aceitar.
create function public.espiar_convite(p_eu uuid, p_convite text)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'nome', s.nome, 'simbolo', s.simbolo, 'cor', s.cor, 'venceEm', a.vence_em,
    'pessoas', (select count(*) from public.membros where servidor = s.id),
    'dentro', public.papel_no_servidor(p_eu, s.id) is not null)
  from public.achar_convite(p_eu, p_convite) a join public.servidores s on s.id = a.servidor;
$$;

create function public.criar_link(p_eu uuid, p_servidor uuid, p_codigo text, p_horas int, p_para uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_vence timestamptz := now() + make_interval(hours => p_horas);
begin
  perform from public.servidores where id = p_servidor for update;
  if coalesce(public.papel_no_servidor(p_eu, p_servidor), 'membro') = 'membro' then
    return jsonb_build_object('recusa', 'permissao');
  end if;
  if p_para is not null then
    if not public.sao_amigos(p_eu, p_para) then return jsonb_build_object('recusa', 'amigo'); end if;
    if public.papel_no_servidor(p_para, p_servidor) is not null then
      return jsonb_build_object('recusa', 'ja_esta');
    end if;
  end if;
  -- Quem recebe outro convite fica só com o novo.
  delete from public.links_de_convite where servidor = p_servidor and (vence_em <= now() or para = p_para);
  if (select count(*) from public.links_de_convite where servidor = p_servidor and not usado) >= 50 then
    return jsonb_build_object('recusa', 'muitos_links');
  end if;
  insert into public.links_de_convite (codigo, servidor, para, vence_em) values (p_codigo, p_servidor, p_para, v_vence);
  return jsonb_build_object('codigo', p_codigo, 'venceEm', v_vence);
end $$;

create function public.cancelar_link(p_eu uuid, p_servidor uuid, p_codigo text)
returns boolean language plpgsql set search_path = '' as $$
begin
  if coalesce(public.papel_no_servidor(p_eu, p_servidor), 'membro') = 'membro' then return false; end if;
  delete from public.links_de_convite where codigo = p_codigo and servidor = p_servidor;
  return true;
end $$;

-- Como antes, e agora também com os links que ainda valem.
create or replace function public.ver_convite(p_eu uuid, p_servidor uuid, p_novo text)
returns jsonb language plpgsql set search_path = '' as $$
begin
  if coalesce(public.papel_no_servidor(p_eu, p_servidor), 'membro') = 'membro' then return null; end if;
  if p_novo is not null then update public.servidores set convite = p_novo where id = p_servidor; end if;
  return (select jsonb_build_object('convite', s.convite, 'links', (
      select coalesce(jsonb_agg(jsonb_build_object('codigo', l.codigo, 'venceEm', l.vence_em, 'para', p.nome)
        order by l.vence_em, l.codigo), '[]')
      from public.links_de_convite l left join public.pessoas p on p.id = l.para
      where l.servidor = s.id and l.vence_em > now() and not l.usado))
    from public.servidores s where s.id = p_servidor);
end $$;

create or replace function public.aceitar_convite(p_eu uuid, p_convite text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_servidor public.servidores;
begin
  perform from public.pessoas where id = p_eu for update;
  -- A trava também impede que duas pessoas ocupem a última vaga.
  select s.* into v_servidor from public.servidores s
  where s.id = (select a.servidor from public.achar_convite(p_eu, p_convite) a) for update;
  -- Enquanto a trava não vinha, alguém pode ter cancelado o convite.
  if not exists (select from public.achar_convite(p_eu, p_convite) a where a.servidor = v_servidor.id) then
    return jsonb_build_object('recusa', 'convite');
  end if;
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
  update public.links_de_convite set usado = true where servidor = v_servidor.id and para = p_eu;
  return jsonb_build_object('id', v_servidor.id, 'giro', v_servidor.giro);
end $$;

-- Como antes, e agora quem é removido também não volta com um link.
create or replace function public.remover_membro(p_eu uuid, p_servidor uuid, p_pessoa uuid)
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
    delete from public.links_de_convite where servidor = p_servidor;
  end if;
  update public.servidores set giro = giro + 1 where id = p_servidor;
  delete from public.membros where servidor = p_servidor and pessoa = p_pessoa;
  delete from public.leituras l using public.canais c
  where c.id = l.canal and c.servidor = p_servidor and l.pessoa = p_pessoa;
  -- O giro de antes, que é onde todos ainda estão ouvindo.
  return jsonb_build_object('giro', v_giro);
end $$;

revoke all on function
  public.achar_convite(uuid, text),
  public.espiar_convite(uuid, text),
  public.criar_link(uuid, uuid, text, int, uuid),
  public.cancelar_link(uuid, uuid, text)
from public, anon, authenticated;
