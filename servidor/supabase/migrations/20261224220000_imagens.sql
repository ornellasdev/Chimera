-- Imagens e GIFs nas mensagens dos canais e das conversas. Os arquivos das imagens ficam no Storage, em um lugar
-- fechado: só o servidor do Kymera guarda, apaga e assina os endereços. Os GIFs continuam no KLIPY.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('imagens', 'imagens', false, 3145728, array['image/webp', 'image/gif'])
on conflict (id) do nothing;

alter table public.mensagens
  add imagens smallint not null default 0,
  add gif jsonb,
  drop constraint mensagens_texto_check,
  add constraint mensagens_conteudo check (length(texto) <= 2000 and (texto <> '' or imagens > 0 or gif is not null));
alter table public.mensagens_de_canal
  add imagens smallint not null default 0,
  add gif jsonb,
  drop constraint mensagens_de_canal_texto_check,
  add constraint mensagens_de_canal_conteudo check (length(texto) <= 2000 and (texto <> '' or imagens > 0 or gif is not null));

create table public.imagens (
  -- É também o nome do arquivo.
  id uuid primary key default gen_random_uuid(),
  de uuid not null references public.pessoas on delete cascade,
  -- Nulos até a mensagem sair.
  de_canal bigint references public.mensagens_de_canal on delete cascade,
  de_conversa bigint references public.mensagens on delete cascade,
  ordem smallint not null default 0,
  largura int not null check (largura between 1 and 16384),
  altura int not null check (altura between 1 and 16384),
  -- Com a cópia menor, que aparece na conversa.
  bytes int not null check (bytes > 0),
  tem_previa boolean not null,
  -- Os endereços assinados valem por alguns dias e servem a todos que leem a mensagem.
  links jsonb,
  vencem_em timestamptz,
  criada_em timestamptz not null default now(),
  check (num_nonnulls(de_canal, de_conversa) <= 1)
);
create index imagens_de on public.imagens (de, criada_em);
create index imagens_de_canal on public.imagens (de_canal) where de_canal is not null;
create index imagens_de_conversa on public.imagens (de_conversa) where de_conversa is not null;
create index imagens_soltas on public.imagens (criada_em) where de_canal is null and de_conversa is null;

-- Arquivos de imagens que já saíram do banco e ainda estão no Storage.
create table public.imagens_apagadas (
  id uuid primary key,
  tem_previa boolean not null,
  desde timestamptz not null default now()
);

alter table public.imagens enable row level security;
alter table public.imagens_apagadas enable row level security;
revoke all on public.imagens, public.imagens_apagadas from public, anon, authenticated;

-- Vale para qualquer caminho: a mensagem, o canal, o servidor ou a conta apagados.
create function public.lembrar_arquivo() returns trigger language plpgsql set search_path = '' as $$
begin
  insert into public.imagens_apagadas (id, tem_previa) values (old.id, old.tem_previa) on conflict do nothing;
  return null;
end $$;
create trigger lembrar_arquivo after delete on public.imagens
for each row execute function public.lembrar_arquivo();

-- Reserva o espaço antes de o arquivo subir. O plano grátis do Supabase guarda 1 GB, somando todos os projetos.
create function public.reservar_imagem(p_eu uuid, p_largura int, p_altura int, p_bytes int, p_tem_previa boolean)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_id uuid;
begin
  -- Dois envios ao mesmo tempo não passam do limite.
  perform pg_advisory_xact_lock(hashtextextended('imagens', 0));
  if (select count(*) from public.imagens where de = p_eu and criada_em > now() - interval '1 hour') >= 60 then
    return jsonb_build_object('recusa', 'limite_de_imagens');
  end if;
  if (select coalesce(sum(bytes), 0) from public.imagens where de = p_eu) + p_bytes > 50 * 1024 * 1024 then
    return jsonb_build_object('recusa', 'espaco');
  end if;
  if (select coalesce(sum(bytes), 0) from public.imagens) + p_bytes > 500 * 1024 * 1024 then
    return jsonb_build_object('recusa', 'cheio');
  end if;
  insert into public.imagens (de, largura, altura, bytes, tem_previa)
  values (p_eu, p_largura, p_altura, p_bytes, p_tem_previa) returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;

-- O arquivo não subiu.
create function public.soltar_imagem(p_eu uuid, p_id uuid)
returns void language sql set search_path = '' as $$
  delete from public.imagens where id = p_id and de = p_eu and de_canal is null and de_conversa is null;
