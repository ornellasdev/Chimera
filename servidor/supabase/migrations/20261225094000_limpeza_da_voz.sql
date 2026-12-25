-- Pela API, o Supabase recusa um DELETE sem WHERE. Por isso a limpeza da voz falhava inteira no ar: quem ficava
-- na sala não era avisado de quem caiu, saiu do servidor ou desfez a amizade.
create or replace function public.limpar_voz()
returns jsonb language sql volatile set search_path = '' as $$
  with sumidos as (
    delete from public.na_voz where visto_em < now() - interval '150 seconds' returning sala
  ), avisar as (
    delete from public.salas_a_avisar where true returning sala
  )
  select coalesce(jsonb_agg(sala), '[]') from (select sala from sumidos union select sala from avisar) s;
$$;
