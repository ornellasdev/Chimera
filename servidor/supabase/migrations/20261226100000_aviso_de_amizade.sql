-- O servidor passa a saber quem avisar quando uma amizade muda. As funções antigas ficam, para a versão da
-- Edge Function que estiver no ar continuar funcionando.

-- `pessoa` é quem precisa saber agora. Repetir um pedido que já existe não avisa de novo.
create function public.convidar_amigo(p_eu uuid, p_codigo text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_para uuid;
  v_havia boolean;
  v_resultado text;
begin
  select id into v_para from public.pessoas where codigo = p_codigo;
  if v_para is null then return jsonb_build_object('resultado', 'desconhecido', 'pessoa', null); end if;
  -- A mesma trava de `pedir_amizade`, para dois pedidos ao mesmo tempo não avisarem duas vezes.
  perform public.travar_par(p_eu, v_para);
  v_havia := exists (select from public.amizades where de = p_eu and para = v_para);
  v_resultado := public.pedir_amizade(p_eu, p_codigo);
  return jsonb_build_object('resultado', v_resultado,
    'pessoa', case when v_resultado = 'aceito' or (v_resultado = 'enviado' and not v_havia) then v_para end);
end $$;

-- Falso se não havia amizade nem pedido entre os dois.
create function public.encerrar_amizade(p_eu uuid, p_id uuid)
returns boolean language plpgsql set search_path = '' as $$
begin
  delete from public.amizades where (de = p_eu and para = p_id) or (para = p_eu and de = p_id);
  return found;
end $$;

-- No Supabase, funções novas em `public` nascem abertas à internet.
revoke all on function public.convidar_amigo(uuid, text), public.encerrar_amizade(uuid, uuid) from public, anon, authenticated;
