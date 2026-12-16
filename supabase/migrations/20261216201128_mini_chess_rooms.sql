-- Mini-chess uses the same private rooms, RLS and atomic version checks.
do $$
declare room_check record;
begin
  for room_check in
    select conname from pg_constraint
    where conrelid = 'public.twixt_rooms'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%kind%'
  loop
    execute format('alter table public.twixt_rooms drop constraint %I', room_check.conname);
  end loop;
end $$;
alter table public.twixt_rooms add constraint twixt_rooms_data_check
  check (jsonb_typeof(data) = 'object' and data ->> 'kind' in ('twixt', 'dots', 'mini-chess') and data ->> 'code' = code);
