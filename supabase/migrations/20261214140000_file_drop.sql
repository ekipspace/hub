-- File Drop: dosya yükle, link + parola ile indir; 7 gün sonra silinir.
--
-- Dosyanın kendisi Supabase Storage'da, özel (private) "file-drop" bucket'ında durur; tarayıcı
-- bucket'a anahtarla erişemez. Yükleme ve indirme yalnızca "files" Edge Function'ının verdiği kısa
-- ömürlü imzalı adreslerle olur; Edge Function parolayı bu dosyadaki fonksiyonlarla denetler.
--
-- Erişim modeli Retro Board ve Mock API ile aynıdır: tablo kapalı (RLS açık, politika yok),
-- her şey fonksiyondan geçer. Herkese açık tek fonksiyon file_drop_info'dur (ad, boyut, bitiş);
-- satır açma, parola denetimi ve temizlik yalnızca service_role'a (Edge Function) açıktır.

create extension if not exists pgcrypto with schema extensions;

-- Özel bucket: en çok 50 MB.
insert into storage.buckets (id, name, public, file_size_limit)
values ('file-drop', 'file-drop', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

create table public.file_drops (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  size            bigint not null check (size > 0 and size <= 52428800),
  mime            text not null default 'application/octet-stream',
  password_hash   text not null,
  storage_path    text not null unique,
  created_at      timestamptz not null default now(),
  expires_at      timestamptz not null default now() + interval '7 days',
  failed_attempts integer not null default 0,
  locked_until    timestamptz
);

create index file_drops_expires_idx on public.file_drops (expires_at);

alter table public.file_drops enable row level security;
revoke all on public.file_drops from anon, authenticated;

-- Linki açan kişiye gösterilen bilgi. Dosya henüz yüklenmemişse ya da süresi dolmuşsa null.
-- Boyut, Storage'daki nesnenin gerçek boyutundan okunur.
create function public.file_drop_info(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', d.id, 'name', d.name,
    'size', coalesce((o.metadata->>'size')::bigint, d.size),
    'expiresAt', d.expires_at
  )
    from public.file_drops d
    join storage.objects o on o.bucket_id = 'file-drop' and o.name = d.storage_path
   where d.id = p_id and d.expires_at > now();
$$;

-- Yeni paylaşım satırı (Edge Function çağırır). Parola bcrypt ile özetlenir.
-- Sınırlar: ad 200 karakter, dosya 1 bayt - 50 MB, parola 4-128 karakter; free planın 1 GB
-- Storage'ını korumak için bucket 900 MB'ı geçemez (54000 ile reddedilir). Beyan edilen boyuta
-- güvenilmez: yüklenmiş dosyalar Storage'daki gerçek boyutlarıyla, henüz yüklenmemiş paylaşımlar
-- en kötü ihtimalle (50 MB) sayılır; böylece toplam hiçbir sırayla 900 MB'ı aşamaz.
create function public.file_drop_create(p_name text, p_size bigint, p_mime text, p_password text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := left(nullif(btrim(regexp_replace(coalesce(p_name, ''), '[\x00-\x1f\x7f/\\]', '', 'g')), ''), 200);
  v_row  public.file_drops;
  v_used bigint;
begin
  if p_size is null or p_size <= 0 or p_size > 52428800 then
    raise exception 'size out of range' using errcode = '22023';
  end if;
  if p_password is null or char_length(p_password) < 4 or char_length(p_password) > 128 then
    raise exception 'password length' using errcode = '22023';
  end if;
  select coalesce(sum((o.metadata->>'size')::bigint), 0) into v_used
    from storage.objects o
   where o.bucket_id = 'file-drop';
  select v_used + 52428800 * count(*) into v_used
    from public.file_drops d
   where not exists (select 1 from storage.objects o
                      where o.bucket_id = 'file-drop' and o.name = d.storage_path);
  if v_used + 52428800 > 943718400 then
    raise exception 'storage full' using errcode = '54000';
  end if;

  insert into public.file_drops (name, size, mime, password_hash, storage_path)
  values (
    coalesce(v_name, 'dosya'),
    p_size,
    left(coalesce(nullif(p_mime, ''), 'application/octet-stream'), 100),
    extensions.crypt(p_password, extensions.gen_salt('bf')),
    gen_random_uuid()::text
  )
  returning * into v_row;

  return jsonb_build_object('id', v_row.id, 'name', v_row.name, 'path', v_row.storage_path, 'expiresAt', v_row.expires_at);
end;
$$;

-- Parola denetimi (Edge Function çağırır). 5 hatalı denemede 10 dakika kilitlenir.
-- Dönüş: { status: ok | wrong | locked | gone, ... }
create function public.file_drop_check(p_id uuid, p_password text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.file_drops;
begin
  select * into v_row from public.file_drops where id = p_id and expires_at > now() for update;
  if not found then
    return jsonb_build_object('status', 'gone');
  end if;
  if v_row.locked_until is not null and v_row.locked_until > now() then
    return jsonb_build_object('status', 'locked', 'retryAfter', ceil(extract(epoch from v_row.locked_until - now())));
  end if;

  if p_password is not null and char_length(p_password) <= 128
     and extensions.crypt(p_password, v_row.password_hash) = v_row.password_hash then
    update public.file_drops set failed_attempts = 0, locked_until = null where id = p_id;
    return jsonb_build_object('status', 'ok', 'name', v_row.name, 'path', v_row.storage_path);
  end if;

  if v_row.failed_attempts + 1 >= 5 then
    update public.file_drops set failed_attempts = 0, locked_until = now() + interval '10 minutes' where id = p_id;
    return jsonb_build_object('status', 'wrong', 'left', 0);
  end if;
  update public.file_drops set failed_attempts = failed_attempts + 1 where id = p_id;
  return jsonb_build_object('status', 'wrong', 'left', 5 - (v_row.failed_attempts + 1));
end;
$$;

-- Silinecekler (Edge Function önce Storage nesnelerini API ile siler, sonra file_drop_forget ile
-- satırları). Storage tablosundan SQL ile silmeye izin verilmediği için temizlik cron yerine Edge
-- Function'dadır. Üç tür gelir:
--   - süresi dolmuş paylaşımlar
--   - 3 saatte hiç yüklenmemiş paylaşımlar (imzalı yükleme adresi 2 saat geçerlidir)
--   - satırı olmayan, 1 saatten eski nesneler (id null): satırı silindikten sonra yüklenmiş olabilir
create function public.file_drop_expired(p_limit integer)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'path', x.path)), '[]'::jsonb)
    from (
      (select d.id, d.storage_path as path
         from public.file_drops d
        where d.expires_at <= now()
           or (d.created_at < now() - interval '3 hours'
               and not exists (select 1 from storage.objects o
                                where o.bucket_id = 'file-drop' and o.name = d.storage_path))
        order by d.expires_at)
      union all
      (select null::uuid, o.name
         from storage.objects o
        where o.bucket_id = 'file-drop'
          and o.created_at < now() - interval '1 hour'
          and not exists (select 1 from public.file_drops d where d.storage_path = o.name))
      limit least(greatest(coalesce(p_limit, 20), 1), 100)
    ) x;
$$;

create function public.file_drop_forget(p_ids uuid[])
returns integer
language sql
security definer
set search_path = ''
as $$
  with gone as (delete from public.file_drops where id = any(p_ids) returning 1)
  select count(*)::integer from gone;
$$;

revoke execute on function
  public.file_drop_info(uuid),
  public.file_drop_create(text, bigint, text, text),
  public.file_drop_check(uuid, text),
  public.file_drop_expired(integer),
  public.file_drop_forget(uuid[])
from public, anon, authenticated;

grant execute on function public.file_drop_info(uuid) to anon, authenticated, service_role;

grant execute on function
  public.file_drop_create(text, bigint, text, text),
  public.file_drop_check(uuid, text),
  public.file_drop_expired(integer),
  public.file_drop_forget(uuid[])
to service_role;
