-- Cabem 250 pessoas em cada servidor, em vez de 100. O resto da função é igual.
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
  if (select count(*) from public.membros where servidor = v_servidor.id) >= 250 then
    return jsonb_build_object('recusa', 'lotado');
  end if;
  insert into public.membros (servidor, pessoa, desde) values (v_servidor.id, p_eu, coalesce((
    select max(m.id) from public.mensagens_de_canal m join public.canais c on c.id = m.canal
    where c.servidor = v_servidor.id), 0));
  update public.links_de_convite set usado = true where servidor = v_servidor.id and para = p_eu;
  return jsonb_build_object('id', v_servidor.id, 'giro', v_servidor.giro);
end $$;
