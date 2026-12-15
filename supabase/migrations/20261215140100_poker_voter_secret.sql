-- Scrum Poker: oy kimliği artık gizli bir belirteçten türetilir.
--
-- Önceden istemci kendi oy kimliğini (voter) gönderiyordu ve aynı kimlik oy listesinde herkese
-- görünüyordu. Bu yüzden başkasının kimliğiyle poker_get_room çağırıp onun gizli oyunu açılmadan
-- görmek ya da onun yerine oy vermek mümkündü. Şimdi istemci yalnızca bu tarayıcıda duran gizli
-- belirteci gönderir; görünen kimlik onun SHA-256 özetinin ilk 32 hanesidir ve geri çevrilemez.
-- İstemci (plugins/scrum-poker/src/sha256.js) ve Node backend'i (server.js) aynı özeti hesaplar.

create function public.poker_voter_id(p_secret text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_secret ~ '^[A-Za-z0-9_-]{16,64}$'
      then left(encode(sha256(convert_to(p_secret, 'UTF8')), 'hex'), 32)
  end;
$$;

revoke execute on function public.poker_voter_id(text) from public, anon, authenticated;

-- Odanın tamamı; oda yoksa null. p_voter gizli belirteçtir: o kişinin kendi oyları açık gelir.
create or replace function public.poker_get_room(p_room uuid, p_voter text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.poker_rooms;
  v_voter text := public.poker_voter_id(p_voter);
begin
  update public.poker_rooms set last_active_at = now() where id = p_room returning * into v_room;
  if not found then
    return null;
  end if;
  return jsonb_build_object(
    'id', v_room.id,
    'title', v_room.title,
    'scale', v_room.scale,
    'currentTaskId', v_room.current_task_id,
    'tasks', coalesce(
      (select jsonb_agg(public.poker_task_json(t, v_voter) order by t.created_at, t.id)
         from public.poker_tasks t where t.room_id = p_room),
      '[]'::jsonb)
  );
end;
$$;

-- Oy verir ya da (p_value null ise) oyu geri çeker. p_voter gizli belirteçtir.
create or replace function public.poker_vote(p_room uuid, p_task uuid, p_voter text, p_name text, p_value text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.poker_rooms;
  v_task public.poker_tasks;
  v_voter text := public.poker_voter_id(p_voter);
  v_name text := left(coalesce(nullif(btrim(p_name), ''), 'İsimsiz'), 40);
begin
  update public.poker_rooms set last_active_at = now() where id = p_room returning * into v_room;
  if not found then
    raise exception 'room not found' using errcode = 'P0002';
  end if;
  if v_voter is null then
    raise exception 'voter required' using errcode = '22023';
  end if;
  v_task := public.poker_find_task(p_room, p_task);
  if v_room.current_task_id is distinct from p_task or v_task.status <> 'voting' then
    raise exception 'voting is closed' using errcode = '55000';
  end if;

  if p_value is null then
    delete from public.poker_votes where task_id = p_task and voter = v_voter;
  else
    if not (v_room.scale->'cards') ? btrim(p_value) then
      raise exception 'card not in scale' using errcode = '22023';
    end if;
    if (select count(*) from public.poker_votes where task_id = p_task) >= 100
       and not exists (select 1 from public.poker_votes where task_id = p_task and voter = v_voter) then
      raise exception 'too many voters' using errcode = '54000';
    end if;
    insert into public.poker_votes (task_id, voter, name, value)
    values (p_task, v_voter, v_name, btrim(p_value))
    on conflict (task_id, voter) do update set value = excluded.value, name = excluded.name;
  end if;

  perform public.poker_broadcast(p_room, 'voted', jsonb_build_object(
    'taskId', p_task, 'voter', v_voter, 'name', v_name, 'has', p_value is not null));
end;
$$;