$$;

-- Os arquivos que já podem sair do Storage, até 100 por vez. As imagens que ninguém enviou em uma hora também saem.
create function public.arquivos_para_apagar()
returns jsonb language plpgsql set search_path = '' as $$
begin
  delete from public.imagens where de_canal is null and de_conversa is null and criada_em < now() - interval '1 hour';
  return (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'tem_previa', tem_previa)), '[]')
    from (select * from public.imagens_apagadas order by desde limit 100) x);
end $$;

create function public.arquivos_apagados(p_ids uuid[])
returns void language sql set search_path = '' as $$
  delete from public.imagens_apagadas where id = any (p_ids);
$$;

-- Guarda os endereços novos: `[{id, links}]`.
create function public.guardar_links(p_links jsonb, p_vencem_em timestamptz)
returns void language sql set search_path = '' as $$
  update public.imagens i set links = l->'links', vencem_em = p_vencem_em
  from jsonb_array_elements(p_links) l where i.id = (l->>'id')::uuid;
$$;

-- As imagens e o GIF de uma mensagem. Sem os endereços, quando faltam menos de dois dias para eles vencerem.
create function public.ver_anexos(p_imagens smallint, p_gif jsonb, p_de_canal bigint, p_de_conversa bigint)
returns jsonb language sql stable set search_path = '' as $$
  select case when p_gif is null then '{}'::jsonb else jsonb_build_object('gif', p_gif) end
    || case when p_imagens = 0 then '{}'::jsonb else jsonb_build_object('imagens', (
      select coalesce(jsonb_agg(jsonb_build_object('id', id, 'largura', largura, 'altura', altura, 'tem_previa', tem_previa,
        'links', case when vencem_em > now() + interval '2 days' then links end) order by ordem), '[]')
      from public.imagens where de_canal = p_de_canal or de_conversa = p_de_conversa)) end;
$$;

-- Trava as imagens que vão em uma mensagem. Falso se alguma não existir mais, já tiver ido ou for de outra pessoa.
create function public.separar_imagens(p_eu uuid, p_imagens uuid[])
returns boolean language plpgsql set search_path = '' as $$
declare
  v_quantas int;
begin
  perform from public.imagens
  where id = any (p_imagens) and de = p_eu and de_canal is null and de_conversa is null for update;
  get diagnostics v_quantas = row_count;
  return v_quantas = cardinality(p_imagens);
end $$;

-- Como antes, e agora com imagens e GIF. Os valores padrão deixam a função que já está no ar continuar chamando.
drop function public.enviar_mensagem(uuid, uuid, text, uuid);
create function public.enviar_mensagem(p_eu uuid, p_para uuid, p_texto text, p_chave uuid,
  p_imagens uuid[] default '{}', p_gif jsonb default null)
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
  -- O mesmo envio pode ter chegado duas vezes ao mesmo tempo.
  select id into v_id from public.mensagens where de = p_eu and chave = p_chave;
  if v_id is not null then return jsonb_build_object('id', v_id); end if;
  if not public.separar_imagens(p_eu, p_imagens) then return jsonb_build_object('recusa', 'imagem'); end if;
  insert into public.mensagens (conversa, de, texto, chave, imagens, gif)
  values (v_conversa, p_eu, p_texto, p_chave, cardinality(p_imagens), p_gif) returning id into v_id;
  update public.imagens set de_conversa = v_id, ordem = array_position(p_imagens, id) where id = any (p_imagens);
  update public.conversas set
    lida_a = case when a = p_eu then greatest(lida_a, v_id) else lida_a end,
    lida_b = case when b = p_eu then greatest(lida_b, v_id) else lida_b end
  where id = v_conversa;
  return jsonb_build_object('id', v_id);
end $$;

drop function public.enviar_no_canal(uuid, bigint, text, uuid);
create function public.enviar_no_canal(p_eu uuid, p_canal bigint, p_texto text, p_chave uuid,
  p_imagens uuid[] default '{}', p_gif jsonb default null)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_servidor uuid;
  v_id bigint;
