-- Retro Board: retro yöneticisi ve kart sahipliği.
--
-- Hub'da hesap yok; yetki iki gizli anahtarla verilir ve ikisi de istemciye hiç geri dönmez:
--   owner_key   odayı açan tarayıcıya verilir (Scrum Poker'deki gibi). Başlığı ve açıklamayı
--               değiştirmek, board'u temizlemek ve herhangi bir kartı silmek/düzenlemek bunu ister.
--   author_key  kartı yazan tarayıcının odaya özel belirteci (çay ve 👍 oylarındaki belirteçle aynı).
--               Kişi kendi kartını düzenleyebilir, silebilir, GIF'ini kaldırabilir.
-- Kart eklemek, 👍 / 👎 ve çay yoklaması herkese açık kalır.
--
-- Bu migration'dan önce açılmış odaların yöneticisi yoktur: odadaki ilk kişi retro_claim_room ile
-- yöneticiliği alabilir (bir kez). O odalardaki eski kartların yazarı bilinmez, onları yalnızca
-- yönetici düzenler ya da siler.

alter table public.retro_rooms add column owner_key text;
alter table public.retro_items add column author_key text;

-- Eski imzalar kaldırılır: anahtarsız yönetici çağrısı artık hiçbir yoldan yapılamasın.
drop function public.retro_create_room(text, text, jsonb);
drop function public.retro_get_room(uuid);
drop function public.retro_add_item(uuid, text, text, text, jsonb);
drop function public.retro_update_item(uuid, uuid, text, boolean);
drop function public.retro_remove_gif(uuid, uuid);
drop function public.retro_delete_item(uuid, uuid);
drop function public.retro_set_title(uuid, text);
drop function public.retro_set_description(uuid, text);
drop function public.retro_clear(uuid);

-- ---------------------------------------------------------------------------
-- Yardımcılar (istemciye açık değil)
-- ---------------------------------------------------------------------------

create function public.retro_new_key()
returns text
language sql
volatile
set search_path = ''
as $$
  select replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
$$;

-- Yönetici anahtarını doğrular ve odayı "kullanıldı" işaretler. Oda yoksa P0002, anahtar
-- yanlışsa ya da odanın yöneticisi yoksa 42501.
create function public.retro_owner(p_room uuid, p_key text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_key text;
begin
  update public.retro_rooms set last_active_at = now() where id = p_room returning owner_key into v_key;
  if not found then
    raise exception 'room not found' using errcode = 'P0002';
  end if;
  if v_key is null or p_key is null or v_key <> p_key then
    raise exception 'owner key required' using errcode = '42501';
  end if;
end;
$$;

-- Kartı kilitleyip döndürür; kart yoksa null. Kartın yazarı ya da yönetici değilse 42501.
create function public.retro_own_item(p_room uuid, p_key text, p_author text, p_id uuid)
returns public.retro_items
language plpgsql
set search_path = ''
as $$
declare
  v_room_key text;
  v_item public.retro_items;
begin
  update public.retro_rooms set last_active_at = now() where id = p_room returning owner_key into v_room_key;
  if not found then
    raise exception 'room not found' using errcode = 'P0002';
  end if;
  select * into v_item from public.retro_items where id = p_id and room_id = p_room for update;
  if not found then
    return null;
  end if;
  if (v_room_key is not null and p_key is not null and v_room_key = p_key)
     or (v_item.author_key is not null and p_author is not null and v_item.author_key = p_author) then
    return v_item;
  end if;
  raise exception 'only the author or the retro owner can change this card' using errcode = '42501';
end;
$$;

-- ---------------------------------------------------------------------------
-- İstemci API'si
-- ---------------------------------------------------------------------------

-- Yeni oda. Dönüş: { id, ownerKey }. Anahtar yalnızca burada, odayı açana bir kez döner.
create function public.retro_create_room(p_template_id text, p_title text, p_columns jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_cols jsonb;
  v_key text := public.retro_new_key();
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

  insert into public.retro_rooms (template_id, title, columns, owner_key)
  values (
    left(coalesce(nullif(btrim(p_template_id), ''), 'custom'), 40),
    left(coalesce(nullif(btrim(p_title), ''), 'Retro'), 120),
    v_cols,
    v_key
  )
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'ownerKey', v_key);
end;
$$;

-- Odanın tamamı; oda yoksa null. p_key yöneticinin anahtarıysa isOwner true döner; p_author
-- verilirse o tarayıcının yazdığı kartlarda mine true olur. Anahtarların kendisi hiç dönmez.
create function public.retro_get_room(p_room uuid, p_key text, p_author text)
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
    'description', v_room.description,
    'tea', public.retro_tea_counts(v_room.tea),
    'columns', v_room.columns,
    'hasOwner', v_room.owner_key is not null,
    'isOwner', v_room.owner_key is not null and p_key is not null and v_room.owner_key = p_key,
    'items', coalesce(
      (select jsonb_agg(
                public.retro_item_json(i)
                || jsonb_build_object('mine', i.author_key is not null and p_author is not null and i.author_key = p_author)
                order by i.created_at, i.id)
         from public.retro_items i where i.room_id = p_room),
      '[]'::jsonb)
  );
end;
$$;

-- Yöneticisi olmayan (bu migration'dan önce açılmış) odayı sahiplenir. Dönüş: yeni anahtar.
-- Oda zaten bir yöneticiye aitse 42501.
create function public.retro_claim_room(p_room uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text := public.retro_new_key();
begin
  update public.retro_rooms set owner_key = v_key, last_active_at = now()
   where id = p_room and owner_key is null;
  if found then
    perform public.retro_broadcast(p_room, 'owner', '{}'::jsonb);
    return v_key;
  end if;
  if exists (select 1 from public.retro_rooms where id = p_room) then
    raise exception 'room already has an owner' using errcode = '42501';
  end if;
  raise exception 'room not found' using errcode = 'P0002';
end;
$$;

-- Kart ekler (herkes). p_author_key kartın yazarını belirler; yayında yer almaz.
create function public.retro_add_item(
  p_room uuid, p_col text, p_text text, p_author text, p_gif jsonb, p_author_key text
)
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
  if p_author_key is not null and p_author_key !~ '^[A-Za-z0-9-]{8,64}$' then
    raise exception 'invalid author key' using errcode = '22023';
  end if;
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

  insert into public.retro_items (room_id, col, text, author, gif, author_key)
  values (p_room, p_col, v_text, left(nullif(btrim(coalesce(p_author, '')), ''), 40), v_gif, p_author_key)
  returning * into v_item;

  update public.retro_rooms set last_active_at = now() where id = p_room;
  perform public.retro_broadcast(p_room, 'add', jsonb_build_object('item', public.retro_item_json(v_item)));
  return public.retro_item_json(v_item) || jsonb_build_object('mine', p_author_key is not null);
end;
$$;

-- Kartın metnini ve/veya "tamamlandı" işaretini değiştirir (yazarı ya da yönetici).
create function public.retro_update_item(
  p_room uuid, p_key text, p_author text, p_id uuid, p_text text, p_done boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item public.retro_items;
begin
  v_item := public.retro_own_item(p_room, p_key, p_author, p_id);
  if v_item.id is null then
    return; -- kart bu arada silinmiş: yapılacak bir şey yok
  end if;
  update public.retro_items
     set text = coalesce(left(p_text, 500), text),
         done = coalesce(p_done, done)
   where id = p_id
  returning * into v_item;
  perform public.retro_broadcast(p_room, 'update',
    jsonb_build_object('id', v_item.id, 'text', v_item.text, 'done', v_item.done, 'col', v_item.col));
end;
$$;

create function public.retro_remove_gif(p_room uuid, p_key text, p_author text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item public.retro_items;
begin
  v_item := public.retro_own_item(p_room, p_key, p_author, p_id);
  if v_item.id is null then
    return;
  end if;
  update public.retro_items set gif = null where id = p_id;
  perform public.retro_broadcast(p_room, 'gifRemoved', jsonb_build_object('id', p_id));
end;
$$;

create function public.retro_delete_item(p_room uuid, p_key text, p_author text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item public.retro_items;
begin
  v_item := public.retro_own_item(p_room, p_key, p_author, p_id);
  if v_item.id is not null then
    delete from public.retro_items where id = p_id;
  end if;
  -- Kart zaten yoksa da yayınla: silme mesajı tekrarlanabilir olmalı
  perform public.retro_broadcast(p_room, 'delete', jsonb_build_object('id', p_id));
end;
$$;

create function public.retro_set_title(p_room uuid, p_key text, p_title text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text := left(coalesce(nullif(btrim(p_title), ''), 'Retro'), 120);
begin
  perform public.retro_owner(p_room, p_key);
  update public.retro_rooms set title = v_title where id = p_room;
  perform public.retro_broadcast(p_room, 'title', jsonb_build_object('title', v_title));
end;
$$;

create function public.retro_set_description(p_room uuid, p_key text, p_description text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_description text := left(btrim(coalesce(p_description, '')), 280);
begin
  perform public.retro_owner(p_room, p_key);
  update public.retro_rooms set description = v_description where id = p_room;
  perform public.retro_broadcast(p_room, 'description', jsonb_build_object('description', v_description));
end;
$$;

create function public.retro_clear(p_room uuid, p_key text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.retro_owner(p_room, p_key);
  delete from public.retro_items where room_id = p_room;
  perform public.retro_broadcast(p_room, 'clear', '{}'::jsonb);
end;
$$;

-- Yetkiler: yardımcılar kapalı, API yalnızca execute ile açık.
revoke execute on function
  public.retro_new_key(),
  public.retro_owner(uuid, text),
  public.retro_own_item(uuid, text, text, uuid),
  public.retro_create_room(text, text, jsonb),
  public.retro_get_room(uuid, text, text),
  public.retro_claim_room(uuid),
  public.retro_add_item(uuid, text, text, text, jsonb, text),
  public.retro_update_item(uuid, text, text, uuid, text, boolean),
  public.retro_remove_gif(uuid, text, text, uuid),
  public.retro_delete_item(uuid, text, text, uuid),
  public.retro_set_title(uuid, text, text),
  public.retro_set_description(uuid, text, text),
  public.retro_clear(uuid, text)
from public, anon, authenticated;

grant execute on function
  public.retro_create_room(text, text, jsonb),
  public.retro_get_room(uuid, text, text),
  public.retro_claim_room(uuid),
  public.retro_add_item(uuid, text, text, text, jsonb, text),
  public.retro_update_item(uuid, text, text, uuid, text, boolean),
  public.retro_remove_gif(uuid, text, text, uuid),
  public.retro_delete_item(uuid, text, text, uuid),
  public.retro_set_title(uuid, text, text),
  public.retro_set_description(uuid, text, text),
  public.retro_clear(uuid, text)
to anon, authenticated;
