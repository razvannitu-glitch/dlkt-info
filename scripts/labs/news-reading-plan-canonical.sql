create or replace function dlkt_info_private.history_canonical(p jsonb)
returns text language plpgsql immutable strict security invoker set search_path='' as $$
declare result text;
begin
 case jsonb_typeof(p)
 when 'object' then
  select '{'||coalesce(string_agg(to_jsonb(k)::text||':'||case when jsonb_typeof(v) in ('object','array') then dlkt_info_private.history_canonical(v) else v::text end,',' order by k collate "C"),'')||'}'
   into result from jsonb_each(p) as e(k,v);
 when 'array' then
  select '['||coalesce(string_agg(case when jsonb_typeof(v) in ('object','array') then dlkt_info_private.history_canonical(v) else v::text end,',' order by i),'')||']'
   into result from jsonb_array_elements(p) with ordinality as a(v,i);
 else result:=p::text;
 end case;
 return result;
end $$;
