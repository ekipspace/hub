-- Scrum Poker: odalar, tasklar ve oylar.
--
-- Erişim modeli Retro Board ile aynıdır: hesap yok, oda kimliği (uuid) "bilen girer" anahtarıdır.
-- Tablolara doğrudan erişim kapalıdır (RLS açık, politika yok); her şey poker_* fonksiyonlarından
-- geçer. Odayı açan kişiye ayrıca bir yönetici anahtarı verilir: task eklemek, oylamayı başlatmak,
-- kartları açmak ve sonucu kaydetmek bu anahtarı ister. Oy vermek istemez.
--
-- Oylar açılana kadar değerleri hiçbir yayında ve okumada yer almaz: herkes kimin oy verdiğini
-- görür, ne verdiğini görmez. Kişi yalnızca kendi oyunu geri okuyabilir.
-- Node backend'i (plugins/scrum-poker/server.js) aynı kuralları ve mesaj biçimini kullanır.

create table public.poker_rooms (
  id              uuid primary key default gen_random_uuid(),
  title           text not null,
  scale           jsonb not null,
  owner_key       text not null,
  current_task_id uuid,
  created_at      timestamptz not null default now(),
  last_active_at  timestamptz not null default now()
);

create table public.poker_tasks (
  id          uuid primary key default gen_random_uuid(),
  room_id     uuid not null references public.poker_rooms (id) on delete cascade,
  title       text not null,
  description text not null default '',
  link        text not null default '',
  status      text not null default 'pending' check (status in ('pending', 'voting', 'revealed', 'done')),
  estimate    text,
  created_at  timestamptz not null default clock_timestamp()
);

create table public.poker_votes (
  task_id    uuid not null references public.poker_tasks (id) on delete cascade,
  voter      text not null,
  name       text not null,
  value      text not null,
  created_at timestamptz not null default clock_timestamp(),
  primary key (task_id, voter)
);

create index poker_tasks_room_idx on public.poker_tasks (room_id, created_at);
create index poker_rooms_last_active_idx on public.poker_rooms (last_active_at);

alter table public.poker_rooms enable row level security;
alter table public.poker_tasks enable row level security;
alter table public.poker_votes enable row level security;
revoke all on public.poker_rooms, public.poker_tasks, public.poker_votes from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Yardımcılar (istemciye açık değil)
-- ---------------------------------------------------------------------------

-- Task'ın istemciye giden biçimi. Oylar açılmadıysa değerler gizlenir; p_voter'ın kendi oyu açıktır.
create function public.poker_task_json(t public.poker_tasks, p_voter text default null)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', t.id, 'title', t.title, 'description', t.description, 'link', t.link,
    'status', t.status, 'estimate', t.estimate,
    'votes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'voter', v.voter,
               'name', v.name,
               'value', case when t.status in ('revealed', 'done') or v.voter = p_voter then v.value end
             ) order by v.created_at)
        from public.poker_votes v where v.task_id = t.id), '[]'::jsonb)
  );
$$;

