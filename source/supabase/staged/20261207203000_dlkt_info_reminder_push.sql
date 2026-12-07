-- The pilot is inactive until an operator provisions one owner and a server capability hash.
create table dlkt_info_private.reminder_push_pilot (
  singleton boolean primary key default true check (singleton),
  owner_id uuid not null unique references auth.users(id) on delete cascade,
  key_hash text not null check (key_hash ~ '^[a-f0-9]{64}$'),
  enabled boolean not null default false
);
create table dlkt_info_private.reminder_push_devices (
  id uuid primary key,
  owner_id uuid not null references dlkt_info_private.reminder_push_pilot(owner_id) on delete cascade,
  endpoint_hash text not null unique check (endpoint_hash ~ '^[a-f0-9]{64}$'),
  binding_hash text not null check (binding_hash ~ '^[a-f0-9]{64}$'),
  sealed text not null check (length(sealed) between 60 and 6000 and sealed ~ '^[A-Za-z0-9_-]+$'),
  timezone text not null check (length(timezone) between 1 and 100),
  version uuid not null default gen_random_uuid(),
  enabled_at timestamptz not null default clock_timestamp()
);
create table dlkt_info_private.reminder_push_receipts (
  device_id uuid not null references dlkt_info_private.reminder_push_devices(id) on delete cascade,
  tag text not null check (tag ~ '^[a-f0-9]{32}$'),
  due_at timestamptz not null,
  device_version uuid not null,
  status text not null default 'reserved' check(status in ('reserved','accepted','expired','rejected','unknown')),
  primary key (device_id,tag)
);
alter table dlkt_info_private.reminder_push_pilot enable row level security;
alter table dlkt_info_private.reminder_push_devices enable row level security;
alter table dlkt_info_private.reminder_push_receipts enable row level security;
revoke all on dlkt_info_private.reminder_push_pilot, dlkt_info_private.reminder_push_devices,
  dlkt_info_private.reminder_push_receipts from public, anon, authenticated, service_role;

