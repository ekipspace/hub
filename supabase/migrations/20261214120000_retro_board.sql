-- Retro Board: odalar ve kartlar.
--
-- Erişim modeli: hub'da hesap yoktur, oda kimliği (uuid) "bilen girer" anahtarıdır.
-- Yayınlanabilir anahtar tarayıcıya gömülü olduğu için tablolara doğrudan erişim kapalıdır
-- (RLS açık, politika yok). Her şey aşağıdaki retro_* fonksiyonlarından geçer; onlar oda
-- kimliğini parametre alır, sınırları uygular ve değişikliği Realtime ile odaya yayınlar.

create table public.retro_rooms (
  id             uuid primary key default gen_random_uuid(),
  template_id    text not null,
  title          text not null,
  columns        jsonb not null,
  created_at     timestamptz not null default now(),
  last_active_at timestamptz not null default now()
);

create table public.retro_items (
  id         uuid primary key default gen_random_uuid(),
  room_id    uuid not null references public.retro_rooms (id) on delete cascade,
  col        text not null,
  text       text not null default '',
  done       boolean not null default false,
  author     text,
  gif        jsonb,
  created_at timestamptz not null default now()
);

create index retro_items_room_idx on public.retro_items (room_id, created_at);
create index retro_rooms_last_active_idx on public.retro_rooms (last_active_at);

alter table public.retro_rooms enable row level security;
alter table public.retro_items enable row level security;
revoke all on public.retro_rooms, public.retro_items from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Yardımcılar (istemciye açık değil)
-- ---------------------------------------------------------------------------

-- Bir kartın istemciye giden biçimi (Node backend'indeki item nesnesiyle aynı alanlar).
create function public.retro_item_json(i public.retro_items)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', i.id, 'col', i.col, 'text', i.text, 'done', i.done, 'author', i.author, 'gif', i.gif
  );
$$;

