-- Retro Board: kartlara 👍 / 👎.
--
-- Kişi başı bir oy: 1 (beğen), -1 (beğenme) ya da 0 (geri al). Çay yoklamasındaki gibi tarayıcının
-- odaya özel rastgele belirteciyle verilir; votes sütunu (belirteç -> oy) istemciye hiç dönmez,
-- kartın biçiminde yalnızca likes ve dislikes sayıları vardır.

alter table public.retro_items
  add column votes jsonb not null default '{}'::jsonb;

-- Kartın istemciye giden biçimi: likes ve dislikes eklendi (Node backend'indeki item ile aynı alanlar).
create or replace function public.retro_item_json(i public.retro_items)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', i.id, 'col', i.col, 'text', i.text, 'done', i.done, 'author', i.author, 'gif', i.gif,
    'likes', (select count(*) from jsonb_each_text(i.votes) v where v.value = '1'),
    'dislikes', (select count(*) from jsonb_each_text(i.votes) v where v.value = '-1')
  );
$$;

-- Karta oy verir, değiştirir ya da (0) geri alır. Kart başına en çok 200 belirteç.
create function public.retro_react(p_room uuid, p_id uuid, p_voter text, p_vote integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item public.retro_items;
  v_votes jsonb;
begin
  if p_voter is null or p_voter !~ '^[A-Za-z0-9-]{8,64}$' then
    raise exception 'invalid voter' using errcode = '22023';
  end if;
  if p_vote is null or p_vote not in (-1, 0, 1) then
    raise exception 'invalid vote' using errcode = '22023';
  end if;
  perform public.retro_touch(p_room);

  select * into v_item from public.retro_items where id = p_id and room_id = p_room for update;
  if not found then
    return; -- kart bu arada silinmiş: yok say
  end if;

  if p_vote = 0 then
    v_votes := v_item.votes - p_voter;
  else
    if not (v_item.votes ? p_voter) and (select count(*) from jsonb_object_keys(v_item.votes)) >= 200 then
      raise exception 'card is full' using errcode = '54000';
    end if;
    v_votes := v_item.votes || jsonb_build_object(p_voter, p_vote);
  end if;

  update public.retro_items set votes = v_votes where id = p_id returning * into v_item;
  perform public.retro_broadcast(p_room, 'react', jsonb_build_object(
    'id', p_id,
    'likes', public.retro_item_json(v_item)->'likes',
    'dislikes', public.retro_item_json(v_item)->'dislikes'
  ));
end;
$$;

revoke execute on function public.retro_react(uuid, uuid, text, integer) from public, anon, authenticated;
grant execute on function public.retro_react(uuid, uuid, text, integer) to anon, authenticated;
