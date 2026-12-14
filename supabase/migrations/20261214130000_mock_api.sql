-- Mock API: sahte endpoint tanımları.
--
-- Erişim modeli Retro Board ile aynıdır: hesap yok, tablolar kapalı, her şey mock_* fonksiyonlarından
-- geçer. Tanımlar bir "çalışma alanına" (uuid) aittir; panel yalnızca kimliğini bildiği alanın
-- listesini görebilir ve değiştirebilir. Alan ayrıca oluşturulmaz: ilk endpoint'le var olur.
-- Mock'un kendisi herkese açıktır (frontend'ler anahtarsız çağırır): adresindeki kimliği bilen
-- çağırabilir, bu yüzden kimlik uzun ve rastgeledir.

create table public.mock_endpoints (
  id          text primary key default substr(replace(gen_random_uuid()::text, '-', ''), 1, 16),
  workspace   uuid not null,
  name        text not null default '',
  method      text not null default 'GET',
  path        text not null,
  status      integer not null default 200,
  delay_ms    integer not null default 0,
  body        text not null default '{}',
  hit_count   bigint not null default 0,
  last_hit_at timestamptz,
  last_hit_method text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (workspace, method, path)
);

create index mock_endpoints_workspace_idx on public.mock_endpoints (workspace, created_at);

alter table public.mock_endpoints enable row level security;
revoke all on public.mock_endpoints from anon, authenticated;

-- Bir tanımın panele giden biçimi (Node backend'indeki endpoint nesnesiyle aynı alanlar).
create function public.mock_endpoint_json(e public.mock_endpoints)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', e.id, 'name', e.name, 'method', e.method, 'path', e.path, 'status', e.status,
    'delayMs', e.delay_ms, 'body', e.body, 'createdAt', e.created_at, 'hitCount', e.hit_count,
    'lastHit', case when e.last_hit_at is null then null
                    else jsonb_build_object('at', e.last_hit_at, 'method', e.last_hit_method) end
  );
$$;

-- Çalışma alanının endpoint listesi (eklenme sırasıyla).
create function public.mock_list(p_workspace uuid)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(public.mock_endpoint_json(e) order by e.created_at, e.id), '[]'::jsonb)
    from public.mock_endpoints e
   where e.workspace = p_workspace;
$$;

-- Endpoint ekler (p_id null) ya da günceller. Sınırlar Node backend'iyle aynıdır: ad 60, path 120,
-- body 20.000 karakter, gecikme en çok 10 sn; ayrıca alan başına 100 endpoint.
-- Aynı method + path alanda zaten varsa 23505 (unique_violation) ile reddedilir.
create function public.mock_save(
  p_workspace uuid, p_id text, p_name text, p_method text, p_path text,
  p_status integer, p_delay_ms integer, p_body text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_method text := case when p_method in ('GET', 'POST', 'PUT', 'PATCH', 'DELETE') then p_method else 'GET' end;
  v_path   text := left('/' || ltrim(coalesce(nullif(btrim(p_path), ''), 'yeni-endpoint'), '/'), 120);
  v_status integer := case when p_status in (200, 201, 204, 400, 401, 403, 404, 418, 500) then p_status else 200 end;
  v_delay  integer := least(greatest(coalesce(p_delay_ms, 0), 0), 10000);
  v_body   text := left(coalesce(p_body, '{}'), 20000);
  v_name   text := left(coalesce(btrim(p_name), ''), 60);
  v_row    public.mock_endpoints;
begin
  if p_workspace is null then
    raise exception 'workspace required' using errcode = '22023';
  end if;

  if p_id is null then
    if (select count(*) from public.mock_endpoints where workspace = p_workspace) >= 100 then
      raise exception 'workspace is full' using errcode = '54000';
    end if;
    insert into public.mock_endpoints (workspace, name, method, path, status, delay_ms, body)
    values (p_workspace, v_name, v_method, v_path, v_status, v_delay, v_body)
    returning * into v_row;
  else
    update public.mock_endpoints
       set name = v_name, method = v_method, path = v_path, status = v_status,
           delay_ms = v_delay, body = v_body, updated_at = now()
     where id = p_id and workspace = p_workspace
    returning * into v_row;
    if not found then
      raise exception 'endpoint not found' using errcode = 'P0002';
    end if;
  end if;
  return public.mock_endpoint_json(v_row);
end;
$$;

create function public.mock_delete(p_workspace uuid, p_id text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.mock_endpoints where id = p_id and workspace = p_workspace;
$$;

-- Mock çağrısı: "mock" Edge Function'ı her istekte bunu çağırır. Yanıtı tarif eden alanları döner
-- ve çağrıyı sayar; kimlik yoksa null. Çalışma alanı istemez: mock adresi herkese açıktır.
create function public.mock_hit(p_id text, p_method text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.mock_endpoints;
begin
  update public.mock_endpoints
     set hit_count = hit_count + 1, last_hit_at = now(), last_hit_method = left(coalesce(p_method, ''), 10)
   where id = p_id
  returning * into v_row;
  if not found then
    return null;
  end if;
  return jsonb_build_object('status', v_row.status, 'delayMs', v_row.delay_ms, 'body', v_row.body);
end;
$$;

revoke execute on function
  public.mock_endpoint_json(public.mock_endpoints),
  public.mock_list(uuid),
  public.mock_save(uuid, text, text, text, text, integer, integer, text),
  public.mock_delete(uuid, text),
  public.mock_hit(text, text)
from public, anon, authenticated;

grant execute on function
  public.mock_list(uuid),
  public.mock_save(uuid, text, text, text, text, integer, integer, text),
  public.mock_delete(uuid, text),
  public.mock_hit(text, text)
to anon, authenticated;

-- Temizlik: 30 gündür ne çağrılan ne de düzenlenen tanımlar her gece silinir.
select cron.schedule(
  'mock-api-cleanup',
  '27 3 * * *',
  $$delete from public.mock_endpoints where greatest(updated_at, coalesce(last_hit_at, updated_at)) < now() - interval '30 days'$$
);

-- Canlı tutma sorgusu artık iki plugin'i de sayar.
create or replace function public.hub_ping()
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'ok', true, 'at', now(),
    'rooms', (select count(*) from public.retro_rooms),
    'mocks', (select count(*) from public.mock_endpoints)
  );
$$;