-- Odayı "kullanıldı" olarak işaretler; oda yoksa hata verir (istemci bunu "oda kapandı" sayar).
create function public.retro_touch(p_room uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  update public.retro_rooms set last_active_at = now() where id = p_room;
  if not found then
    raise exception 'room not found' using errcode = 'P0002';
  end if;
end;
$$;

-- Değişikliği odanın herkese açık Realtime kanalına yayınlar: konu "retro:<oda>".
-- Yayın veritabanından çıktığı için istemciler birbirinin mesajına değil, kayda güvenir.
create function public.retro_broadcast(p_room uuid, p_event text, p_payload jsonb)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform realtime.send(p_payload, p_event, 'retro:' || p_room::text, false);
end;
$$;

-- ---------------------------------------------------------------------------
-- İstemci API'si
-- ---------------------------------------------------------------------------

-- Yeni oda. Şablonlar istemcidedir (src/templates.js); burada yalnızca biçim denetlenir:
-- 2-5 kolon, her kolonda kısa bir anahtar, 40 karaktere kadar ad ve #rrggbb renk.
create function public.retro_create_room(p_template_id text, p_title text, p_columns jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_cols jsonb;
begin
  if p_columns is null or jsonb_typeof(p_columns) <> 'array'
     or jsonb_array_length(p_columns) not between 2 and 5 then
    raise exception 'columns must be an array of 2 to 5' using errcode = '22023';
  end if;

  select jsonb_agg(
           jsonb_build_object('key', c->>'key', 'label', btrim(c->>'label'), 'accent', c->>'accent')
           order by ord
         )
    into v_cols
    from jsonb_array_elements(p_columns) with ordinality as t(c, ord)
   where (c->>'key') ~ '^[a-z0-9_]{1,24}$'
     and char_length(btrim(coalesce(c->>'label', ''))) between 1 and 40
     and (c->>'accent') ~ '^#[0-9a-fA-F]{6}$';

  if v_cols is null or jsonb_array_length(v_cols) <> jsonb_array_length(p_columns)
     or (select count(distinct c->>'key') from jsonb_array_elements(v_cols) as c)
        <> jsonb_array_length(v_cols) then
    raise exception 'invalid column definition' using errcode = '22023';
  end if;

  insert into public.retro_rooms (template_id, title, columns)
  values (
    left(coalesce(nullif(btrim(p_template_id), ''), 'custom'), 40),
    left(coalesce(nullif(btrim(p_title), ''), 'Retro'), 120),
    v_cols
  )
  returning id into v_id;
  return v_id;
end;
$$;

-- Odanın tamamı; oda yoksa null.
create function public.retro_get_room(p_room uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.retro_rooms;
begin
  update public.retro_rooms set last_active_at = now() where id = p_room returning * into v_room;
  if not found then
    return null;
  end if;
  return jsonb_build_object(
    'id', v_room.id,
    'templateId', v_room.template_id,
    'title', v_room.title,
    'columns', v_room.columns,
    'items', coalesce(
      (select jsonb_agg(public.retro_item_json(i) order by i.created_at, i.id)
         from public.retro_items i where i.room_id = p_room),
      '[]'::jsonb)
  );
end;
$$;

-- Kart ekler. Metin 500 karakter, oda başına 500 kart; GIF yalnızca https adresi olabilir.
create function public.retro_add_item(p_room uuid, p_col text, p_text text, p_author text, p_gif jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_columns jsonb;
  v_text text := left(coalesce(p_text, ''), 500);
  v_gif jsonb;
  v_item public.retro_items;
begin
  select columns into v_columns from public.retro_rooms where id = p_room for update;
  if not found then
    raise exception 'room not found' using errcode = 'P0002';
  end if;
  if not exists (select 1 from jsonb_array_elements(v_columns) as c where c->>'key' = p_col) then
    raise exception 'unknown column' using errcode = '22023';
  end if;

  if p_gif is not null and jsonb_typeof(p_gif) = 'object'
     and (p_gif->>'url') ~ '^https://[^\s"<>]+$' and char_length(p_gif->>'url') <= 500 then
    v_gif := jsonb_build_object(
      'url', p_gif->>'url',
      'width', case when (p_gif->>'width') ~ '^\d{1,4}$' then (p_gif->>'width')::int else 200 end,
      'height', case when (p_gif->>'height') ~ '^\d{1,4}$' then (p_gif->>'height')::int else 200 end
    );
  end if;

  if btrim(v_text) = '' and v_gif is null then
    raise exception 'empty item' using errcode = '22023';
  end if;
  if (select count(*) from public.retro_items where room_id = p_room) >= 500 then
    raise exception 'room is full' using errcode = '54000';
  end if;

  insert into public.retro_items (room_id, col, text, author, gif)
  values (p_room, p_col, v_text, left(nullif(btrim(coalesce(p_author, '')), ''), 40), v_gif)
  returning * into v_item;

  update public.retro_rooms set last_active_at = now() where id = p_room;
  perform public.retro_broadcast(p_room, 'add', jsonb_build_object('item', public.retro_item_json(v_item)));
  return public.retro_item_json(v_item);
end;
$$;

-- Kartın metnini ve/veya "tamamlandı" işaretini değiştirir; null verilen alan değişmez.
create function public.retro_update_item(p_room uuid, p_id uuid, p_text text, p_done boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item public.retro_items;
begin
  perform public.retro_touch(p_room);
  update public.retro_items
     set text = coalesce(left(p_text, 500), text),
         done = coalesce(p_done, done)
   where id = p_id and room_id = p_room
  returning * into v_item;
  if not found then
    return; -- kart bu arada silinmiş: yapılacak bir şey yok
  end if;
  perform public.retro_broadcast(p_room, 'update',
    jsonb_build_object('id', v_item.id, 'text', v_item.text, 'done', v_item.done, 'col', v_item.col));
end;
$$;

create function public.retro_remove_gif(p_room uuid, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.retro_touch(p_room);
  update public.retro_items set gif = null where id = p_id and room_id = p_room;
  if found then
    perform public.retro_broadcast(p_room, 'gifRemoved', jsonb_build_object('id', p_id));
  end if;
end;
$$;

create function public.retro_delete_item(p_room uuid, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.retro_touch(p_room);
  delete from public.retro_items where id = p_id and room_id = p_room;
  -- Kart zaten yoksa da yayınla: silme mesajı tekrarlanabilir olmalı
  perform public.retro_broadcast(p_room, 'delete', jsonb_build_object('id', p_id));
end;
$$;

create function public.retro_set_title(p_room uuid, p_title text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text := left(coalesce(nullif(btrim(p_title), ''), 'Retro'), 120);
begin
  update public.retro_rooms set title = v_title, last_active_at = now() where id = p_room;
  if not found then
    raise exception 'room not found' using errcode = 'P0002';
  end if;
  perform public.retro_broadcast(p_room, 'title', jsonb_build_object('title', v_title));
end;
$$;

create function public.retro_clear(p_room uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.retro_touch(p_room);
  delete from public.retro_items where room_id = p_room;
  perform public.retro_broadcast(p_room, 'clear', '{}'::jsonb);
end;
$$;

-- Free planda proje bir hafta düşük etkinlikte duraklatılır. Günlük iş akışı
-- (.github/workflows/supabase-keepalive.yml) bu fonksiyonu çağırıp gerçek bir sorgu çalıştırır.
create function public.hub_ping()
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select jsonb_build_object('ok', true, 'at', now(), 'rooms', (select count(*) from public.retro_rooms));
$$;

-- Yetkiler: yardımcılar kapalı, API yalnızca execute ile açık.
revoke execute on function
  public.retro_item_json(public.retro_items),
  public.retro_touch(uuid),
  public.retro_broadcast(uuid, text, jsonb),
  public.retro_create_room(text, text, jsonb),
  public.retro_get_room(uuid),
  public.retro_add_item(uuid, text, text, text, jsonb),
  public.retro_update_item(uuid, uuid, text, boolean),
  public.retro_remove_gif(uuid, uuid),
  public.retro_delete_item(uuid, uuid),
  public.retro_set_title(uuid, text),
  public.retro_clear(uuid),
  public.hub_ping()
from public, anon, authenticated;

grant execute on function
  public.retro_create_room(text, text, jsonb),
  public.retro_get_room(uuid),
  public.retro_add_item(uuid, text, text, text, jsonb),
  public.retro_update_item(uuid, uuid, text, boolean),
  public.retro_remove_gif(uuid, uuid),
  public.retro_delete_item(uuid, uuid),
  public.retro_set_title(uuid, text),
  public.retro_clear(uuid),
  public.hub_ping()
to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Temizlik: 30 gündür dokunulmayan odalar her gece silinir (kartlar cascade ile gider).
-- ---------------------------------------------------------------------------
create extension if not exists pg_cron with schema pg_catalog;

select cron.schedule(
  'retro-board-cleanup',
  '17 3 * * *',
  $$delete from public.retro_rooms where last_active_at < now() - interval '30 days'$$
);
