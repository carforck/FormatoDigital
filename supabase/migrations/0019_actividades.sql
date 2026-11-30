-- ============================================================================
-- FormatoDigital — 0019 Calendario de actividades y avisos (pedido de Magno, SOTEC)
--
--  El coordinador (supervisor) o la administración asignan a un técnico una actividad
--  para un día (hora de inicio y fin opcionales, cliente y proyecto opcionales). El técnico
--  ve solo las suyas y solo cambia su estado (pendiente, en curso, hecha; cancelar es de la
--  coordinación). Se avisa al técnico el día anterior y el mismo día a las 8:00 a. m. de
--  Colombia (13:00 UTC) con Web Push desde el cron /api/cron/avisos-actividades.
--
--  A diferencia del resto del modo empresa (fase 1, blob en `espacios`), las actividades
--  viven en su propia tabla desde ya (src/nucleo/datos/actividades-empresa.ts). Como los
--  clientes y proyectos del modo empresa todavía viven en `espacios`, cliente_id y
--  proyecto_id son texto (el id de la app), sin llave foránea.
--
--  Tablas:
--   - actividades: lo asignado, con RLS por rol.
--   - suscripciones_push: suscripciones Web Push de cada usuario y equipo (las propias).
--   - avisos_enviados: claves de los recordatorios ya enviados (idempotencia del cron);
--     solo la llave secreta del servidor la toca.
--
-- La aplicación aplica lo mismo en src/modulos/actividades/reglas.ts.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Actividades
-- ---------------------------------------------------------------------------
create table if not exists public.actividades (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references public.organizaciones(id) on delete cascade,
  tecnico_id uuid not null references auth.users(id) on delete cascade,
  titulo text not null check (char_length(btrim(titulo)) between 1 and 120),
  fecha date not null,
  hora_inicio time,
  hora_fin time,
  cliente_id text,
  proyecto_id text,
  descripcion text not null default '' check (char_length(descripcion) <= 2000),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'en_curso', 'hecha', 'cancelada')),
  creado_por uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint actividades_horas_chk check (
    (hora_fin is null or hora_inicio is not null) and (hora_inicio is null or hora_fin is null or hora_fin > hora_inicio)
  )
);

create index if not exists actividades_org_fecha_idx on public.actividades (organizacion_id, fecha);
create index if not exists actividades_tecnico_fecha_idx on public.actividades (tecnico_id, fecha);
-- El cron busca las abiertas de hoy y mañana en todas las organizaciones
create index if not exists actividades_fecha_abiertas_idx on public.actividades (fecha) where estado in ('pendiente', 'en_curso');

alter table public.actividades enable row level security;

-- Coordinación y administración ven todo lo de su organización; el técnico, solo lo suyo
drop policy if exists actividades_ver on public.actividades;
create policy actividades_ver on public.actividades for select to authenticated
  using (
    public.tiene_rol(organizacion_id, array['admin', 'supervisor'])
    or (public.tiene_rol(organizacion_id, array['tecnico']) and tecnico_id = auth.uid())
  );

drop policy if exists actividades_crear on public.actividades;
create policy actividades_crear on public.actividades for insert to authenticated
  with check (public.tiene_rol(organizacion_id, array['admin', 'supervisor']));

-- Editan: quien asigna (todo) y el técnico (las suyas; el trigger limita qué cambia)
drop policy if exists actividades_editar on public.actividades;
create policy actividades_editar on public.actividades for update to authenticated
  using (
    public.tiene_rol(organizacion_id, array['admin', 'supervisor'])
    or (public.tiene_rol(organizacion_id, array['tecnico']) and tecnico_id = auth.uid())
  )
  with check (
    public.tiene_rol(organizacion_id, array['admin', 'supervisor'])
    or (public.tiene_rol(organizacion_id, array['tecnico']) and tecnico_id = auth.uid())
  );

drop policy if exists actividades_eliminar on public.actividades;
create policy actividades_eliminar on public.actividades for delete to authenticated
  using (public.tiene_rol(organizacion_id, array['admin', 'supervisor']));

