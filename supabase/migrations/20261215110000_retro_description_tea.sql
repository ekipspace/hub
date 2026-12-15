-- Retro Board: başlığın altında kısa bir açıklama ve "Bu sprint çayın nasıldı?" anonim yoklaması.
--
-- Açıklama: Kıraathane'deki Sprint Caps'i kazananı buraya yapıştırılır; 280 karakter.
-- Çay: her tarayıcı odaya özel rastgele bir belirteç üretir ve oyunu onunla verir, böylece
-- fikrini değiştirebilir ve iki kez sayılmaz. Ad tutulmaz; tea sütunu (belirteç -> çay)
-- istemciye hiç dönmez, yalnızca çay başına sayılar döner ve yayınlanır.
-- Çay anahtarları plugins/retro-board/src/tea.js ve server.js ile aynıdır.

alter table public.retro_rooms
  add column description text not null default '',
  add column tea jsonb not null default '{}'::jsonb;

-- Belirteç -> çay haritasından dört sayı (hiç oy almayan çay 0).
create function public.retro_tea_counts(p_tea jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_object_agg(k, (select count(*) from jsonb_each_text(coalesce(p_tea, '{}'::jsonb)) as v where v.value = k))
    from unnest(array['tavsan', 'demsiz', 'soguk', 'kaynamis']) as k;
$$;

-- Odanın tamamı; oda yoksa null. Öncekine description ve tea (sayılar) eklendi.
create or replace function public.retro_get_room(p_room uuid)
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
    'items', coalesce(
      (select jsonb_agg(public.retro_item_json(i) order by i.created_at, i.id)
         from public.retro_items i where i.room_id = p_room),
      '[]'::jsonb)
  );
end;
$$;

create function public.retro_set_description(p_room uuid, p_description text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_description text := left(btrim(coalesce(p_description, '')), 280);
begin
  update public.retro_rooms set description = v_description, last_active_at = now() where id = p_room;
  if not found then
    raise exception 'room not found' using errcode = 'P0002';
  end if;
  perform public.retro_broadcast(p_room, 'description', jsonb_build_object('description', v_description));
end;
$$;

-- Oyu verir, değiştirir ya da (p_tea null) geri alır. Oda başına en çok 200 belirteç.
create function public.retro_set_tea(p_room uuid, p_voter text, p_tea text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tea jsonb;
begin
  if p_voter is null or p_voter !~ '^[A-Za-z0-9-]{8,64}$' then
    raise exception 'invalid voter' using errcode = '22023';
  end if;
  if p_tea is not null and p_tea not in ('tavsan', 'demsiz', 'soguk', 'kaynamis') then
    raise exception 'invalid tea' using errcode = '22023';
  end if;

  select tea into v_tea from public.retro_rooms where id = p_room for update;
  if not found then
    raise exception 'room not found' using errcode = 'P0002';
  end if;

  if p_tea is null then
    v_tea := v_tea - p_voter;
  else
    if not (v_tea ? p_voter) and (select count(*) from jsonb_object_keys(v_tea)) >= 200 then
      raise exception 'room is full' using errcode = '54000';
    end if;
    v_tea := v_tea || jsonb_build_object(p_voter, p_tea);
  end if;

  update public.retro_rooms set tea = v_tea, last_active_at = now() where id = p_room;
  perform public.retro_broadcast(p_room, 'tea', jsonb_build_object('tea', public.retro_tea_counts(v_tea)));
end;
$$;

revoke execute on function
  public.retro_tea_counts(jsonb),
  public.retro_set_description(uuid, text),
  public.retro_set_tea(uuid, text, text)
from public, anon, authenticated;

grant execute on function
  public.retro_set_description(uuid, text),
  public.retro_set_tea(uuid, text, text)
to anon, authenticated;