-- Yönetici anahtarını doğrular ve odayı "kullanıldı" işaretler. Oda yoksa P0002, anahtar
-- yanlışsa 42501 (istemci ikisini ayrı mesajla gösterir).
create function public.poker_owner(p_room uuid, p_key text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_key text;
begin
  update public.poker_rooms set last_active_at = now() where id = p_room returning owner_key into v_key;
  if not found then
    raise exception 'room not found' using errcode = 'P0002';
  end if;
  if p_key is null or v_key <> p_key then
    raise exception 'owner key required' using errcode = '42501';
  end if;
end;
$$;

create function public.poker_find_task(p_room uuid, p_id uuid)
returns public.poker_tasks
language plpgsql
set search_path = ''
as $$
declare
  v_task public.poker_tasks;
begin
  select * into v_task from public.poker_tasks where id = p_id and room_id = p_room for update;
  if not found then
    raise exception 'task not found' using errcode = 'P0002', hint = 'task';
  end if;
  return v_task;
end;
$$;

-- Değişikliği odanın herkese açık Realtime kanalına yayınlar: konu "poker:<oda>".
create function public.poker_broadcast(p_room uuid, p_event text, p_payload jsonb)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform realtime.send(p_payload, p_event, 'poker:' || p_room::text, false);
end;
$$;

create function public.poker_clean_link(p_link text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when left(btrim(coalesce(p_link, '')), 500) ~* '^https?://\S+$'
              then left(btrim(p_link), 500) else '' end;
$$;

-- ---------------------------------------------------------------------------
-- İstemci API'si
-- ---------------------------------------------------------------------------

-- Yeni oda. Desteler istemcidedir (src/scales.js); burada yalnızca biçim denetlenir:
-- 2-20 kart, her biri 1-6 karakter, tekrarsız. Dönüş: { id, ownerKey }.
create function public.poker_create_room(p_title text, p_scale jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cards jsonb;
  v_id uuid;
  v_key text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if p_scale is null or jsonb_typeof(p_scale) <> 'object' or jsonb_typeof(p_scale->'cards') <> 'array'
     or jsonb_array_length(p_scale->'cards') not between 2 and 20 then
    raise exception 'scale must have 2 to 20 cards' using errcode = '22023';
  end if;

  select jsonb_agg(btrim(c) order by ord) into v_cards
    from jsonb_array_elements_text(p_scale->'cards') with ordinality as t(c, ord)
   where char_length(btrim(c)) between 1 and 6;

  if v_cards is null or jsonb_array_length(v_cards) <> jsonb_array_length(p_scale->'cards')
     or (select count(distinct c) from jsonb_array_elements_text(v_cards) as c) <> jsonb_array_length(v_cards) then
    raise exception 'invalid cards' using errcode = '22023';
  end if;

  insert into public.poker_rooms (title, scale, owner_key)
  values (
    left(coalesce(nullif(btrim(p_title), ''), 'Planlama'), 120),
    jsonb_build_object(
      'id', left(coalesce(nullif(btrim(p_scale->>'id'), ''), 'custom'), 24),
      'name', left(coalesce(nullif(btrim(p_scale->>'name'), ''), 'Özel'), 40),
      'cards', v_cards
    ),
    v_key
  )
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'ownerKey', v_key);
end;
$$;

-- Odanın tamamı; oda yoksa null. p_voter verilirse o kişinin kendi oyları açık gelir.
create function public.poker_get_room(p_room uuid, p_voter text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.poker_rooms;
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
      (select jsonb_agg(public.poker_task_json(t, p_voter) order by t.created_at, t.id)
         from public.poker_tasks t where t.room_id = p_room),
      '[]'::jsonb)
  );
end;
$$;

create function public.poker_set_title(p_room uuid, p_key text, p_title text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text := left(coalesce(nullif(btrim(p_title), ''), 'Planlama'), 120);
begin
  perform public.poker_owner(p_room, p_key);
  update public.poker_rooms set title = v_title where id = p_room;
  perform public.poker_broadcast(p_room, 'title', jsonb_build_object('title', v_title));
end;
$$;

-- Bir ya da birden çok task ekler (toplu ekleme: en çok 50). Oda başına 200 task.
-- p_tasks: [{ title, description, link }]. Dönüş: eklenen tasklar.
create function public.poker_add_tasks(p_room uuid, p_key text, p_tasks jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_added jsonb := '[]'::jsonb;
  v_task public.poker_tasks;
  v_raw jsonb;
  v_title text;
begin
  perform public.poker_owner(p_room, p_key);
  perform 1 from public.poker_rooms where id = p_room for update;
  if p_tasks is null or jsonb_typeof(p_tasks) <> 'array' then
    raise exception 'tasks must be an array' using errcode = '22023';
  end if;

  for v_raw in select value from jsonb_array_elements(p_tasks) with ordinality as t(value, ord) order by ord limit 50 loop
    v_title := left(btrim(coalesce(v_raw->>'title', '')), 200);
    continue when v_title = '';
    if (select count(*) from public.poker_tasks where room_id = p_room) >= 200 then
      raise exception 'room is full' using errcode = '54000';
    end if;
    insert into public.poker_tasks (room_id, title, description, link)
    values (
      p_room,
      v_title,
      left(btrim(coalesce(v_raw->>'description', '')), 2000),
      public.poker_clean_link(v_raw->>'link')
    )
    returning * into v_task;
    v_added := v_added || jsonb_build_array(public.poker_task_json(v_task));
  end loop;

  if jsonb_array_length(v_added) = 0 then
    raise exception 'empty task title' using errcode = '22023';
  end if;
  perform public.poker_broadcast(p_room, 'tasks', jsonb_build_object('tasks', v_added));
  return v_added;
end;
$$;

create function public.poker_update_task(p_room uuid, p_key text, p_id uuid, p_title text, p_description text, p_link text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.poker_tasks;
  v_title text := left(btrim(coalesce(p_title, '')), 200);
begin
  perform public.poker_owner(p_room, p_key);
  if v_title = '' then
    raise exception 'empty task title' using errcode = '22023';
  end if;
  perform public.poker_find_task(p_room, p_id);
  update public.poker_tasks
     set title = v_title,
         description = left(btrim(coalesce(p_description, '')), 2000),
         link = public.poker_clean_link(p_link)
   where id = p_id
  returning * into v_task;
  perform public.poker_broadcast(p_room, 'task', jsonb_build_object('task', public.poker_task_json(v_task)));
end;
$$;

create function public.poker_delete_task(p_room uuid, p_key text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.poker_owner(p_room, p_key);
  delete from public.poker_tasks where id = p_id and room_id = p_room;
  -- Task zaten yoksa da yayınla: silme mesajı tekrarlanabilir olmalı
  perform public.poker_broadcast(p_room, 'taskDeleted', jsonb_build_object('id', p_id));
  update public.poker_rooms set current_task_id = null where id = p_room and current_task_id = p_id;
  if found then
    perform public.poker_broadcast(p_room, 'current', jsonb_build_object('taskId', null));
  end if;
end;
$$;

-- Task'ı masaya getirir; henüz oylanmamışsa oylamayı açar.
create function public.poker_start(p_room uuid, p_key text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.poker_tasks;
begin
  perform public.poker_owner(p_room, p_key);
  perform public.poker_find_task(p_room, p_id);
  update public.poker_tasks set status = 'voting' where id = p_id and status = 'pending';
  select * into v_task from public.poker_tasks where id = p_id;
  update public.poker_rooms set current_task_id = p_id where id = p_room;
  perform public.poker_broadcast(p_room, 'task', jsonb_build_object('task', public.poker_task_json(v_task)));
  perform public.poker_broadcast(p_room, 'current', jsonb_build_object('taskId', p_id));
end;
$$;

-- Oy verir ya da (p_value null ise) oyu geri çeker. Yalnızca masadaki, oylaması açık task için;
-- kart odanın destesinde olmalı. Yayın yalnızca "oy verdi/vermedi" bilgisini taşır.
create function public.poker_vote(p_room uuid, p_task uuid, p_voter text, p_name text, p_value text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.poker_rooms;
  v_task public.poker_tasks;
  v_voter text := left(btrim(coalesce(p_voter, '')), 64);
  v_name text := left(coalesce(nullif(btrim(p_name), ''), 'İsimsiz'), 40);
begin
  update public.poker_rooms set last_active_at = now() where id = p_room returning * into v_room;
  if not found then
    raise exception 'room not found' using errcode = 'P0002';
  end if;
  if v_voter = '' then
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

-- Kartları açar: oylar artık herkese görünür.
create function public.poker_reveal(p_room uuid, p_key text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.poker_tasks;
begin
  perform public.poker_owner(p_room, p_key);
  perform public.poker_find_task(p_room, p_id);
  update public.poker_tasks set status = 'revealed' where id = p_id and status = 'voting'
  returning * into v_task;
  if found then
    perform public.poker_broadcast(p_room, 'task', jsonb_build_object('task', public.poker_task_json(v_task)));
  end if;
end;
$$;

-- Oyları siler ve oylamayı baştan açar; task masaya gelir.
create function public.poker_revote(p_room uuid, p_key text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.poker_tasks;
begin
  perform public.poker_owner(p_room, p_key);
  perform public.poker_find_task(p_room, p_id);
  delete from public.poker_votes where task_id = p_id;
  update public.poker_tasks set status = 'voting', estimate = null where id = p_id returning * into v_task;
  update public.poker_rooms set current_task_id = p_id where id = p_room;
  perform public.poker_broadcast(p_room, 'task', jsonb_build_object('task', public.poker_task_json(v_task)));
  perform public.poker_broadcast(p_room, 'current', jsonb_build_object('taskId', p_id));
end;
$$;

-- Sonucu kaydeder (en çok 10 karakter; desteden bir kart ya da serbest değer).
create function public.poker_finalize(p_room uuid, p_key text, p_id uuid, p_estimate text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.poker_tasks;
  v_estimate text := left(btrim(coalesce(p_estimate, '')), 10);
begin
  perform public.poker_owner(p_room, p_key);
  if v_estimate = '' then
    raise exception 'estimate required' using errcode = '22023';
  end if;
  perform public.poker_find_task(p_room, p_id);
  update public.poker_tasks set status = 'done', estimate = v_estimate where id = p_id returning * into v_task;
  perform public.poker_broadcast(p_room, 'task', jsonb_build_object('task', public.poker_task_json(v_task)));
end;
$$;

-- Yetkiler: yardımcılar kapalı, API yalnızca execute ile açık.
revoke execute on function
  public.poker_task_json(public.poker_tasks, text),
  public.poker_owner(uuid, text),
  public.poker_find_task(uuid, uuid),
  public.poker_broadcast(uuid, text, jsonb),
  public.poker_clean_link(text),
  public.poker_create_room(text, jsonb),
  public.poker_get_room(uuid, text),
  public.poker_set_title(uuid, text, text),
  public.poker_add_tasks(uuid, text, jsonb),
  public.poker_update_task(uuid, text, uuid, text, text, text),
  public.poker_delete_task(uuid, text, uuid),
  public.poker_start(uuid, text, uuid),
  public.poker_vote(uuid, uuid, text, text, text),
  public.poker_reveal(uuid, text, uuid),
  public.poker_revote(uuid, text, uuid),
  public.poker_finalize(uuid, text, uuid, text)
from public, anon, authenticated;

grant execute on function
  public.poker_create_room(text, jsonb),
  public.poker_get_room(uuid, text),
  public.poker_set_title(uuid, text, text),
  public.poker_add_tasks(uuid, text, jsonb),
  public.poker_update_task(uuid, text, uuid, text, text, text),
  public.poker_delete_task(uuid, text, uuid),
  public.poker_start(uuid, text, uuid),
  public.poker_vote(uuid, uuid, text, text, text),
  public.poker_reveal(uuid, text, uuid),
  public.poker_revote(uuid, text, uuid),
  public.poker_finalize(uuid, text, uuid, text)
to anon, authenticated;

-- Temizlik: 30 gündür dokunulmayan odalar her gece silinir (tasklar ve oylar cascade ile gider).
select cron.schedule(
  'scrum-poker-cleanup',
  '23 3 * * *',
  $$delete from public.poker_rooms where last_active_at < now() - interval '30 days'$$
);
