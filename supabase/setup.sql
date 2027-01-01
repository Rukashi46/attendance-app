-- CR Attendance sync. Run this once in Supabase: SQL Editor > New query > Run.
--
-- The tables cannot be read or written directly with the app's public key.
-- Everything goes through the functions below, which require the Room Key,
-- and require the CR PIN for anything other than marking attendance.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.cr_rooms (
  room_key     text primary key,
  pin_hash     text not null,
  doc          jsonb not null,
  rev          bigint not null default 1,
  failed_pins  int not null default 0,
  locked_until timestamptz,
  updated_at   timestamptz not null default now()
);
alter table public.cr_rooms enable row level security;
revoke all on public.cr_rooms from anon, authenticated;

-- Checks the CR PIN. Five wrong tries block further tries for 15 minutes.
create or replace function public.cr_pin_ok(p_key text, p_pin text)
returns boolean language plpgsql security definer set search_path = public, extensions as $$
declare r public.cr_rooms;
begin
  select * into r from cr_rooms where room_key = p_key for update;
  if not found or (r.locked_until is not null and r.locked_until > now()) then
    return false;
  end if;
  if r.pin_hash = crypt(p_pin, r.pin_hash) then
    update cr_rooms set failed_pins = 0, locked_until = null where room_key = p_key;
    return true;
  end if;
  update cr_rooms set
    failed_pins  = case when failed_pins >= 4 then 0 else failed_pins + 1 end,
    locked_until = case when failed_pins >= 4 then now() + interval '15 minutes' end
  where room_key = p_key;
  return false;
end $$;

-- True if the only differences are new or changed marks in unlocked periods
create or replace function public.cr_only_marks(old_doc jsonb, new_doc jsonb)
returns boolean language sql immutable as $$
  select
    (old_doc - 'semesters') = (new_doc - 'semesters')
    and (select jsonb_agg(s - 'attendance' order by n) from jsonb_array_elements(old_doc->'semesters') with ordinality t(s, n))
      = (select jsonb_agg(s - 'attendance' order by n) from jsonb_array_elements(new_doc->'semesters') with ordinality t(s, n))
    and not exists (
      select 1
      from (select s->>'id' sem, a->>'key' k, a rec
              from jsonb_array_elements(old_doc->'semesters') s, jsonb_array_elements(s->'attendance') a) o
      left join (select s->>'id' sem, a->>'key' k, a rec
              from jsonb_array_elements(new_doc->'semesters') s, jsonb_array_elements(s->'attendance') a) n
        using (sem, k)
      where n.rec is null                                           -- a mark was removed
         or (o.rec->'locked' = 'true'::jsonb and n.rec <> o.rec)    -- a locked mark was changed
    )
$$;

create or replace function public.cr_create(p_key text, p_pin text, p_doc jsonb)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  if length(p_key) < 8 then return jsonb_build_object('error', 'Room Key needs at least 8 characters.'); end if;
  if length(p_pin) < 6 then return jsonb_build_object('error', 'CR PIN needs at least 6 characters.'); end if;
  insert into cr_rooms (room_key, pin_hash, doc) values (p_key, crypt(p_pin, gen_salt('bf')), p_doc)
  on conflict (room_key) do nothing;
  if not found then return jsonb_build_object('error', 'That Room Key is already taken.'); end if;
  return jsonb_build_object('rev', 1);
end $$;

-- Sends the class data only if it changed since p_rev
create or replace function public.cr_pull(p_key text, p_rev bigint default 0)
returns jsonb language sql security definer set search_path = public as $$
  select jsonb_build_object('rev', rev, 'doc', case when rev = p_rev then null else doc end)
  from cr_rooms where room_key = p_key
$$;

create or replace function public.cr_push(p_key text, p_rev bigint, p_doc jsonb, p_pin text default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare r public.cr_rooms;
begin
  select * into r from cr_rooms where room_key = p_key for update;
  if not found then return jsonb_build_object('error', 'Class not found.'); end if;
  if r.rev <> p_rev then return jsonb_build_object('conflict', true); end if;
  if p_pin is not null then
    if not cr_pin_ok(p_key, p_pin) then return jsonb_build_object('error', 'Wrong CR PIN.'); end if;
  elsif not cr_only_marks(r.doc, p_doc) then
    return jsonb_build_object('error', 'Only the CR can make that change.');
  end if;
  update cr_rooms set doc = p_doc, rev = rev + 1, updated_at = now() where room_key = p_key;
  return jsonb_build_object('rev', r.rev + 1);
end $$;

revoke all on function public.cr_pin_ok(text, text) from public;
grant execute on function public.cr_pin_ok(text, text) to anon;
grant execute on function public.cr_create(text, text, jsonb) to anon;
grant execute on function public.cr_pull(text, bigint) to anon;
grant execute on function public.cr_push(text, bigint, jsonb, text) to anon;

-- After every device has moved to the new app, remove the old open table:
-- drop table public.sync_data;