-- Reglas que RLS no expresa: a quién se asigna, quién la creó, qué cambia el técnico.
create or replace function public.actividades_reglas()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  -- Llamadas con la llave secreta (cron, sin auth.uid()): sin restricciones de rol
  if auth.uid() is null then
    new.updated_at := now();
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.creado_por := auth.uid();
    new.created_at := now();
  else
    new.organizacion_id := old.organizacion_id;
    new.creado_por := old.creado_por;
    new.created_at := old.created_at;
    if not public.tiene_rol(old.organizacion_id, array['admin', 'supervisor']) then
      -- El técnico solo cambia el estado de la suya, y no la cancela
      if (new.titulo, new.tecnico_id, new.fecha, new.hora_inicio, new.hora_fin, new.cliente_id, new.proyecto_id, new.descripcion)
         is distinct from (old.titulo, old.tecnico_id, old.fecha, old.hora_inicio, old.hora_fin, old.cliente_id, old.proyecto_id, old.descripcion) then
        raise exception 'El técnico solo cambia el estado de su actividad' using errcode = '42501';
      end if;
      if new.estado = 'cancelada' and old.estado <> 'cancelada' then
        raise exception 'Cancelar una actividad lo hace la coordinación' using errcode = '42501';
      end if;
    end if;
  end if;
  -- Se asigna a técnicos activos de la misma organización
  if tg_op = 'INSERT' or new.tecnico_id is distinct from old.tecnico_id then
    if not exists (
      select 1 from public.miembros m
      where m.organizacion_id = new.organizacion_id and m.usuario_id = new.tecnico_id and m.activo and m.rol = 'tecnico'
    ) then
      raise exception 'La actividad se asigna a un técnico activo de la organización' using errcode = '23514';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
revoke execute on function public.actividades_reglas() from public, anon, authenticated;

drop trigger if exists trg_actividades_reglas on public.actividades;
create trigger trg_actividades_reglas before insert or update on public.actividades
  for each row execute function public.actividades_reglas();

grant select, insert, update, delete on public.actividades to authenticated;
revoke all on public.actividades from anon;

-- ---------------------------------------------------------------------------
-- Suscripciones Web Push (una por navegador o app instalada)
-- ---------------------------------------------------------------------------
create table if not exists public.suscripciones_push (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references public.organizaciones(id) on delete cascade,
  usuario_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://'),
  p256dh text not null,
  auth text not null,
  agente text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists suscripciones_push_usuario_idx on public.suscripciones_push (usuario_id);

alter table public.suscripciones_push enable row level security;

-- Cada quien ve, crea y borra solo las suyas (personal interno de la organización)
drop policy if exists suscripciones_ver on public.suscripciones_push;
create policy suscripciones_ver on public.suscripciones_push for select to authenticated
  using (usuario_id = auth.uid());
drop policy if exists suscripciones_crear on public.suscripciones_push;
create policy suscripciones_crear on public.suscripciones_push for insert to authenticated
  with check (usuario_id = auth.uid() and public.tiene_rol(organizacion_id, array['admin', 'supervisor', 'tecnico']));
drop policy if exists suscripciones_borrar on public.suscripciones_push;
create policy suscripciones_borrar on public.suscripciones_push for delete to authenticated
  using (usuario_id = auth.uid());

grant select, insert, delete on public.suscripciones_push to authenticated;
revoke all on public.suscripciones_push from anon;

-- ---------------------------------------------------------------------------
-- Recordatorios ya enviados (idempotencia del cron): sin políticas → solo el servidor
-- ---------------------------------------------------------------------------
create table if not exists public.avisos_enviados (
  clave text primary key,
  actividad_id uuid not null references public.actividades(id) on delete cascade,
  tipo text not null check (tipo in ('dia_anterior', 'mismo_dia')),
  fecha date not null,
  enviado_at timestamptz not null default now()
);

alter table public.avisos_enviados enable row level security;
revoke all on public.avisos_enviados from anon, authenticated;
