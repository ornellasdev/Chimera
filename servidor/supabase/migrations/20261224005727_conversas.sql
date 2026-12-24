-- Conversas entre dois amigos. `a` é sempre o menor dos dois ids, então há uma linha por dupla.
create table public.conversas (
  id bigint generated always as identity primary key,
  a uuid not null references public.pessoas on delete cascade,
  b uuid not null references public.pessoas on delete cascade,
  -- Última mensagem que cada um leu.
  lida_a bigint not null default 0,
  lida_b bigint not null default 0,
  unique (a, b),
  check (a < b)
);
create index conversas_b on public.conversas (b);

create table public.mensagens (
  id bigint generated always as identity primary key,
  conversa bigint not null references public.conversas on delete cascade,
  de uuid not null references public.pessoas on delete cascade,
  texto text not null check (length(texto) between 1 and 2000),
  -- Sorteada pelo aplicativo, para um envio repetido depois de uma falha não duplicar a mensagem.
  chave uuid not null,
  enviada_em timestamptz not null default now(),
  unique (de, chave)
);
create index mensagens_conversa on public.mensagens (conversa, id);
create index mensagens_de on public.mensagens (de, enviada_em);

-- Celulares que recebem o aviso de mensagem nova. O número é do Firebase e só serve ao Kymera.
create table public.aparelhos (
  fid text primary key check (length(fid) between 10 and 200),
  pessoa uuid not null references public.pessoas on delete cascade,
  visto_em timestamptz not null default now()
);
create index aparelhos_pessoa on public.aparelhos (pessoa, visto_em);

alter table public.aparelhos enable row level security;
alter table public.conversas enable row level security;
alter table public.mensagens enable row level security;
revoke all on public.conversas, public.mensagens, public.aparelhos from public, anon, authenticated;

create function public.sao_amigos(p_eu uuid, p_com uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select from public.amizades
    where aceita_em is not null and ((de = p_eu and para = p_com) or (de = p_com and para = p_eu)));
$$;

create function public.enviar_mensagem(p_eu uuid, p_para uuid, p_texto text, p_chave uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_conversa bigint;
  v_id bigint;
begin
  if not public.sao_amigos(p_eu, p_para) then return jsonb_build_object('recusa', 'amigos'); end if;
  select id into v_id from public.mensagens where de = p_eu and chave = p_chave;
  if v_id is not null then return jsonb_build_object('id', v_id); end if;
  if (select count(*) from public.mensagens where de = p_eu and enviada_em > now() - interval '1 minute') >= 60 then
    return jsonb_build_object('recusa', 'limite');
  end if;
  insert into public.conversas (a, b) values (least(p_eu, p_para), greatest(p_eu, p_para)) on conflict do nothing;
  -- A trava faz os números das mensagens da conversa aparecerem em ordem para quem lê.
  select id into v_conversa from public.conversas
  where a = least(p_eu, p_para) and b = greatest(p_eu, p_para) for update;
  insert into public.mensagens (conversa, de, texto, chave) values (v_conversa, p_eu, p_texto, p_chave)
  on conflict (de, chave) do update set chave = excluded.chave
  returning id into v_id;
  update public.conversas set
    lida_a = case when a = p_eu then greatest(lida_a, v_id) else lida_a end,
    lida_b = case when b = p_eu then greatest(lida_b, v_id) else lida_b end
  where id = v_conversa;
  return jsonb_build_object('id', v_id);
end $$;

-- As últimas 50 mensagens, ou as 50 anteriores a `p_antes`. Nulo se não forem amigos.
create function public.ler_conversa(p_eu uuid, p_com uuid, p_antes bigint)
returns jsonb language sql stable set search_path = '' as $$
  select case when public.sao_amigos(p_eu, p_com) then jsonb_build_object(
    'mensagens', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'minha', de = p_eu, 'texto', texto, 'em', enviada_em) order by id)
      from (
        select m.* from public.mensagens m join public.conversas c on c.id = m.conversa
        where c.a = least(p_eu, p_com) and c.b = greatest(p_eu, p_com) and (p_antes is null or m.id < p_antes)
        order by m.id desc limit 50
      ) ultimas), '[]')) end;
$$;

