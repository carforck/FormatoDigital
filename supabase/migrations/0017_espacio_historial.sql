-- ============================================================================
-- FormatoDigital — 0017 Historial y restauración del espacio (auditoría C2)
--
-- Cada vez que se guarda el espacio, si la última copia de esa organización
-- tiene más de 10 minutos, se guarda el estado ANTERIOR en
-- `espacios_historial` (así un guardado cada pocos segundos no llena la base).
-- Se conservan las últimas 60 copias por organización (al menos ~10 horas de
-- trabajo continuo; más cuando hay menos actividad).
--
-- Las copias NO llevan las claves del acta (desde 0016 viven en
-- `espacio_sensibles`, que no se borra al quitar un documento, así que una
-- restauración las recupera).
--
-- Solo la administración ve el historial (RLS) y restaura:
--   restaurar_espacio(id)  → guarda primero una copia del estado actual
--                            («Antes de restaurar #id») y deja el espacio como
--                            estaba en esa copia (versión + 1: los equipos
--                            conectados recargan).
--   respaldar_espacio(org) → copia manual inmediata (p. ej. antes de un cambio grande).
-- Reversión: drop trigger trg_espacios_respaldar on public.espacios;
--            drop function public.restaurar_espacio(bigint), public.respaldar_espacio(uuid, text),
--              public.espacios_respaldar(); drop table public.espacios_historial;
-- ============================================================================

create table if not exists public.espacios_historial (
  id bigserial primary key,
  organizacion_id uuid not null references public.organizaciones(id) on delete cascade,
  version bigint not null,
  estado jsonb not null,
  -- quién guardó ese estado y cuándo (lo que había en `espacios`)
  actualizado_por uuid references auth.users(id) on delete set null,
  guardado_en timestamptz not null,
  motivo text not null default 'Automático',
  creado timestamptz not null default now()
);
create index if not exists espacios_historial_org_idx on public.espacios_historial (organizacion_id, id desc);

alter table public.espacios_historial enable row level security;
drop policy if exists espacios_historial_ver on public.espacios_historial;
create policy espacios_historial_ver on public.espacios_historial for select to authenticated
  using (public.tiene_rol(organizacion_id, array['admin']));
revoke all on public.espacios_historial from anon, authenticated;
grant select on public.espacios_historial to authenticated;

-- Copias que se conservan por organización
create or replace function public.espacios_historial_max()
returns int language sql immutable as $$ select 60 $$;

-- Deja una copia y recorta las más viejas
create or replace function public.espacios_copiar(p_org uuid, p_version bigint, p_estado jsonb, p_por uuid, p_en timestamptz, p_motivo text)
returns bigint language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare v_id bigint;
begin
  insert into public.espacios_historial (organizacion_id, version, estado, actualizado_por, guardado_en, motivo)
  values (p_org, p_version, p_estado, p_por, p_en, p_motivo) returning id into v_id;
  delete from public.espacios_historial
  where organizacion_id = p_org
    and id not in (select id from public.espacios_historial where organizacion_id = p_org order by id desc limit public.espacios_historial_max());
  return v_id;
end $$;

-- Trigger: copia del estado anterior si la última tiene más de 10 minutos
create or replace function public.espacios_respaldar()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public
as $$
begin
  if old.estado is distinct from new.estado
     and old.estado <> '{}'::jsonb
     and not exists (select 1 from public.espacios_historial
                     where organizacion_id = old.organizacion_id and creado > now() - interval '10 minutes') then
    perform public.espacios_copiar(old.organizacion_id, old.version, old.estado, old.actualizado_por, old.updated_at, 'Automático');
  end if;
  return null;
end $$;

drop trigger if exists trg_espacios_respaldar on public.espacios;
create trigger trg_espacios_respaldar after update on public.espacios
  for each row execute function public.espacios_respaldar();

-- Copia manual del estado actual (solo administración)
create or replace function public.respaldar_espacio(p_org uuid, p_motivo text default 'Manual')
returns bigint language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare e record;
begin
  if not public.tiene_rol(p_org, array['admin']) then
    raise exception 'sin_acceso' using errcode = '42501';
  end if;
  select * into e from public.espacios where organizacion_id = p_org;
  if not found then raise exception 'sin_espacio' using errcode = 'P0002'; end if;
  return public.espacios_copiar(p_org, e.version, e.estado, e.actualizado_por, e.updated_at, left(coalesce(nullif(trim(p_motivo), ''), 'Manual'), 200));
end $$;

-- Restaura una copia (solo administración de esa organización); devuelve la versión nueva
create or replace function public.restaurar_espacio(p_historial bigint)
returns bigint language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare h record; e record;
begin
  select * into h from public.espacios_historial where id = p_historial;
  if not found or not public.tiene_rol(h.organizacion_id, array['admin']) then
    raise exception 'sin_acceso' using errcode = '42501';
  end if;
  select * into e from public.espacios where organizacion_id = h.organizacion_id for update;
  -- Primero se guarda lo actual: la restauración también se puede deshacer
  perform public.espacios_copiar(e.organizacion_id, e.version, e.estado, e.actualizado_por, e.updated_at, 'Antes de restaurar #' || p_historial);
  update public.espacios set estado = h.estado, version = e.version + 1 where organizacion_id = h.organizacion_id;
  return e.version + 1;
end $$;

revoke execute on function public.espacios_historial_max(), public.espacios_copiar(uuid, bigint, jsonb, uuid, timestamptz, text),
  public.espacios_respaldar() from public, anon, authenticated;
revoke execute on function public.respaldar_espacio(uuid, text), public.restaurar_espacio(bigint) from public, anon;
grant execute on function public.respaldar_espacio(uuid, text), public.restaurar_espacio(bigint) to authenticated;