begin
  -- A trava faz os números das mensagens do canal aparecerem em ordem para quem lê.
  select servidor into v_servidor from public.canais
  where id = p_canal and public.papel_no_servidor(p_eu, servidor) is not null for update;
  if v_servidor is null then return jsonb_build_object('recusa', 'canal'); end if;
  select id into v_id from public.mensagens_de_canal where de = p_eu and chave = p_chave;
  if v_id is null then
    if (select count(*) from public.mensagens_de_canal
        where de = p_eu and enviada_em > now() - interval '1 minute') >= 60 then
      return jsonb_build_object('recusa', 'limite');
    end if;
    if not public.separar_imagens(p_eu, p_imagens) then return jsonb_build_object('recusa', 'imagem'); end if;
    insert into public.mensagens_de_canal (canal, de, texto, chave, imagens, gif)
    values (p_canal, p_eu, p_texto, p_chave, cardinality(p_imagens), p_gif)
    on conflict (de, chave) do update set chave = excluded.chave
    returning id into v_id;
    update public.imagens set de_canal = v_id, ordem = array_position(p_imagens, id) where id = any (p_imagens);
    insert into public.leituras (canal, pessoa, lida) values (p_canal, p_eu, v_id)
    on conflict (canal, pessoa) do update set lida = greatest(leituras.lida, excluded.lida);
  end if;
  return jsonb_build_object('id', v_id, 'servidor', v_servidor,
    'giro', (select giro from public.servidores where id = v_servidor));
end $$;

-- Como antes, e agora com os anexos.
create or replace function public.mensagem_de_canal(p_eu uuid, m public.mensagens_de_canal)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', m.id, 'minha', m.de = p_eu, 'texto', m.texto, 'em', m.enviada_em, 'fixada', m.fixada_em is not null,
    'autor', jsonb_build_object('id', p.id, 'nome', p.nome, 'avatar', p.avatar),
    'reacoes', public.ver_reacoes(p_eu, m.id, null)) || public.ver_anexos(m.imagens, m.gif, m.id, null)
  from public.pessoas p where p.id = m.de;
$$;

create or replace function public.ler_conversa(p_eu uuid, p_com uuid, p_antes bigint)
returns jsonb language sql stable set search_path = '' as $$
  select case when public.sao_amigos(p_eu, p_com) then jsonb_build_object(
    'mensagens', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'minha', de = p_eu, 'texto', texto, 'em', enviada_em,
        'reacoes', public.ver_reacoes(p_eu, null, id)) || public.ver_anexos(imagens, gif, null, id) order by id)
      from (
        select m.* from public.mensagens m join public.conversas c on c.id = m.conversa
        where c.a = least(p_eu, p_com) and c.b = greatest(p_eu, p_com) and (p_antes is null or m.id < p_antes)
        order by m.id desc limit 50
      ) ultimas), '[]')) end;
$$;

-- Como antes. O que a última mensagem leva vai só como `anexo`, porque a lista não mostra as imagens.
create or replace function public.listar_conversas(p_eu uuid)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'amigo', c.amigo, 'nome', p.nome, 'novas', n.novas,
    'ultima', jsonb_build_object('id', u.id, 'minha', u.de = p_eu, 'texto', u.texto, 'em', u.enviada_em)
      || case when u.imagens > 0 then '{"anexo": "imagem"}'::jsonb when u.gif is not null then '{"anexo": "gif"}' else '{}' end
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

-- Ao juntar contas, as imagens vão junto com as mensagens.
create function public.juntar_imagens() returns trigger language plpgsql set search_path = '' as $$
begin
  update public.imagens set de = new.pessoa where de = old.pessoa;
  return null;
end $$;
create trigger juntar_imagens after update of pessoa on public.logins
for each row when (old.pessoa <> new.pessoa) execute function public.juntar_imagens();

-- No Supabase, funções novas em `public` nascem abertas à internet.
revoke all on function
  public.lembrar_arquivo(),
  public.reservar_imagem(uuid, int, int, int, boolean),
  public.soltar_imagem(uuid, uuid),
  public.arquivos_para_apagar(),
  public.arquivos_apagados(uuid[]),
  public.guardar_links(jsonb, timestamptz),
  public.ver_anexos(smallint, jsonb, bigint, bigint),
  public.separar_imagens(uuid, uuid[]),
  public.enviar_mensagem(uuid, uuid, text, uuid, uuid[], jsonb),
  public.enviar_no_canal(uuid, bigint, text, uuid, uuid[], jsonb),
  public.juntar_imagens()
from public, anon, authenticated;