-- Uma linha por amigo com quem há mensagens, da mais recente para a mais antiga.
create function public.listar_conversas(p_eu uuid)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'amigo', c.amigo, 'nome', p.nome, 'novas', n.novas,
    'ultima', jsonb_build_object('id', u.id, 'minha', u.de = p_eu, 'texto', u.texto, 'em', u.enviada_em)
  ) order by u.id desc), '[]')
  from (
    select id, case when a = p_eu then b else a end as amigo, case when a = p_eu then lida_a else lida_b end as lida
    from public.conversas where p_eu in (a, b)
  ) c
  join public.pessoas p on p.id = c.amigo
  cross join lateral (select * from public.mensagens where conversa = c.id order by id desc limit 1) u
  -- Acima de 99, o número exato não aparece na tela.
  cross join lateral (
    select count(*) as novas from (
      select from public.mensagens where conversa = c.id and id > c.lida and de <> p_eu limit 100) x) n
  where public.sao_amigos(p_eu, c.amigo);
$$;

create function public.marcar_lida(p_eu uuid, p_com uuid, p_ate bigint)
returns void language sql set search_path = '' as $$
  update public.conversas c set
    lida_a = case when a = p_eu then greatest(lida_a, ate) else lida_a end,
    lida_b = case when b = p_eu then greatest(lida_b, ate) else lida_b end
  from (
    select max(m.id) as ate from public.mensagens m join public.conversas d on d.id = m.conversa
    where d.a = least(p_eu, p_com) and d.b = greatest(p_eu, p_com) and m.id <= p_ate) lidas
  where c.a = least(p_eu, p_com) and c.b = greatest(p_eu, p_com) and ate is not null;
$$;

-- Só quem escreveu apaga. Devolve a outra pessoa da conversa, para avisá-la.
create function public.apagar_mensagem(p_eu uuid, p_id bigint)
returns uuid language sql set search_path = '' as $$
  with apagada as (delete from public.mensagens where id = p_id and de = p_eu returning conversa)
  select case when c.a = p_eu then c.b else c.a end from public.conversas c join apagada on apagada.conversa = c.id;
$$;

-- Um celular avisa só quem entrou nele por último.
create function public.registrar_aparelho(p_eu uuid, p_fid text)
returns void language sql set search_path = '' as $$
  insert into public.aparelhos (fid, pessoa) values (p_fid, p_eu)
  on conflict (fid) do update set pessoa = excluded.pessoa, visto_em = now();
  delete from public.aparelhos where pessoa = p_eu and fid not in (
    select fid from public.aparelhos where pessoa = p_eu order by visto_em desc limit 10);
$$;

create function public.listar_aparelhos(p_pessoa uuid)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(fid), '[]') from public.aparelhos where pessoa = p_pessoa;
$$;

-- O Firebase disse que o aplicativo saiu desse celular.
create function public.esquecer_aparelho(p_fid text)
returns void language sql set search_path = '' as $$
  delete from public.aparelhos where fid = p_fid;
$$;

-- Juntar contas traz as conversas da outra, como já fazia com os amigos.
create function public.juntar_conversas() returns trigger language plpgsql set search_path = '' as $$
declare
  v record;
  v_minha bigint;
begin
  update public.aparelhos set pessoa = new.pessoa where pessoa = old.pessoa;
  -- Só ao juntar um login muda de dono, e nessa hora a conta antiga ainda existe.
  for v in
    select id, case when a = old.pessoa then b else a end as com, case when a = old.pessoa then lida_a else lida_b end as lida,
      case when a = old.pessoa then lida_b else lida_a end as lida_com
    from public.conversas where old.pessoa in (a, b)
  loop
    -- As duas contas conversavam entre si, e agora são a mesma pessoa.
    continue when v.com = new.pessoa;
    insert into public.conversas (a, b) values (least(new.pessoa, v.com), greatest(new.pessoa, v.com))
    on conflict (a, b) do update set a = excluded.a returning id into v_minha;
    update public.mensagens set conversa = v_minha,
      de = case when de = old.pessoa then new.pessoa else de end where conversa = v.id;
    update public.conversas set
      lida_a = greatest(lida_a, case when a = new.pessoa then v.lida else v.lida_com end),
      lida_b = greatest(lida_b, case when b = new.pessoa then v.lida else v.lida_com end)
    where id = v_minha;
    delete from public.conversas where id = v.id;
  end loop;
  return null;
end $$;
create trigger juntar_conversas after update of pessoa on public.logins
for each row when (old.pessoa <> new.pessoa) execute function public.juntar_conversas();

revoke all on function
  public.sao_amigos(uuid, uuid),
  public.enviar_mensagem(uuid, uuid, text, uuid),
  public.ler_conversa(uuid, uuid, bigint),
  public.listar_conversas(uuid),
  public.marcar_lida(uuid, uuid, bigint),
  public.apagar_mensagem(uuid, bigint),
  public.registrar_aparelho(uuid, text),
  public.listar_aparelhos(uuid),
  public.esquecer_aparelho(text),
  public.juntar_conversas()
from public, anon, authenticated;