create function public.dlkt_info_reminder_push(p_op text, p_owner uuid, p_input jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  supplied text;
  pilot dlkt_info_private.reminder_push_pilot%rowtype;
  dev dlkt_info_private.reminder_push_devices%rowtype;
  device_id uuid;
  book jsonb;
  profile jsonb;
  due_time timestamptz;
  snapshot_hash text;
  affected integer;
begin
  supplied := coalesce(nullif(current_setting('request.headers', true),'')::jsonb->>'x-dlkt-reminder-push','');
  if supplied !~ '^[A-Za-z0-9_-]{43}$' then raise exception using errcode='42501',message='PUSH_DENIED'; end if;
  -- Serialize mutations/dispatch claims for this pilot (at most five devices).
  select * into pilot from dlkt_info_private.reminder_push_pilot where singleton for update;
  if not found or not pilot.enabled or pilot.owner_id <> p_owner or p_owner is null
    or pilot.key_hash <> encode(sha256(convert_to(supplied,'UTF8')),'hex') then
    raise exception using errcode='42501',message='PUSH_DENIED';
  end if;
  if jsonb_typeof(p_input) is distinct from 'object' or octet_length(p_input::text)>6600 then
    raise exception using errcode='22023',message='PUSH_INPUT_INVALID';
  end if;

  if p_op in ('status','subscribe','revoke') then
    if auth.uid() is distinct from p_owner then raise exception using errcode='42501',message='PUSH_OWNER_DENIED'; end if;
    device_id := (p_input->>'id')::uuid;
    select * into dev from dlkt_info_private.reminder_push_devices d where d.id=device_id and d.owner_id=p_owner;
    if p_op='status' then return to_jsonb(dev.id is not null); end if;
    if device_id is null then raise exception using errcode='22023',message='PUSH_DEVICE_INVALID'; end if;
    if p_op='revoke' then
      delete from dlkt_info_private.reminder_push_devices d where d.owner_id=p_owner and d.id=device_id;
      return 'false';
    end if;
    if dev.id is null and (select count(*) from dlkt_info_private.reminder_push_devices d where d.owner_id=p_owner and d.endpoint_hash<>p_input->>'hash')>=5 then
      raise exception using errcode='23514',message='PUSH_DEVICE_LIMIT';
    end if;
    -- Re-enrolment after clearing browser storage never delivers twice to the same destination.
    delete from dlkt_info_private.reminder_push_devices d where d.owner_id=p_owner and d.id<>device_id and d.endpoint_hash=p_input->>'hash';
    insert into dlkt_info_private.reminder_push_devices as d(id,owner_id,endpoint_hash,binding_hash,sealed,timezone)
      values (device_id,p_owner,p_input->>'hash',p_input->>'binding',p_input->>'sealed',p_input->>'timezone')
      on conflict (id) do update set endpoint_hash=excluded.endpoint_hash,binding_hash=excluded.binding_hash,sealed=excluded.sealed,timezone=excluded.timezone,
        version=case when d.binding_hash=excluded.binding_hash and d.endpoint_hash=excluded.endpoint_hash and d.timezone=excluded.timezone then d.version else gen_random_uuid() end,
        enabled_at=case when d.binding_hash=excluded.binding_hash and d.endpoint_hash=excluded.endpoint_hash then d.enabled_at else clock_timestamp() end
      where d.owner_id=excluded.owner_id;
    if not found then raise exception using errcode='42501',message='PUSH_DEVICE_DENIED'; end if;
    return 'true';
  end if;

  if auth.uid() is not null then raise exception using errcode='42501',message='PUSH_WORKER_DENIED'; end if;
  if p_op='snapshot' then
    delete from dlkt_info_private.reminder_push_receipts where due_at<clock_timestamp()-interval '24 hours';
    if not exists(select 1 from dlkt_info_private.reminder_push_devices where owner_id=p_owner) then return 'null'; end if;
  end if;
  if p_op in ('snapshot','reserve') then
    select state into book from public.dlkt_info_user_memory
      where owner_id=p_owner and memory_key='wallet-reminders-v1' and memory_type='preference' for share;
    if book is null then return 'null'; end if;
    select state into profile from public.dlkt_info_user_memory
      where owner_id=p_owner and memory_key='wallet-profile-v1' and memory_type='preference' for share;
    snapshot_hash:=encode(sha256(convert_to(book::text||'|'||coalesce((profile->'value'->'timezone')::text,''),'UTF8')),'hex');
    if p_op='snapshot' then
      return jsonb_build_object('book',book->'value','revision',book->>'revision','updatedAt',book->>'updatedAt','hash',snapshot_hash,
        'profileRevision',profile->>'revision','timezone',profile->'value'->>'timezone',
        'devices',(select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'version',d.version,'since',d.enabled_at,'timezone',d.timezone)),'[]') from dlkt_info_private.reminder_push_devices d where d.owner_id=p_owner));
    end if;
    due_time := (p_input->>'at')::timestamptz;
    if due_time is null or not isfinite(due_time) or due_time>clock_timestamp() or due_time<clock_timestamp()-interval '90 seconds'
       or snapshot_hash is distinct from (p_input->>'hash') or due_time < (book->>'updatedAt')::timestamptz
       or (book->>'revision') is distinct from (p_input->>'revision') or (profile->>'revision') is distinct from (p_input->>'profileRevision') then return 'null'; end if;
    select * into dev from dlkt_info_private.reminder_push_devices d where d.id=(p_input->>'id')::uuid and d.owner_id=p_owner
      and d.version=(p_input->>'version')::uuid and d.enabled_at<=due_time;
    if not found then return 'null'; end if;
    insert into dlkt_info_private.reminder_push_receipts(device_id,tag,due_at,device_version)
      values(dev.id,p_input->>'tag',due_time,dev.version) on conflict do nothing;
    if not found then return 'null'; end if;
    return to_jsonb(dev.sealed);
  end if;
  if p_op='finish' then
    update dlkt_info_private.reminder_push_receipts r set status=p_input->>'status'
      where r.device_id=(p_input->>'id')::uuid and r.tag=p_input->>'tag' and r.device_version=(p_input->>'version')::uuid
      and r.status='reserved' and (p_input->>'status') in ('accepted','expired','rejected','unknown');
    get diagnostics affected=row_count;
    if affected=1 and p_input->>'status'='expired' then
      delete from dlkt_info_private.reminder_push_devices d where d.owner_id=p_owner
        and d.id=(p_input->>'id')::uuid and d.version=(p_input->>'version')::uuid;
    end if;
    return to_jsonb(affected=1);
  end if;
  raise exception using errcode='22023',message='PUSH_OPERATION_INVALID';
end $$;
revoke all on function public.dlkt_info_reminder_push(text,uuid,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.dlkt_info_reminder_push(text,uuid,jsonb) to anon, authenticated;
