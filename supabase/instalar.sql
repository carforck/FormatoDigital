-- FormatoDigital · instalador generado por scripts/armar-instalador.sh
-- Pegar completo en Supabase → SQL Editor → Run. No editar a mano.

-- ======================== supabase/migrations/0001_nucleo.sql
-- ============================================================================
-- FormatoDigital — 0001 Núcleo multiempresa
--
-- Cada empresa cliente de la plataforma es una ORGANIZACIÓN. Todo registro
-- lleva organizacion_id y las políticas RLS aíslan los datos entre empresas:
-- un usuario solo ve lo de las organizaciones de las que es miembro, y dentro
-- de ellas, lo que su rol permite.
--
-- Roles por organización: admin · supervisor · tecnico · cliente
-- ============================================================================

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- Utilidad: updated_at automático
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Organizaciones (empresas que usan la plataforma)
-- ---------------------------------------------------------------------------
create table public.organizaciones (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,40}$'),
  nombre text not null,
  nit text not null default '',
  logo_url text,
  color_primario text not null default '#1F1F1F',
  color_acento text not null default '#92D050',
  -- Reglas configurables: vigencia del permiso, exigir firma del cliente, etc.
  config jsonb not null default '{}'::jsonb,
  activa boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_organizaciones_touch before update on public.organizaciones
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Perfiles (extiende auth.users; una persona puede estar en varias empresas)
-- ---------------------------------------------------------------------------
create table public.perfiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  nombre text not null default '',
  cedula text not null default '',
  telefono text not null default '',
  -- Firma guardada para reutilizar (data URL PNG o ruta en storage)
  firma text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_perfiles_touch before update on public.perfiles
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Clientes de cada organización (p. ej. Ladrillera Arcillas del Caribe para SOTEC)
-- ---------------------------------------------------------------------------
create table public.clientes (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references public.organizaciones(id) on delete cascade,
  nombre text not null,
  nit text not null default '',
  direccion text not null default '',
  contacto text not null default '',
  cargo text not null default '',
  correo text not null default '',
  telefono text not null default '',
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organizacion_id, nombre)
);

create index clientes_org_idx on public.clientes (organizacion_id);
create trigger trg_clientes_touch before update on public.clientes
  for each row execute function public.touch_updated_at();

create table public.sitios (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references public.organizaciones(id) on delete cascade,
  cliente_id uuid not null references public.clientes(id) on delete cascade,
  nombre text not null,
  direccion text not null default '',
  created_at timestamptz not null default now()
);

create index sitios_cliente_idx on public.sitios (cliente_id);

-- ---------------------------------------------------------------------------
-- Miembros: quién pertenece a qué organización y con qué rol.
-- Los usuarios con rol "cliente" quedan atados a un cliente concreto.
-- ---------------------------------------------------------------------------
create table public.miembros (
  organizacion_id uuid not null references public.organizaciones(id) on delete cascade,
  usuario_id uuid not null references auth.users(id) on delete cascade,
  rol text not null check (rol in ('admin', 'supervisor', 'tecnico', 'cliente')),
  cargo text not null default '',
  cliente_id uuid references public.clientes(id) on delete cascade,
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (organizacion_id, usuario_id),
  constraint miembros_cliente_chk check ((rol = 'cliente') = (cliente_id is not null))
);

create index miembros_usuario_idx on public.miembros (usuario_id);

-- ---------------------------------------------------------------------------
-- Funciones auxiliares para RLS (SECURITY DEFINER: leen miembros sin
-- recursión de políticas; search_path fijo para evitar secuestro)
-- ---------------------------------------------------------------------------
create or replace function public.rol_en(org uuid)
returns text
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select m.rol from public.miembros m
  where m.organizacion_id = org and m.usuario_id = auth.uid() and m.activo
$$;

create or replace function public.es_miembro(org uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1 from public.miembros m
    where m.organizacion_id = org and m.usuario_id = auth.uid() and m.activo
  )
$$;

-- Personal interno (no cliente) con un rol de la lista
create or replace function public.tiene_rol(org uuid, roles text[])
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select coalesce(public.rol_en(org) = any (roles), false)
$$;

-- Cliente al que está atado el usuario actual (si su rol es "cliente")
create or replace function public.cliente_de(org uuid)
returns uuid
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select m.cliente_id from public.miembros m
  where m.organizacion_id = org and m.usuario_id = auth.uid() and m.activo and m.rol = 'cliente'
$$;

-- ¿El usuario actual comparte alguna organización con otro usuario?
create or replace function public.comparte_org(otro uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1 from public.miembros a
    join public.miembros b on b.organizacion_id = a.organizacion_id
    where a.usuario_id = auth.uid() and a.activo and b.usuario_id = otro
  )
$$;

-- ---------------------------------------------------------------------------
-- Consecutivos por organización, formato y año: RT-001-26, PT-001-26…
-- ---------------------------------------------------------------------------
create table public.consecutivos (
  organizacion_id uuid not null references public.organizaciones(id) on delete cascade,
  clave text not null,
  anio int not null,
  ultimo int not null default 0,
  primary key (organizacion_id, clave, anio)
);

-- Reserva el siguiente número de forma atómica (bloqueo de fila).
create or replace function public.siguiente_consecutivo(org uuid, clave_formato text, anio_doc int default extract(year from now())::int)
returns int
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  n int;
begin
  if not public.tiene_rol(org, array['admin', 'supervisor', 'tecnico']) then
    raise exception 'Sin permiso para generar consecutivos en esta organización' using errcode = '42501';
  end if;
  insert into public.consecutivos as c (organizacion_id, clave, anio, ultimo)
  values (org, clave_formato, anio_doc, 1)
  on conflict (organizacion_id, clave, anio) do update set ultimo = c.ultimo + 1
  returning ultimo into n;
  return n;
end;
$$;

-- ---------------------------------------------------------------------------
-- Auditoría (solo inserción, vía función)
-- ---------------------------------------------------------------------------
create table public.auditoria (
  id bigint generated always as identity primary key,
  organizacion_id uuid not null references public.organizaciones(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  accion text not null,
  entidad text not null,
  entidad_id uuid,
  detalle jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index auditoria_org_fecha_idx on public.auditoria (organizacion_id, created_at desc);

create or replace function public.registrar_auditoria(org uuid, accion text, entidad text, entidad_id uuid, detalle jsonb default '{}'::jsonb)
returns void
language sql
security definer
set search_path = pg_catalog, public
as $$
  insert into public.auditoria (organizacion_id, actor_id, accion, entidad, entidad_id, detalle)
  values (org, auth.uid(), accion, entidad, entidad_id, coalesce(detalle, '{}'::jsonb))
$$;

-- ---------------------------------------------------------------------------
-- Notificaciones in-app: a un usuario concreto o a todo un rol de la org
-- ---------------------------------------------------------------------------
create table public.notificaciones (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references public.organizaciones(id) on delete cascade,
  usuario_id uuid references auth.users(id) on delete cascade,
  rol text check (rol in ('admin', 'supervisor', 'tecnico', 'cliente')),
  texto text not null,
  documento_id uuid,
  leida boolean not null default false,
  created_at timestamptz not null default now(),
  constraint notificaciones_destino_chk check (usuario_id is not null or rol is not null)
);

create index notificaciones_org_idx on public.notificaciones (organizacion_id, created_at desc);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.organizaciones enable row level security;
alter table public.perfiles enable row level security;
alter table public.clientes enable row level security;
alter table public.sitios enable row level security;
alter table public.miembros enable row level security;
alter table public.consecutivos enable row level security;
alter table public.auditoria enable row level security;
alter table public.notificaciones enable row level security;

create policy org_ver on public.organizaciones for select to authenticated
  using (public.es_miembro(id));
create policy org_editar on public.organizaciones for update to authenticated
  using (public.tiene_rol(id, array['admin'])) with check (public.tiene_rol(id, array['admin']));

create policy perfil_ver on public.perfiles for select to authenticated
  using (id = auth.uid() or public.comparte_org(id));
create policy perfil_editar on public.perfiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- Personal interno ve todos los clientes; un usuario cliente solo el suyo
create policy clientes_ver on public.clientes for select to authenticated
  using (public.tiene_rol(organizacion_id, array['admin', 'supervisor', 'tecnico']) or id = public.cliente_de(organizacion_id));
create policy clientes_escribir on public.clientes for all to authenticated
  using (public.tiene_rol(organizacion_id, array['admin', 'supervisor']))
  with check (public.tiene_rol(organizacion_id, array['admin', 'supervisor']));

create policy sitios_ver on public.sitios for select to authenticated
  using (public.tiene_rol(organizacion_id, array['admin', 'supervisor', 'tecnico']) or cliente_id = public.cliente_de(organizacion_id));
create policy sitios_escribir on public.sitios for all to authenticated
  using (public.tiene_rol(organizacion_id, array['admin', 'supervisor']))
  with check (public.tiene_rol(organizacion_id, array['admin', 'supervisor']));

create policy miembros_ver on public.miembros for select to authenticated
  using (usuario_id = auth.uid() or public.tiene_rol(organizacion_id, array['admin', 'supervisor', 'tecnico']));
create policy miembros_escribir on public.miembros for all to authenticated
  using (public.tiene_rol(organizacion_id, array['admin']))
  with check (public.tiene_rol(organizacion_id, array['admin']));

-- consecutivos: sin políticas → solo accesible vía siguiente_consecutivo()

create policy auditoria_ver on public.auditoria for select to authenticated
  using (public.tiene_rol(organizacion_id, array['admin']));

create policy notif_ver on public.notificaciones for select to authenticated
  using (public.es_miembro(organizacion_id) and (usuario_id = auth.uid() or (usuario_id is null and rol = public.rol_en(organizacion_id))));
create policy notif_marcar on public.notificaciones for update to authenticated
  using (public.es_miembro(organizacion_id) and (usuario_id = auth.uid() or (usuario_id is null and rol = public.rol_en(organizacion_id))))
  with check (public.es_miembro(organizacion_id));

-- ---------------------------------------------------------------------------
-- Permisos de ejecución de funciones
-- ---------------------------------------------------------------------------
revoke execute on function public.rol_en(uuid), public.es_miembro(uuid), public.tiene_rol(uuid, text[]),
  public.cliente_de(uuid), public.comparte_org(uuid), public.siguiente_consecutivo(uuid, text, int),
  public.registrar_auditoria(uuid, text, text, uuid, jsonb), public.touch_updated_at()
  from public, anon;
grant execute on function public.rol_en(uuid), public.es_miembro(uuid), public.tiene_rol(uuid, text[]),
  public.cliente_de(uuid), public.comparte_org(uuid), public.siguiente_consecutivo(uuid, text, int)
  to authenticated;
-- registrar_auditoria solo la usan otras funciones/triggers internos
revoke execute on function public.registrar_auditoria(uuid, text, text, uuid, jsonb) from authenticated;

-- ======================== supabase/migrations/0002_operacion.sql
-- ============================================================================
-- FormatoDigital — 0002 Operación: formatos, órdenes de servicio y documentos
--
-- La ORDEN DE SERVICIO es el eje que une los módulos: de ella cuelgan los
-- permisos de trabajo, los reportes técnicos (con su registro fotográfico),
-- los gastos y las cuentas de cobro.
--
-- Los documentos guardan el contenido del formato en `datos` (jsonb), así la
-- plataforma admite formatos nuevos por empresa sin cambiar el esquema; la
-- estructura de cada formato la valida la aplicación.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Formatos habilitados por organización (control documental)
-- ---------------------------------------------------------------------------
create table public.formatos (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references public.organizaciones(id) on delete cascade,
  clave text not null check (clave ~ '^[a-z_]{3,40}$'),          -- reporte, permiso, cuenta_cobro, gasto…
  codigo text not null,                                          -- FO-GSST-22
  nombre text not null,                                          -- Formato de reporte técnico
  version text not null default '01',
  fecha_version date,
  prefijo text not null check (prefijo ~ '^[A-Z]{1,5}$'),          -- RT, PT, CC…
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  unique (organizacion_id, clave)
);

-- ---------------------------------------------------------------------------
-- Órdenes de servicio
-- ---------------------------------------------------------------------------
create table public.ordenes_servicio (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references public.organizaciones(id) on delete cascade,
  codigo text not null,
  cliente_id uuid not null references public.clientes(id),
  sitio_id uuid references public.sitios(id),
  titulo text not null,
  descripcion text not null default '',
  estado text not null default 'abierta'
    check (estado in ('abierta', 'en_ejecucion', 'cerrada', 'facturada', 'anulada')),
  responsable_id uuid references auth.users(id),
  fecha_programada date,
  creado_por uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organizacion_id, codigo)
);

create index ordenes_org_idx on public.ordenes_servicio (organizacion_id, created_at desc);
create index ordenes_cliente_idx on public.ordenes_servicio (cliente_id);
create trigger trg_ordenes_touch before update on public.ordenes_servicio
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Documentos (instancias de un formato: un reporte, un permiso…)
-- ---------------------------------------------------------------------------
create table public.documentos (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references public.organizaciones(id) on delete cascade,
  formato_id uuid not null references public.formatos(id),
  orden_id uuid references public.ordenes_servicio(id) on delete set null,
  cliente_id uuid references public.clientes(id),
  codigo text not null,
  consecutivo int not null,
  estado text not null default 'borrador'
    check (estado in ('borrador', 'en_revision', 'aprobado', 'rechazado', 'cerrado')),
  autor_id uuid not null default auth.uid() references auth.users(id),
  datos jsonb not null default '{}'::jsonb,
  motivo_rechazo text,
  enviado_at timestamptz,
  aprobado_at timestamptz,
  aprobado_por uuid references auth.users(id),
  cerrado_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organizacion_id, codigo)
);

create index documentos_org_idx on public.documentos (organizacion_id, created_at desc);
create index documentos_orden_idx on public.documentos (orden_id);
create index documentos_cliente_idx on public.documentos (cliente_id);
create index documentos_estado_idx on public.documentos (organizacion_id, estado);
create trigger trg_documentos_touch before update on public.documentos
  for each row execute function public.touch_updated_at();

-- Historial visible en la pantalla del documento (trazabilidad)
create table public.documento_eventos (
  id bigint generated always as identity primary key,
  organizacion_id uuid not null references public.organizaciones(id) on delete cascade,
  documento_id uuid not null references public.documentos(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  actor_nombre text not null default '',
  accion text not null,
  detalle text,
  created_at timestamptz not null default now()
);

create index documento_eventos_doc_idx on public.documento_eventos (documento_id, created_at);

-- ---------------------------------------------------------------------------
-- Reglas del flujo: transiciones válidas, bloqueo del contenido y trazabilidad
-- ---------------------------------------------------------------------------
create or replace function public.documentos_flujo()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  rol text := public.rol_en(new.organizacion_id);
  revisor boolean := rol in ('admin', 'supervisor');
  es_autor boolean := new.autor_id = auth.uid();
  accion text;
begin
  -- La organización, el formato, el código y el autor no cambian
  if new.organizacion_id <> old.organizacion_id or new.formato_id <> old.formato_id
     or new.codigo <> old.codigo or new.autor_id <> old.autor_id then
    raise exception 'No se puede cambiar la organización, el formato, el código ni el autor' using errcode = '42501';
  end if;

  -- Contenido editable solo en borrador/rechazado; al cerrar se permite
  -- completar el cierre (permiso) o la firma del cliente (reporte).
  if new.datos is distinct from old.datos
     and old.estado not in ('borrador', 'rechazado')
     and not (old.estado = 'aprobado' and new.estado = 'cerrado') then
    raise exception 'El documento está bloqueado: después de enviarse no se puede modificar' using errcode = '42501';
  end if;

  if new.estado <> old.estado then
    if old.estado in ('borrador', 'rechazado') and new.estado = 'en_revision' and (es_autor or revisor) then
      new.enviado_at := now(); new.motivo_rechazo := null; accion := 'Envió a revisión';
    elsif old.estado = 'rechazado' and new.estado = 'borrador' and (es_autor or revisor) then
      accion := 'Volvió a borrador';
    elsif old.estado = 'en_revision' and new.estado = 'aprobado' and revisor then
      new.aprobado_at := now(); new.aprobado_por := auth.uid(); accion := 'Aprobó';
    elsif old.estado = 'en_revision' and new.estado = 'rechazado' and revisor then
      if coalesce(trim(new.motivo_rechazo), '') = '' then
        raise exception 'El rechazo requiere un motivo' using errcode = '23514';
      end if;
      accion := 'Rechazó';
    elsif old.estado = 'aprobado' and new.estado = 'cerrado' and revisor then
      new.cerrado_at := now(); accion := 'Cerró';
    elsif old.estado = 'aprobado' and new.estado = 'cerrado'
          and current_setting('fd.cierre_por_enlace', true) = 'si'
          and new.datos is not distinct from old.datos
          and exists (select 1 from public.firmas f
                      where f.documento_id = new.id and f.campo = 'firmaCliente' and f.origen = 'enlace') then
      -- Cierre autorizado por la firma remota del cliente (ver firmar_con_enlace)
      new.cerrado_at := now(); accion := 'Cerró con la firma del cliente';
    else
      raise exception 'Transición no permitida: % → % para el rol %', old.estado, new.estado, coalesce(rol, 'sin rol')
        using errcode = '42501';
    end if;

    insert into public.documento_eventos (organizacion_id, documento_id, actor_id, actor_nombre, accion, detalle)
    values (new.organizacion_id, new.id, auth.uid(),
            coalesce((select nombre from public.perfiles where id = auth.uid()), nullif(current_setting('fd.actor_nombre', true), ''), ''),
            accion, case when new.estado = 'rechazado' then new.motivo_rechazo end);
    perform public.registrar_auditoria(new.organizacion_id, accion, 'documento', new.id, jsonb_build_object('codigo', new.codigo));
  end if;

  return new;
end;
$$;

create trigger trg_documentos_flujo before update on public.documentos
  for each row execute function public.documentos_flujo();

-- Al crear: estado inicial borrador y primer evento del historial
create or replace function public.documentos_creado()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  insert into public.documento_eventos (organizacion_id, documento_id, actor_id, actor_nombre, accion)
  values (new.organizacion_id, new.id, auth.uid(),
          coalesce((select nombre from public.perfiles where id = auth.uid()), ''), 'Creó el documento');
  perform public.registrar_auditoria(new.organizacion_id, 'Creó', 'documento', new.id, jsonb_build_object('codigo', new.codigo));
  return new;
end;
$$;

create trigger trg_documentos_creado after insert on public.documentos
  for each row execute function public.documentos_creado();

-- ---------------------------------------------------------------------------
-- Crear un documento con su código consecutivo en una sola llamada
-- ---------------------------------------------------------------------------
create or replace function public.crear_documento(org uuid, clave_formato text, datos jsonb default '{}'::jsonb,
                                                   orden uuid default null, cliente uuid default null)
returns public.documentos
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  f public.formatos;
  n int;
  anio int := extract(year from now())::int;
  doc public.documentos;
begin
  select * into f from public.formatos where organizacion_id = org and clave = clave_formato and activo;
  if not found then
    raise exception 'Formato % no habilitado en esta organización', clave_formato using errcode = 'P0002';
  end if;
  n := public.siguiente_consecutivo(org, clave_formato, anio);
  insert into public.documentos (organizacion_id, formato_id, orden_id, cliente_id, codigo, consecutivo, datos)
  values (org, f.id, orden, cliente, format('%s-%s-%s', f.prefijo, lpad(n::text, 3, '0'), right(anio::text, 2)), n, coalesce(datos, '{}'::jsonb))
  returning * into doc;
  return doc;
end;
$$;

-- ---------------------------------------------------------------------------
-- Firmas: en sitio (en el equipo del técnico), por portal o por enlace remoto
-- ---------------------------------------------------------------------------
create table public.firmas (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references public.organizaciones(id) on delete cascade,
  documento_id uuid not null references public.documentos(id) on delete cascade,
  campo text not null,                          -- firmaTecnico, firmaCliente, ejecutor:0…
  firmante_nombre text not null,
  firmante_usuario_id uuid references auth.users(id) on delete set null,
  imagen text not null,                         -- PNG en data URL (firmas pesan pocos KB)
  origen text not null check (origen in ('en_sitio', 'portal', 'enlace')),
  firmado_at timestamptz not null default now(),
  unique (documento_id, campo)
);

-- Enlaces de firma remota: el cliente firma sin cuenta, desde el correo o WhatsApp.
-- Se guarda solo el hash del token; caducan y se usan una vez.
create table public.enlaces_firma (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references public.organizaciones(id) on delete cascade,
  documento_id uuid not null references public.documentos(id) on delete cascade,
  campo text not null default 'firmaCliente',
  token_hash text not null unique,
  correo_destino text not null default '',
  expira_at timestamptz not null default now() + interval '7 days',
  usado_at timestamptz,
  creado_por uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now()
);

-- Genera un enlace y devuelve el token en claro (única vez que se ve)
create or replace function public.crear_enlace_firma(doc uuid, correo text default '', campo_firma text default 'firmaCliente')
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, extensions
as $$
declare
  d public.documentos;
  token text := encode(gen_random_bytes(24), 'hex');
begin
  select * into d from public.documentos where id = doc and deleted_at is null;
  if not found or not public.tiene_rol(d.organizacion_id, array['admin', 'supervisor', 'tecnico']) then
    raise exception 'Documento no disponible' using errcode = '42501';
  end if;
  if d.estado not in ('aprobado', 'en_revision') then
    raise exception 'Solo se puede pedir la firma de un documento enviado o aprobado' using errcode = '23514';
  end if;
  insert into public.enlaces_firma (organizacion_id, documento_id, campo, token_hash, correo_destino)
  values (d.organizacion_id, d.id, campo_firma, encode(digest(token, 'sha256'), 'hex'), coalesce(correo, ''));
  perform public.registrar_auditoria(d.organizacion_id, 'Solicitó firma remota', 'documento', d.id, jsonb_build_object('correo', correo));
  return token;
end;
$$;

-- Lo que ve quien abre el enlace (sin sesión): datos del documento para firmar
create or replace function public.documento_por_enlace(token text)
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog, public, extensions
as $$
  select jsonb_build_object(
    'codigo', d.codigo, 'formato', f.clave, 'formato_codigo', f.codigo, 'formato_nombre', f.nombre,
    'organizacion', o.nombre, 'logo', o.logo_url, 'datos', d.datos, 'campo', e.campo, 'expira_at', e.expira_at)
  from public.enlaces_firma e
  join public.documentos d on d.id = e.documento_id
  join public.formatos f on f.id = d.formato_id
  join public.organizaciones o on o.id = d.organizacion_id
  where e.token_hash = encode(digest(token, 'sha256'), 'hex')
    and e.usado_at is null and e.expira_at > now() and d.deleted_at is null
$$;

-- Firma con el enlace: guarda la firma, marca el enlace como usado y, si es la
-- firma del cliente sobre un documento aprobado, lo cierra.
create or replace function public.firmar_con_enlace(token text, nombre text, imagen text)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, extensions
as $$
declare
  e public.enlaces_firma;
  d public.documentos;
begin
  if coalesce(trim(nombre), '') = '' or coalesce(imagen, '') not like 'data:image/png;base64,%' then
    raise exception 'Nombre y firma son obligatorios' using errcode = '23514';
  end if;
  if length(imagen) > 300000 then
    raise exception 'La imagen de la firma es demasiado grande' using errcode = '23514';
  end if;
  select * into e from public.enlaces_firma
  where token_hash = encode(digest(token, 'sha256'), 'hex') and usado_at is null and expira_at > now()
  for update;
  if not found then
    raise exception 'El enlace no es válido o ya caducó' using errcode = '42501';
  end if;
  select * into d from public.documentos where id = e.documento_id for update;

  insert into public.firmas (organizacion_id, documento_id, campo, firmante_nombre, imagen, origen)
  values (e.organizacion_id, e.documento_id, e.campo, trim(nombre), imagen, 'enlace')
  on conflict (documento_id, campo) do update
    set firmante_nombre = excluded.firmante_nombre, imagen = excluded.imagen, origen = 'enlace', firmado_at = now();
  update public.enlaces_firma set usado_at = now() where id = e.id;

  insert into public.documento_eventos (organizacion_id, documento_id, actor_nombre, accion, detalle)
  values (e.organizacion_id, e.documento_id, trim(nombre), 'Firmó por enlace', e.campo);

  -- Cierre automático del reporte aprobado cuando firma el cliente
  if e.campo = 'firmaCliente' and d.estado = 'aprobado' then
    -- El trigger de flujo exige rol revisor; este cierre lo autoriza la firma
    -- por enlace recién guardada (el trigger verifica que exista).
    perform set_config('fd.cierre_por_enlace', 'si', true);
    perform set_config('fd.actor_nombre', trim(nombre), true);
    update public.documentos set estado = 'cerrado' where id = d.id;
    perform set_config('fd.cierre_por_enlace', '', true);
    return 'cerrado';
  end if;
  return 'firmado';
end;
$$;

-- ---------------------------------------------------------------------------
-- Archivos: fotos del registro fotográfico, soportes de gastos, PDFs.
-- El binario vive en Storage; aquí la ruta y los metadatos.
-- ---------------------------------------------------------------------------
create table public.archivos (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references public.organizaciones(id) on delete cascade,
  documento_id uuid references public.documentos(id) on delete cascade,
  orden_id uuid references public.ordenes_servicio(id) on delete cascade,
  tipo text not null check (tipo in ('foto', 'soporte', 'pdf')),
  ruta text not null,                            -- {organizacion_id}/{documento_id}/{archivo}
  descripcion text not null default '',
  etiqueta text check (etiqueta in ('antes', 'despues')),
  posicion int not null default 0,
  creado_por uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  constraint archivos_destino_chk check (documento_id is not null or orden_id is not null)
);

create index archivos_documento_idx on public.archivos (documento_id, posicion);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.formatos enable row level security;
alter table public.ordenes_servicio enable row level security;
alter table public.documentos enable row level security;
alter table public.documento_eventos enable row level security;
alter table public.firmas enable row level security;
alter table public.enlaces_firma enable row level security;
alter table public.archivos enable row level security;

create policy formatos_ver on public.formatos for select to authenticated
  using (public.es_miembro(organizacion_id));
create policy formatos_escribir on public.formatos for all to authenticated
  using (public.tiene_rol(organizacion_id, array['admin'])) with check (public.tiene_rol(organizacion_id, array['admin']));

create policy ordenes_ver on public.ordenes_servicio for select to authenticated
  using (public.tiene_rol(organizacion_id, array['admin', 'supervisor', 'tecnico']) or cliente_id = public.cliente_de(organizacion_id));
create policy ordenes_crear on public.ordenes_servicio for insert to authenticated
  with check (public.tiene_rol(organizacion_id, array['admin', 'supervisor', 'tecnico']));
create policy ordenes_editar on public.ordenes_servicio for update to authenticated
  using (public.tiene_rol(organizacion_id, array['admin', 'supervisor']) or (responsable_id = auth.uid() and public.es_miembro(organizacion_id)))
  with check (public.es_miembro(organizacion_id));

-- Revisores ven todo; el técnico, lo suyo; el cliente, lo de su empresa ya enviado
create policy documentos_ver on public.documentos for select to authenticated
  using (
    deleted_at is null and (
      public.tiene_rol(organizacion_id, array['admin', 'supervisor'])
      or (autor_id = auth.uid() and public.es_miembro(organizacion_id))
      or (cliente_id = public.cliente_de(organizacion_id) and estado in ('aprobado', 'cerrado'))
    )
  );
create policy documentos_crear on public.documentos for insert to authenticated
  with check (autor_id = auth.uid() and public.tiene_rol(organizacion_id, array['admin', 'supervisor', 'tecnico']));
create policy documentos_editar on public.documentos for update to authenticated
  using (public.tiene_rol(organizacion_id, array['admin', 'supervisor']) or (autor_id = auth.uid() and public.es_miembro(organizacion_id)))
  with check (public.es_miembro(organizacion_id));

-- Eventos, firmas y archivos: visibles si el documento lo es (la subconsulta aplica RLS)
create policy eventos_ver on public.documento_eventos for select to authenticated
  using (exists (select 1 from public.documentos d where d.id = documento_id));

create policy firmas_ver on public.firmas for select to authenticated
  using (exists (select 1 from public.documentos d where d.id = documento_id));
create policy firmas_crear on public.firmas for insert to authenticated
  with check (
    public.es_miembro(organizacion_id)
    and exists (select 1 from public.documentos d where d.id = documento_id and d.organizacion_id = organizacion_id)
  );
create policy firmas_actualizar on public.firmas for update to authenticated
  using (public.tiene_rol(organizacion_id, array['admin', 'supervisor', 'tecnico']))
  with check (public.tiene_rol(organizacion_id, array['admin', 'supervisor', 'tecnico']));

create policy enlaces_ver on public.enlaces_firma for select to authenticated
  using (public.tiene_rol(organizacion_id, array['admin', 'supervisor']));

create policy archivos_ver on public.archivos for select to authenticated
  using (
    (documento_id is not null and exists (select 1 from public.documentos d where d.id = documento_id))
    or (orden_id is not null and exists (select 1 from public.ordenes_servicio o where o.id = orden_id))
  );
create policy archivos_crear on public.archivos for insert to authenticated
  with check (public.tiene_rol(organizacion_id, array['admin', 'supervisor', 'tecnico']) and creado_por = auth.uid());
create policy archivos_borrar on public.archivos for delete to authenticated
  using (public.tiene_rol(organizacion_id, array['admin', 'supervisor']) or creado_por = auth.uid());

-- ---------------------------------------------------------------------------
-- Permisos de ejecución
-- ---------------------------------------------------------------------------
revoke execute on function public.documentos_flujo(), public.documentos_creado(),
  public.crear_documento(uuid, text, jsonb, uuid, uuid), public.crear_enlace_firma(uuid, text, text),
  public.documento_por_enlace(text), public.firmar_con_enlace(text, text, text)
  from public;
grant execute on function public.crear_documento(uuid, text, jsonb, uuid, uuid), public.crear_enlace_firma(uuid, text, text)
  to authenticated;
-- El enlace de firma funciona sin sesión
grant execute on function public.documento_por_enlace(text), public.firmar_con_enlace(text, text, text)
  to anon, authenticated;

-- ======================== supabase/migrations/0003_finanzas.sql
-- ============================================================================
-- FormatoDigital — 0003 Finanzas: gastos y cuentas de cobro
--
-- Ambos cuelgan de la orden de servicio, de modo que cada trabajo muestra lo
-- que costó (gastos) y lo que se cobró (cuentas de cobro).
--
-- GASTOS: estructura provisional. Se ajustará al formato que envíe SOTEC; los
-- campos propios del formato van en `datos`.
-- CUENTAS DE COBRO: la empresa (SOTEC) le cobra a su cliente por el servicio.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Gastos
-- ---------------------------------------------------------------------------
create table public.gastos (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references public.organizaciones(id) on delete cascade,
  orden_id uuid references public.ordenes_servicio(id) on delete set null,
  tecnico_id uuid not null default auth.uid() references auth.users(id),
  fecha date not null default current_date,
  categoria text not null check (categoria in ('materiales', 'transporte', 'alimentacion', 'hospedaje', 'herramienta', 'otro')),
  descripcion text not null,
  valor numeric(14, 2) not null check (valor > 0),
  soporte_id uuid references public.archivos(id) on delete set null,
  datos jsonb not null default '{}'::jsonb,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'aprobado', 'rechazado', 'reembolsado')),
  motivo_rechazo text,
  revisado_por uuid references auth.users(id),
  revisado_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index gastos_org_idx on public.gastos (organizacion_id, fecha desc);
create index gastos_orden_idx on public.gastos (orden_id);
create trigger trg_gastos_touch before update on public.gastos
  for each row execute function public.touch_updated_at();

-- Reglas: el técnico edita su gasto mientras está pendiente; aprobar o
-- rechazar es del supervisor/admin y deja constancia de quién y cuándo.
create or replace function public.gastos_flujo()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  revisor boolean := public.tiene_rol(new.organizacion_id, array['admin', 'supervisor']);
begin
  if new.organizacion_id <> old.organizacion_id or new.tecnico_id <> old.tecnico_id then
    raise exception 'No se puede cambiar la organización ni el técnico del gasto' using errcode = '42501';
  end if;
  if new.estado <> old.estado then
    if not revisor then
      raise exception 'Solo un supervisor o administrador cambia el estado de un gasto' using errcode = '42501';
    end if;
    if new.estado = 'rechazado' and coalesce(trim(new.motivo_rechazo), '') = '' then
      raise exception 'El rechazo requiere un motivo' using errcode = '23514';
    end if;
    new.revisado_por := auth.uid();
    new.revisado_at := now();
    perform public.registrar_auditoria(new.organizacion_id, 'Gasto ' || new.estado, 'gasto', new.id, jsonb_build_object('valor', new.valor));
  elsif old.estado <> 'pendiente' and not revisor then
    raise exception 'El gasto ya fue revisado y no se puede modificar' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger trg_gastos_flujo before update on public.gastos
  for each row execute function public.gastos_flujo();

-- ---------------------------------------------------------------------------
-- Cuentas de cobro (la empresa le cobra a su cliente)
-- ---------------------------------------------------------------------------
create table public.cuentas_cobro (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references public.organizaciones(id) on delete cascade,
  orden_id uuid references public.ordenes_servicio(id) on delete set null,
  cliente_id uuid not null references public.clientes(id),
  codigo text not null,
  consecutivo int not null,
  fecha date not null default current_date,
  concepto text not null,
  subtotal numeric(14, 2) not null default 0 check (subtotal >= 0),
  iva numeric(14, 2) not null default 0 check (iva >= 0),
  total numeric(14, 2) generated always as (subtotal + iva) stored,
  valor_en_letras text not null default '',
  datos jsonb not null default '{}'::jsonb,       -- condiciones de pago, cuenta bancaria, notas…
  estado text not null default 'borrador' check (estado in ('borrador', 'emitida', 'enviada', 'pagada', 'anulada')),
  creado_por uuid not null default auth.uid() references auth.users(id),
  emitida_at timestamptz,
  pagada_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organizacion_id, codigo)
);

create index cuentas_cobro_org_idx on public.cuentas_cobro (organizacion_id, fecha desc);
create index cuentas_cobro_cliente_idx on public.cuentas_cobro (cliente_id);
create trigger trg_cuentas_cobro_touch before update on public.cuentas_cobro
  for each row execute function public.touch_updated_at();

-- Ítems: líneas de la cuenta; pueden referenciar el reporte técnico que respaldan
create table public.cuenta_cobro_items (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references public.organizaciones(id) on delete cascade,
  cuenta_id uuid not null references public.cuentas_cobro(id) on delete cascade,
  documento_id uuid references public.documentos(id) on delete set null,
  descripcion text not null,
  cantidad numeric(10, 2) not null default 1 check (cantidad > 0),
  valor_unitario numeric(14, 2) not null check (valor_unitario >= 0),
  total numeric(14, 2) generated always as (cantidad * valor_unitario) stored,
  posicion int not null default 0
);

create index cuenta_items_cuenta_idx on public.cuenta_cobro_items (cuenta_id, posicion);

-- Recalcula el subtotal de la cuenta cuando cambian sus ítems
create or replace function public.cuentas_cobro_recalcular()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  cid uuid := coalesce(new.cuenta_id, old.cuenta_id);
begin
  update public.cuentas_cobro
  set subtotal = coalesce((select sum(total) from public.cuenta_cobro_items where cuenta_id = cid), 0)
  where id = cid;
  return null;
end;
$$;

create trigger trg_cuenta_items_recalcular after insert or update or delete on public.cuenta_cobro_items
  for each row execute function public.cuentas_cobro_recalcular();

-- Una cuenta emitida ya no cambia de contenido (solo avanza de estado)
create or replace function public.cuentas_cobro_flujo()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if new.organizacion_id <> old.organizacion_id or new.codigo <> old.codigo then
    raise exception 'No se puede cambiar la organización ni el código' using errcode = '42501';
  end if;
  if old.estado <> 'borrador'
     and (new.concepto, new.cliente_id, new.iva, new.datos) is distinct from (old.concepto, old.cliente_id, old.iva, old.datos) then
    raise exception 'La cuenta de cobro ya fue emitida y no se puede modificar' using errcode = '42501';
  end if;
  if new.estado <> old.estado then
    if not ((old.estado = 'borrador' and new.estado = 'emitida')
         or (old.estado = 'emitida' and new.estado in ('enviada', 'pagada', 'anulada'))
         or (old.estado = 'enviada' and new.estado in ('pagada', 'anulada'))) then
      raise exception 'Transición no permitida: % → %', old.estado, new.estado using errcode = '42501';
    end if;
    if new.estado = 'emitida' then new.emitida_at := now(); end if;
    if new.estado = 'pagada' then new.pagada_at := now(); end if;
    perform public.registrar_auditoria(new.organizacion_id, 'Cuenta de cobro ' || new.estado, 'cuenta_cobro', new.id, jsonb_build_object('codigo', new.codigo));
  end if;
  return new;
end;
$$;

create trigger trg_cuentas_cobro_flujo before update on public.cuentas_cobro
  for each row execute function public.cuentas_cobro_flujo();

-- Los ítems solo se editan mientras la cuenta es borrador
create or replace function public.cuenta_items_bloqueo()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if (select estado from public.cuentas_cobro where id = coalesce(new.cuenta_id, old.cuenta_id)) <> 'borrador' then
    raise exception 'La cuenta de cobro ya fue emitida y no se puede modificar' using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger trg_cuenta_items_bloqueo before insert or update or delete on public.cuenta_cobro_items
  for each row execute function public.cuenta_items_bloqueo();

-- Crea la cuenta con su consecutivo (clave de formato: cuenta_cobro)
create or replace function public.crear_cuenta_cobro(org uuid, cliente uuid, concepto text, orden uuid default null)
returns public.cuentas_cobro
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  f public.formatos;
  n int;
  anio int := extract(year from now())::int;
  c public.cuentas_cobro;
begin
  select * into f from public.formatos where organizacion_id = org and clave = 'cuenta_cobro' and activo;
  if not found then
    raise exception 'Formato cuenta_cobro no habilitado en esta organización' using errcode = 'P0002';
  end if;
  n := public.siguiente_consecutivo(org, 'cuenta_cobro', anio);
  insert into public.cuentas_cobro (organizacion_id, orden_id, cliente_id, codigo, consecutivo, concepto)
  values (org, orden, cliente, format('%s-%s-%s', f.prefijo, lpad(n::text, 3, '0'), right(anio::text, 2)), n, concepto)
  returning * into c;
  return c;
end;
$$;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.gastos enable row level security;
alter table public.cuentas_cobro enable row level security;
alter table public.cuenta_cobro_items enable row level security;

create policy gastos_ver on public.gastos for select to authenticated
  using (public.tiene_rol(organizacion_id, array['admin', 'supervisor']) or (tecnico_id = auth.uid() and public.es_miembro(organizacion_id)));
create policy gastos_crear on public.gastos for insert to authenticated
  with check (tecnico_id = auth.uid() and estado = 'pendiente' and public.tiene_rol(organizacion_id, array['admin', 'supervisor', 'tecnico']));
create policy gastos_editar on public.gastos for update to authenticated
  using (public.tiene_rol(organizacion_id, array['admin', 'supervisor']) or (tecnico_id = auth.uid() and public.es_miembro(organizacion_id)))
  with check (public.es_miembro(organizacion_id));
create policy gastos_borrar on public.gastos for delete to authenticated
  using (tecnico_id = auth.uid() and estado = 'pendiente');

-- Las cuentas de cobro las maneja la administración; el cliente ve las suyas emitidas
create policy cuentas_ver on public.cuentas_cobro for select to authenticated
  using (public.tiene_rol(organizacion_id, array['admin', 'supervisor'])
         or (cliente_id = public.cliente_de(organizacion_id) and estado in ('emitida', 'enviada', 'pagada')));
create policy cuentas_crear on public.cuentas_cobro for insert to authenticated
  with check (creado_por = auth.uid() and public.tiene_rol(organizacion_id, array['admin', 'supervisor']));
create policy cuentas_editar on public.cuentas_cobro for update to authenticated
  using (public.tiene_rol(organizacion_id, array['admin', 'supervisor']))
  with check (public.tiene_rol(organizacion_id, array['admin', 'supervisor']));

create policy items_ver on public.cuenta_cobro_items for select to authenticated
  using (exists (select 1 from public.cuentas_cobro c where c.id = cuenta_id));
create policy items_escribir on public.cuenta_cobro_items for all to authenticated
  using (public.tiene_rol(organizacion_id, array['admin', 'supervisor']))
  with check (public.tiene_rol(organizacion_id, array['admin', 'supervisor']));

revoke execute on function public.gastos_flujo(), public.cuentas_cobro_recalcular(), public.cuentas_cobro_flujo(),
  public.cuenta_items_bloqueo(), public.crear_cuenta_cobro(uuid, uuid, text, uuid) from public;
grant execute on function public.crear_cuenta_cobro(uuid, uuid, text, uuid) to authenticated;

-- ======================== supabase/migrations/0004_storage.sql
-- ============================================================================
-- FormatoDigital — 0004 Almacenamiento (solo Supabase)
--
-- Bucket privado "archivos": fotos del registro fotográfico, soportes de
-- gastos y PDFs. Ruta: {organizacion_id}/{documento_o_orden_id}/{archivo}.
-- Cada usuario solo accede a la carpeta de las organizaciones de las que es
-- miembro. En un PostgreSQL sin Supabase este archivo no hace nada.
-- ============================================================================
do $migracion$
begin
  if not exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    raise notice 'Sin esquema storage (no es Supabase): se omite 0004_storage';
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('archivos', 'archivos', false, 8 * 1024 * 1024,
          array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
  on conflict (id) do nothing;

  execute $p$
    create policy archivos_leer on storage.objects for select to authenticated
    using (bucket_id = 'archivos' and public.es_miembro(((storage.foldername(name))[1])::uuid))
  $p$;
  execute $p$
    create policy archivos_subir on storage.objects for insert to authenticated
    with check (bucket_id = 'archivos'
                and public.tiene_rol(((storage.foldername(name))[1])::uuid, array['admin', 'supervisor', 'tecnico']))
  $p$;
  execute $p$
    create policy archivos_borrar on storage.objects for delete to authenticated
    using (bucket_id = 'archivos'
           and (owner = auth.uid() or public.tiene_rol(((storage.foldername(name))[1])::uuid, array['admin', 'supervisor'])))
  $p$;
end
$migracion$;

-- ======================== supabase/migrations/0005_auth_perfiles.sql
-- ============================================================================
-- FormatoDigital — 0005 Perfil automático al registrarse
-- Cada usuario nuevo de Supabase Auth recibe su fila en `perfiles`. La
-- pertenencia a una organización (y su rol) la asigna después un admin en
-- `miembros`: registrarse no da acceso a ningún dato.
-- ============================================================================
create or replace function public.crear_perfil()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  insert into public.perfiles (id, email, nombre)
  values (new.id, coalesce(new.email, ''), coalesce(split_part(new.email, '@', 1), ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke execute on function public.crear_perfil() from public, anon, authenticated;

drop trigger if exists trg_crear_perfil on auth.users;
create trigger trg_crear_perfil after insert on auth.users
  for each row execute function public.crear_perfil();

-- ======================== supabase/migrations/0006_endurecer_funciones.sql
-- ============================================================================
-- FormatoDigital — 0006 Endurecimiento (Security Advisor de Supabase)
--
-- Supabase otorga EXECUTE a anon y authenticated en cada función nueva del
-- esquema public; las migraciones anteriores solo lo retiraban de PUBLIC.
--  1. Funciones de trigger: nadie las invoca por la API.
--  2. crear_enlace_firma: solo usuarios con sesión.
--  3. Consecutivos: ya no se reservan por fuera de la creación del documento
--     (evita "quemar" números y dejar huecos en la numeración del SGC).
--     crear_documento y crear_cuenta_cobro pasan a SECURITY DEFINER con sus
--     propias verificaciones de rol y pertenencia.
-- Se mantienen abiertas a propósito: documento_por_enlace y firmar_con_enlace
-- (el cliente firma sin cuenta) y las funciones auxiliares que usan las
-- políticas RLS (rol_en, es_miembro, tiene_rol, cliente_de, comparte_org).
-- ============================================================================

-- 1. Funciones de trigger
revoke execute on function
  public.touch_updated_at(), public.documentos_flujo(), public.documentos_creado(),
  public.gastos_flujo(), public.cuentas_cobro_recalcular(), public.cuentas_cobro_flujo(),
  public.cuenta_items_bloqueo(), public.crear_perfil()
  from public, anon, authenticated;

-- 2. Pedir firma requiere sesión
revoke execute on function public.crear_enlace_firma(uuid, text, text) from anon;
revoke execute on function public.registrar_auditoria(uuid, text, text, uuid, jsonb) from anon, authenticated;

-- 3. Consecutivos solo a través de la creación del documento o la cuenta
revoke execute on function public.siguiente_consecutivo(uuid, text, int) from anon, authenticated;

create or replace function public.crear_documento(org uuid, clave_formato text, datos jsonb default '{}'::jsonb,
                                                   orden uuid default null, cliente uuid default null)
returns public.documentos
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  f public.formatos;
  n int;
  anio int := extract(year from now())::int;
  doc public.documentos;
begin
  if auth.uid() is null or not public.tiene_rol(org, array['admin', 'supervisor', 'tecnico']) then
    raise exception 'Sin permiso para crear documentos en esta organización' using errcode = '42501';
  end if;
  if cliente is not null and not exists (select 1 from public.clientes where id = cliente and organizacion_id = org) then
    raise exception 'El cliente no pertenece a esta organización' using errcode = '42501';
  end if;
  if orden is not null and not exists (select 1 from public.ordenes_servicio where id = orden and organizacion_id = org) then
    raise exception 'La orden no pertenece a esta organización' using errcode = '42501';
  end if;
  select * into f from public.formatos where organizacion_id = org and clave = clave_formato and activo;
  if not found then
    raise exception 'Formato % no habilitado en esta organización', clave_formato using errcode = 'P0002';
  end if;
  n := public.siguiente_consecutivo(org, clave_formato, anio);
  insert into public.documentos (organizacion_id, formato_id, orden_id, cliente_id, codigo, consecutivo, autor_id, datos)
  values (org, f.id, orden, cliente, format('%s-%s-%s', f.prefijo, lpad(n::text, 3, '0'), right(anio::text, 2)), n, auth.uid(), coalesce(datos, '{}'::jsonb))
  returning * into doc;
  return doc;
end;
$$;

create or replace function public.crear_cuenta_cobro(org uuid, cliente uuid, concepto text, orden uuid default null)
returns public.cuentas_cobro
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  f public.formatos;
  n int;
  anio int := extract(year from now())::int;
  c public.cuentas_cobro;
begin
  if auth.uid() is null or not public.tiene_rol(org, array['admin', 'supervisor']) then
    raise exception 'Sin permiso para crear cuentas de cobro en esta organización' using errcode = '42501';
  end if;
  if not exists (select 1 from public.clientes where id = cliente and organizacion_id = org) then
    raise exception 'El cliente no pertenece a esta organización' using errcode = '42501';
  end if;
  if orden is not null and not exists (select 1 from public.ordenes_servicio where id = orden and organizacion_id = org) then
    raise exception 'La orden no pertenece a esta organización' using errcode = '42501';
  end if;
  select * into f from public.formatos where organizacion_id = org and clave = 'cuenta_cobro' and activo;
  if not found then
    raise exception 'Formato cuenta_cobro no habilitado en esta organización' using errcode = 'P0002';
  end if;
  n := public.siguiente_consecutivo(org, 'cuenta_cobro', anio);
  insert into public.cuentas_cobro (organizacion_id, orden_id, cliente_id, codigo, consecutivo, concepto, creado_por)
  values (org, orden, cliente, format('%s-%s-%s', f.prefijo, lpad(n::text, 3, '0'), right(anio::text, 2)), n, concepto, auth.uid())
  returning * into c;
  return c;
end;
$$;

revoke execute on function public.crear_documento(uuid, text, jsonb, uuid, uuid), public.crear_cuenta_cobro(uuid, uuid, text, uuid) from public, anon;
grant execute on function public.crear_documento(uuid, text, jsonb, uuid, uuid), public.crear_cuenta_cobro(uuid, uuid, text, uuid) to authenticated;

-- ======================== supabase/migrations/0007_gastos_como_formato.sql
-- ============================================================================
-- FormatoDigital — 0007 Legalización de gastos como formato (FO-GSST-25)
--
-- SOTEC entregó su formato de gastos: una legalización con varios gastos, sus
-- soportes (foto de cada factura), firma del colaborador y Vo.Bo. Encaja en el
-- modelo general de documentos (flujo, historial, firmas, archivos), así que
-- la tabla provisional `gastos` de 0003 deja de usarse.
-- Los ítems viven en documentos.datos.items y las fotos en `archivos`
-- (tipo 'soporte'), igual que el registro fotográfico del reporte.
-- ============================================================================
drop table if exists public.gastos cascade;
drop function if exists public.gastos_flujo();

insert into public.formatos (organizacion_id, clave, codigo, nombre, version, fecha_version, prefijo)
select o.id, 'gasto', 'FO-GSST-25', 'Formato de legalización y registro de gastos operativos', '01', date '2020-03-01', 'LG'
from public.organizaciones o
where o.slug = 'sotec'
on conflict (organizacion_id, clave) do nothing;

-- ---------------------------------------------------------------------------
-- Formatos internos: el portal del cliente no los muestra (p. ej. los gastos
-- son de la operación interna de la empresa, aunque se carguen a su obra).
-- ---------------------------------------------------------------------------
alter table public.formatos add column if not exists visible_cliente boolean not null default true;
update public.formatos set visible_cliente = false where clave = 'gasto';

drop policy if exists documentos_ver on public.documentos;
create policy documentos_ver on public.documentos for select to authenticated
  using (
    deleted_at is null and (
      public.tiene_rol(organizacion_id, array['admin', 'supervisor'])
      or (autor_id = auth.uid() and public.es_miembro(organizacion_id))
      or (cliente_id = public.cliente_de(organizacion_id) and estado in ('aprobado', 'cerrado')
          and exists (select 1 from public.formatos f where f.id = formato_id and f.visible_cliente))
    )
  );

-- ======================== supabase/migrations/0008_separacion_funciones.sql
-- ============================================================================
-- FormatoDigital — 0008 Separación de funciones y firma por enlace más estricta
-- (hallazgos de las pruebas exploratorias)
--  1. Solo el autor edita el contenido y envía su documento; nadie aprueba ni
--     rechaza lo propio.
--  2. Los enlaces de firma solo se crean para reportes APROBADOS que aún no
--     tienen la firma del cliente.
--  3. Al firmar por enlace se anulan los demás enlaces pendientes del
--     documento, y una firma del cliente ya registrada no se reemplaza.
-- ============================================================================

create or replace function public.documentos_flujo()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  rol text := public.rol_en(new.organizacion_id);
  revisor boolean := rol in ('admin', 'supervisor');
  es_autor boolean := new.autor_id = auth.uid();
  accion text;
begin
  -- La organización, el formato, el código y el autor no cambian
  if new.organizacion_id <> old.organizacion_id or new.formato_id <> old.formato_id
     or new.codigo <> old.codigo or new.autor_id <> old.autor_id then
    raise exception 'No se puede cambiar la organización, el formato, el código ni el autor' using errcode = '42501';
  end if;

  -- Contenido editable solo en borrador/rechazado; al cerrar se permite
  -- completar el cierre (permiso) o la firma del cliente (reporte).
  if new.datos is distinct from old.datos
     and old.estado not in ('borrador', 'rechazado')
     and not (old.estado = 'aprobado' and new.estado = 'cerrado') then
    raise exception 'El documento está bloqueado: después de enviarse no se puede modificar' using errcode = '42501';
  end if;

  -- En borrador o rechazado, el contenido solo lo edita su autor (separación de funciones)
  if new.datos is distinct from old.datos and old.estado in ('borrador', 'rechazado') and not es_autor then
    raise exception 'Solo el autor puede editar el documento' using errcode = '42501';
  end if;

  if new.estado <> old.estado then
    if old.estado in ('borrador', 'rechazado') and new.estado = 'en_revision' and es_autor then
      new.enviado_at := now(); new.motivo_rechazo := null; accion := 'Envió a revisión';
    elsif old.estado = 'rechazado' and new.estado = 'borrador' and es_autor then
      accion := 'Volvió a borrador';
    elsif old.estado = 'en_revision' and new.estado in ('aprobado', 'rechazado') and revisor and es_autor then
      raise exception 'Nadie aprueba ni rechaza su propio documento' using errcode = '42501';
    elsif old.estado = 'en_revision' and new.estado = 'aprobado' and revisor then
      new.aprobado_at := now(); new.aprobado_por := auth.uid(); accion := 'Aprobó';
    elsif old.estado = 'en_revision' and new.estado = 'rechazado' and revisor then
      if coalesce(trim(new.motivo_rechazo), '') = '' then
        raise exception 'El rechazo requiere un motivo' using errcode = '23514';
      end if;
      accion := 'Rechazó';
    elsif old.estado = 'aprobado' and new.estado = 'cerrado' and revisor then
      new.cerrado_at := now(); accion := 'Cerró';
    elsif old.estado = 'aprobado' and new.estado = 'cerrado'
          and current_setting('fd.cierre_por_enlace', true) = 'si'
          and new.datos is not distinct from old.datos
          and exists (select 1 from public.firmas f
                      where f.documento_id = new.id and f.campo = 'firmaCliente' and f.origen = 'enlace') then
      -- Cierre autorizado por la firma remota del cliente (ver firmar_con_enlace)
      new.cerrado_at := now(); accion := 'Cerró con la firma del cliente';
    else
      raise exception 'Transición no permitida: % → % para el rol %', old.estado, new.estado, coalesce(rol, 'sin rol')
        using errcode = '42501';
    end if;

    insert into public.documento_eventos (organizacion_id, documento_id, actor_id, actor_nombre, accion, detalle)
    values (new.organizacion_id, new.id, auth.uid(),
            coalesce((select nombre from public.perfiles where id = auth.uid()), nullif(current_setting('fd.actor_nombre', true), ''), ''),
            accion, case when new.estado = 'rechazado' then new.motivo_rechazo end);
    perform public.registrar_auditoria(new.organizacion_id, accion, 'documento', new.id, jsonb_build_object('codigo', new.codigo));
  end if;

  return new;
end;
$$;

create or replace function public.crear_enlace_firma(doc uuid, correo text default '', campo_firma text default 'firmaCliente')
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, extensions
as $$
declare
  d public.documentos;
  token text := encode(gen_random_bytes(24), 'hex');
begin
  select * into d from public.documentos where id = doc and deleted_at is null;
  if not found or not public.tiene_rol(d.organizacion_id, array['admin', 'supervisor', 'tecnico']) then
    raise exception 'Documento no disponible' using errcode = '42501';
  end if;
  if d.estado <> 'aprobado' then
    raise exception 'Solo se puede pedir la firma del cliente sobre un documento aprobado' using errcode = '23514';
  end if;
  if exists (select 1 from public.firmas f where f.documento_id = d.id and f.campo = campo_firma) then
    raise exception 'El documento ya tiene esa firma' using errcode = '23514';
  end if;
  insert into public.enlaces_firma (organizacion_id, documento_id, campo, token_hash, correo_destino)
  values (d.organizacion_id, d.id, campo_firma, encode(digest(token, 'sha256'), 'hex'), coalesce(correo, ''));
  perform public.registrar_auditoria(d.organizacion_id, 'Solicitó firma remota', 'documento', d.id, jsonb_build_object('correo', correo));
  return token;
end;
$$;

create or replace function public.firmar_con_enlace(token text, nombre text, imagen text)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, extensions
as $$
declare
  e public.enlaces_firma;
  d public.documentos;
begin
  if coalesce(trim(nombre), '') = '' or coalesce(imagen, '') not like 'data:image/png;base64,%' then
    raise exception 'Nombre y firma son obligatorios' using errcode = '23514';
  end if;
  if length(imagen) > 300000 then
    raise exception 'La imagen de la firma es demasiado grande' using errcode = '23514';
  end if;
  select * into e from public.enlaces_firma
  where token_hash = encode(digest(token, 'sha256'), 'hex') and usado_at is null and expira_at > now()
  for update;
  if not found then
    raise exception 'El enlace no es válido o ya caducó' using errcode = '42501';
  end if;
  select * into d from public.documentos where id = e.documento_id for update;
  -- El documento debe seguir aprobado y sin esa firma (pudo cerrarse por otra vía)
  if d.estado <> 'aprobado' or exists (select 1 from public.firmas f where f.documento_id = d.id and f.campo = e.campo) then
    update public.enlaces_firma set usado_at = now() where id = e.id;
    raise exception 'El enlace no es válido o ya caducó' using errcode = '42501';
  end if;

  insert into public.firmas (organizacion_id, documento_id, campo, firmante_nombre, imagen, origen)
  values (e.organizacion_id, e.documento_id, e.campo, trim(nombre), imagen, 'enlace');
  -- Se anulan todos los enlaces pendientes de este documento
  update public.enlaces_firma set usado_at = now() where documento_id = e.documento_id and usado_at is null;

  insert into public.documento_eventos (organizacion_id, documento_id, actor_nombre, accion, detalle)
  values (e.organizacion_id, e.documento_id, trim(nombre), 'Firmó por enlace', e.campo);

  if e.campo = 'firmaCliente' then
    perform set_config('fd.cierre_por_enlace', 'si', true);
    perform set_config('fd.actor_nombre', trim(nombre), true);
    update public.documentos set estado = 'cerrado' where id = d.id;
    perform set_config('fd.cierre_por_enlace', '', true);
    return 'cerrado';
  end if;
  return 'firmado';
end;
$$;

revoke execute on function public.documentos_flujo() from public, anon, authenticated;
revoke execute on function public.crear_enlace_firma(uuid, text, text) from public, anon;
grant execute on function public.crear_enlace_firma(uuid, text, text) to authenticated;
revoke execute on function public.firmar_con_enlace(text, text, text) from public;
grant execute on function public.firmar_con_enlace(text, text, text) to anon, authenticated;

-- ======================== supabase/migrations/0009_proyectos.sql
-- ============================================================================
-- FormatoDigital — 0009 Proyectos y cotizaciones
--  1. Proyectos: cada obra de un cliente (PRY-001-26) agrupa sus documentos
--     (reportes, permisos, gastos, cotizaciones) y sus cuentas de cobro.
--     Miembros internos ven los proyectos de su empresa; el cliente, solo los
--     suyos. Se crean con crear_proyecto (admin y SST) y su consecutivo.
--  2. documentos.proyecto_id y cuentas_cobro.proyecto_id: opcionales, de la
--     misma organización y del mismo cliente; se bloquean con el documento.
--  3. Cotización (COT, visible para el cliente) como formato de documentos.
--  4. firmar_como_cliente: el cliente acepta en su portal (reporte o
--     cotización aprobados) y su firma cierra el documento.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Proyectos
-- ---------------------------------------------------------------------------
create table if not exists public.proyectos (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references public.organizaciones(id) on delete cascade,
  cliente_id uuid not null references public.clientes(id),
  codigo text not null,
  consecutivo int not null,
  nombre text not null check (length(trim(nombre)) > 0),
  sitio text not null default '',
  descripcion text not null default '',
  responsable_id uuid references auth.users(id) on delete set null,
  fecha_inicio date not null default current_date,
  fecha_fin date,
  estado text not null default 'activo' check (estado in ('activo', 'en_pausa', 'cerrado')),
  presupuesto numeric(14, 2) check (presupuesto is null or presupuesto >= 0),
  creado_por uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organizacion_id, codigo),
  constraint proyectos_fechas_chk check (fecha_fin is null or fecha_fin >= fecha_inicio)
);

create index if not exists proyectos_org_idx on public.proyectos (organizacion_id, estado);
create index if not exists proyectos_cliente_idx on public.proyectos (cliente_id);
drop trigger if exists trg_proyectos_touch on public.proyectos;
create trigger trg_proyectos_touch before update on public.proyectos
  for each row execute function public.touch_updated_at();

-- El cliente y el responsable son de la misma organización; el código no cambia
create or replace function public.proyectos_coherencia()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'UPDATE' and (new.organizacion_id <> old.organizacion_id or new.codigo <> old.codigo or new.consecutivo <> old.consecutivo) then
    raise exception 'No se puede cambiar la organización ni el código del proyecto' using errcode = '42501';
  end if;
  if not exists (select 1 from public.clientes c where c.id = new.cliente_id and c.organizacion_id = new.organizacion_id) then
    raise exception 'El cliente no pertenece a esta organización' using errcode = '42501';
  end if;
  if new.responsable_id is not null and not exists (
    select 1 from public.miembros m
    where m.organizacion_id = new.organizacion_id and m.usuario_id = new.responsable_id and m.rol <> 'cliente'
  ) then
    raise exception 'El responsable debe ser del equipo de la organización' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and new.estado <> old.estado then
    if new.estado = 'cerrado' and new.fecha_fin is null then new.fecha_fin := current_date; end if;
    perform public.registrar_auditoria(new.organizacion_id, 'Proyecto ' || new.estado, 'proyecto', new.id, jsonb_build_object('codigo', new.codigo));
  end if;
  return new;
end;
$$;

drop trigger if exists trg_proyectos_coherencia on public.proyectos;
create trigger trg_proyectos_coherencia before insert or update on public.proyectos
  for each row execute function public.proyectos_coherencia();

alter table public.proyectos enable row level security;

drop policy if exists proyectos_ver on public.proyectos;
create policy proyectos_ver on public.proyectos for select to authenticated
  using (
    public.tiene_rol(organizacion_id, array['admin', 'supervisor', 'tecnico'])
    or cliente_id = public.cliente_de(organizacion_id)
  );
-- Se crean solo con crear_proyecto (consecutivo); los editan admin y SST
drop policy if exists proyectos_editar on public.proyectos;
create policy proyectos_editar on public.proyectos for update to authenticated
  using (public.tiene_rol(organizacion_id, array['admin', 'supervisor']))
  with check (public.tiene_rol(organizacion_id, array['admin', 'supervisor']));

create or replace function public.crear_proyecto(org uuid, cliente uuid, nombre text, sitio text default '',
                                                 responsable uuid default null, fecha_inicio date default current_date,
                                                 presupuesto numeric default null, descripcion text default '')
returns public.proyectos
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  n int;
  anio int := extract(year from coalesce(fecha_inicio, current_date))::int;
  prefijo text;
  p public.proyectos;
begin
  if auth.uid() is null or not public.tiene_rol(org, array['admin', 'supervisor']) then
    raise exception 'Sin permiso para crear proyectos en esta organización' using errcode = '42501';
  end if;
  if not exists (select 1 from public.clientes c where c.id = cliente and c.organizacion_id = org) then
    raise exception 'El cliente no pertenece a esta organización' using errcode = '42501';
  end if;
  select coalesce(nullif(o.config->>'prefijoProyecto', ''), 'PRY') into prefijo from public.organizaciones o where o.id = org;
  n := public.siguiente_consecutivo(org, 'proyecto', anio);
  insert into public.proyectos (organizacion_id, cliente_id, codigo, consecutivo, nombre, sitio, responsable_id, fecha_inicio, presupuesto, descripcion, creado_por)
  values (org, cliente, format('%s-%s-%s', prefijo, lpad(n::text, 3, '0'), right(anio::text, 2)), n, trim(nombre), coalesce(sitio, ''),
          coalesce(responsable, auth.uid()), coalesce(fecha_inicio, current_date), presupuesto, coalesce(descripcion, ''), auth.uid())
  returning * into p;
  perform public.registrar_auditoria(org, 'Creó proyecto', 'proyecto', p.id, jsonb_build_object('codigo', p.codigo));
  return p;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Documentos y cuentas de cobro dentro de un proyecto
-- ---------------------------------------------------------------------------
alter table public.documentos add column if not exists proyecto_id uuid references public.proyectos(id) on delete set null;
alter table public.cuentas_cobro add column if not exists proyecto_id uuid references public.proyectos(id) on delete set null;
create index if not exists documentos_proyecto_idx on public.documentos (proyecto_id);
create index if not exists cuentas_cobro_proyecto_idx on public.cuentas_cobro (proyecto_id);

-- Se elimina solo un proyecto vacío (sin documentos ni cuentas); si tiene historial, se cierra
drop policy if exists proyectos_borrar on public.proyectos;
create policy proyectos_borrar on public.proyectos for delete to authenticated
  using (
    public.tiene_rol(organizacion_id, array['admin', 'supervisor'])
    and not exists (select 1 from public.documentos d where d.proyecto_id = proyectos.id)
    and not exists (select 1 from public.cuentas_cobro c where c.proyecto_id = proyectos.id)
  );


-- El proyecto es de la misma organización y del mismo cliente; cambia solo mientras
-- el documento es editable (borrador/rechazado) o la cuenta está en borrador
create or replace function public.proyecto_coherente()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  editable boolean;
begin
  if new.proyecto_id is null then return new; end if;
  if tg_op = 'UPDATE' and new.proyecto_id is not distinct from old.proyecto_id and new.cliente_id is not distinct from old.cliente_id then return new; end if;
  if tg_op = 'UPDATE' and new.proyecto_id is distinct from old.proyecto_id then
    editable := case tg_table_name when 'documentos' then old.estado in ('borrador', 'rechazado') else old.estado = 'borrador' end;
    if not editable then
      raise exception 'El proyecto no se puede cambiar después de enviar o emitir' using errcode = '42501';
    end if;
  end if;
  if not exists (
    select 1 from public.proyectos p
    where p.id = new.proyecto_id and p.organizacion_id = new.organizacion_id
      and (new.cliente_id is null or p.cliente_id = new.cliente_id)
  ) then
    raise exception 'El proyecto no pertenece a esta organización o a este cliente' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_documentos_proyecto on public.documentos;
create trigger trg_documentos_proyecto before insert or update of proyecto_id, cliente_id on public.documentos
  for each row execute function public.proyecto_coherente();
drop trigger if exists trg_cuentas_proyecto on public.cuentas_cobro;
create trigger trg_cuentas_proyecto before insert or update of proyecto_id, cliente_id on public.cuentas_cobro
  for each row execute function public.proyecto_coherente();

-- crear_documento y crear_cuenta_cobro reciben el proyecto (el cliente sale de él si no se indica)
drop function if exists public.crear_documento(uuid, text, jsonb, uuid, uuid);
create or replace function public.crear_documento(org uuid, clave_formato text, datos jsonb default '{}'::jsonb,
                                                   orden uuid default null, cliente uuid default null, proyecto uuid default null)
returns public.documentos
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  f public.formatos;
  n int;
  anio int := extract(year from now())::int;
  doc public.documentos;
  cli uuid := cliente;
begin
  if auth.uid() is null or not public.tiene_rol(org, array['admin', 'supervisor', 'tecnico']) then
    raise exception 'Sin permiso para crear documentos en esta organización' using errcode = '42501';
  end if;
  if proyecto is not null then
    select coalesce(cli, p.cliente_id) into cli from public.proyectos p where p.id = proyecto and p.organizacion_id = org and p.estado <> 'cerrado';
    if not found then
      raise exception 'El proyecto no está abierto en esta organización' using errcode = '42501';
    end if;
  end if;
  if cli is not null and not exists (select 1 from public.clientes where id = cli and organizacion_id = org) then
    raise exception 'El cliente no pertenece a esta organización' using errcode = '42501';
  end if;
  if orden is not null and not exists (select 1 from public.ordenes_servicio where id = orden and organizacion_id = org) then
    raise exception 'La orden no pertenece a esta organización' using errcode = '42501';
  end if;
  select * into f from public.formatos where organizacion_id = org and clave = clave_formato and activo;
  if not found then
    raise exception 'Formato % no habilitado en esta organización', clave_formato using errcode = 'P0002';
  end if;
  n := public.siguiente_consecutivo(org, clave_formato, anio);
  insert into public.documentos (organizacion_id, formato_id, orden_id, cliente_id, proyecto_id, codigo, consecutivo, autor_id, datos)
  values (org, f.id, orden, cli, proyecto, format('%s-%s-%s', f.prefijo, lpad(n::text, 3, '0'), right(anio::text, 2)), n, auth.uid(), coalesce(datos, '{}'::jsonb))
  returning * into doc;
  return doc;
end;
$$;

drop function if exists public.crear_cuenta_cobro(uuid, uuid, text, uuid);
create or replace function public.crear_cuenta_cobro(org uuid, cliente uuid, concepto text, orden uuid default null, proyecto uuid default null)
returns public.cuentas_cobro
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  f public.formatos;
  n int;
  anio int := extract(year from now())::int;
  c public.cuentas_cobro;
  cli uuid := cliente;
begin
  if auth.uid() is null or not public.tiene_rol(org, array['admin', 'supervisor']) then
    raise exception 'Sin permiso para crear cuentas de cobro en esta organización' using errcode = '42501';
  end if;
  if proyecto is not null then
    select coalesce(cli, p.cliente_id) into cli from public.proyectos p where p.id = proyecto and p.organizacion_id = org;
    if not found then
      raise exception 'El proyecto no pertenece a esta organización' using errcode = '42501';
    end if;
  end if;
  if not exists (select 1 from public.clientes where id = cli and organizacion_id = org) then
    raise exception 'El cliente no pertenece a esta organización' using errcode = '42501';
  end if;
  if orden is not null and not exists (select 1 from public.ordenes_servicio where id = orden and organizacion_id = org) then
    raise exception 'La orden no pertenece a esta organización' using errcode = '42501';
  end if;
  select * into f from public.formatos where organizacion_id = org and clave = 'cuenta_cobro' and activo;
  if not found then
    raise exception 'Formato cuenta_cobro no habilitado en esta organización' using errcode = 'P0002';
  end if;
  n := public.siguiente_consecutivo(org, 'cuenta_cobro', anio);
  insert into public.cuentas_cobro (organizacion_id, orden_id, cliente_id, proyecto_id, codigo, consecutivo, concepto, creado_por)
  values (org, orden, cli, proyecto, format('%s-%s-%s', f.prefijo, lpad(n::text, 3, '0'), right(anio::text, 2)), n, concepto, auth.uid())
  returning * into c;
  return c;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Cotización como formato (visible para el cliente) en las organizaciones existentes
-- ---------------------------------------------------------------------------
insert into public.formatos (organizacion_id, clave, codigo, nombre, version, fecha_version, prefijo, visible_cliente)
select o.id, 'cotizacion', 'FO-COM-01', 'Cotización', '01', date '2026-10-01', 'COT', true
from public.organizaciones o
where exists (select 1 from public.formatos f where f.organizacion_id = o.id and f.clave = 'reporte')
on conflict (organizacion_id, clave) do nothing;

-- ---------------------------------------------------------------------------
-- 4. Firma del cliente en su portal: reporte o cotización aprobados de su empresa
-- ---------------------------------------------------------------------------
create or replace function public.documentos_flujo()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  rol text := public.rol_en(new.organizacion_id);
  revisor boolean := rol in ('admin', 'supervisor');
  es_autor boolean := new.autor_id = auth.uid();
  accion text;
begin
  -- La organización, el formato, el código y el autor no cambian
  if new.organizacion_id <> old.organizacion_id or new.formato_id <> old.formato_id
     or new.codigo <> old.codigo or new.autor_id <> old.autor_id then
    raise exception 'No se puede cambiar la organización, el formato, el código ni el autor' using errcode = '42501';
  end if;

  -- Contenido editable solo en borrador/rechazado; al cerrar se permite
  -- completar el cierre (permiso) o la firma del cliente (reporte).
  if new.datos is distinct from old.datos
     and old.estado not in ('borrador', 'rechazado')
     and not (old.estado = 'aprobado' and new.estado = 'cerrado') then
    raise exception 'El documento está bloqueado: después de enviarse no se puede modificar' using errcode = '42501';
  end if;

  -- En borrador o rechazado, el contenido solo lo edita su autor (separación de funciones)
  if new.datos is distinct from old.datos and old.estado in ('borrador', 'rechazado') and not es_autor then
    raise exception 'Solo el autor puede editar el documento' using errcode = '42501';
  end if;

  if new.estado <> old.estado then
    if old.estado in ('borrador', 'rechazado') and new.estado = 'en_revision' and es_autor then
      new.enviado_at := now(); new.motivo_rechazo := null; accion := 'Envió a revisión';
    elsif old.estado = 'rechazado' and new.estado = 'borrador' and es_autor then
      accion := 'Volvió a borrador';
    elsif old.estado = 'en_revision' and new.estado in ('aprobado', 'rechazado') and revisor and es_autor then
      raise exception 'Nadie aprueba ni rechaza su propio documento' using errcode = '42501';
    elsif old.estado = 'en_revision' and new.estado = 'aprobado' and revisor then
      new.aprobado_at := now(); new.aprobado_por := auth.uid(); accion := 'Aprobó';
    elsif old.estado = 'en_revision' and new.estado = 'rechazado' and revisor then
      if coalesce(trim(new.motivo_rechazo), '') = '' then
        raise exception 'El rechazo requiere un motivo' using errcode = '23514';
      end if;
      accion := 'Rechazó';
    elsif old.estado = 'aprobado' and new.estado = 'cerrado' and revisor then
      new.cerrado_at := now(); accion := 'Cerró';
    elsif old.estado = 'aprobado' and new.estado = 'cerrado'
          and current_setting('fd.cierre_por_enlace', true) = 'si'
          and new.datos is not distinct from old.datos
          and exists (select 1 from public.firmas f
                      where f.documento_id = new.id and f.campo = 'firmaCliente' and f.origen = 'enlace') then
      -- Cierre autorizado por la firma remota del cliente (ver firmar_con_enlace)
      new.cerrado_at := now(); accion := 'Cerró con la firma del cliente';
    elsif old.estado = 'aprobado' and new.estado = 'cerrado'
          and current_setting('fd.cierre_por_cliente', true) = 'si'
          and new.datos is not distinct from old.datos
          and exists (select 1 from public.firmas f
                      where f.documento_id = new.id and f.campo = 'firmaCliente' and f.origen = 'portal'
                        and f.firmante_usuario_id = auth.uid()) then
      -- Cierre por la firma del cliente en su portal (ver firmar_como_cliente)
      new.cerrado_at := now(); accion := 'Cerró con la firma del cliente (portal)';
    else
      raise exception 'Transición no permitida: % → % para el rol %', old.estado, new.estado, coalesce(rol, 'sin rol')
        using errcode = '42501';
    end if;

    insert into public.documento_eventos (organizacion_id, documento_id, actor_id, actor_nombre, accion, detalle)
    values (new.organizacion_id, new.id, auth.uid(),
            coalesce((select nombre from public.perfiles where id = auth.uid()), nullif(current_setting('fd.actor_nombre', true), ''), ''),
            accion, case when new.estado = 'rechazado' then new.motivo_rechazo end);
    perform public.registrar_auditoria(new.organizacion_id, accion, 'documento', new.id, jsonb_build_object('codigo', new.codigo));
  end if;

  return new;
end;
$$;

create or replace function public.firmar_como_cliente(doc uuid, nombre text, imagen text)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  d public.documentos;
  v_clave text;
begin
  if coalesce(trim(nombre), '') = '' or coalesce(imagen, '') not like 'data:image/png;base64,%' then
    raise exception 'Nombre y firma son obligatorios' using errcode = '23514';
  end if;
  if length(imagen) > 300000 then
    raise exception 'La imagen de la firma es demasiado grande' using errcode = '23514';
  end if;
  select * into d from public.documentos where id = doc and deleted_at is null for update;
  if not found or d.cliente_id is null or d.cliente_id is distinct from public.cliente_de(d.organizacion_id) then
    raise exception 'Documento no disponible' using errcode = '42501';
  end if;
  select f.clave into v_clave from public.formatos f where f.id = d.formato_id and f.visible_cliente;
  if v_clave is null or v_clave not in ('reporte', 'cotizacion') then
    raise exception 'Este formato no lo firma el cliente' using errcode = '42501';
  end if;
  if d.estado <> 'aprobado' or exists (select 1 from public.firmas f where f.documento_id = d.id and f.campo = 'firmaCliente') then
    raise exception 'El documento no está pendiente de la firma del cliente' using errcode = '23514';
  end if;

  insert into public.firmas (organizacion_id, documento_id, campo, firmante_nombre, firmante_usuario_id, imagen, origen)
  values (d.organizacion_id, d.id, 'firmaCliente', trim(nombre), auth.uid(), imagen, 'portal');
  update public.enlaces_firma set usado_at = now() where documento_id = d.id and usado_at is null;

  perform set_config('fd.cierre_por_cliente', 'si', true);
  update public.documentos set estado = 'cerrado' where id = d.id;
  perform set_config('fd.cierre_por_cliente', '', true);
  return 'cerrado';
end;
$$;

-- Permisos de ejecución (igual que 0006 y 0008)
revoke execute on function public.documentos_flujo(), public.proyectos_coherencia(), public.proyecto_coherente() from public, anon, authenticated;
revoke execute on function public.crear_documento(uuid, text, jsonb, uuid, uuid, uuid), public.crear_cuenta_cobro(uuid, uuid, text, uuid, uuid),
  public.crear_proyecto(uuid, uuid, text, text, uuid, date, numeric, text), public.firmar_como_cliente(uuid, text, text) from public, anon;
grant execute on function public.crear_documento(uuid, text, jsonb, uuid, uuid, uuid), public.crear_cuenta_cobro(uuid, uuid, text, uuid, uuid),
  public.crear_proyecto(uuid, uuid, text, text, uuid, date, numeric, text), public.firmar_como_cliente(uuid, text, text) to authenticated;

-- ======================== supabase/migrations/0010_equipos.sql
-- ============================================================================
-- FormatoDigital — 0010 Equipos (hoja de vida simple por cliente y sistema)
--  1. equipos: inventario de cada cliente (y, opcional, de un proyecto),
--     agrupado por sistema (cctv, alarmas, acceso, incendio, computo, cerca:
--     el catálogo vive en la app, aquí es texto). Nombre único por cliente y
--     sistema (sin mayúsculas ni espacios repetidos): crear dos veces el mismo
--     equipo no lo duplica.
--     El equipo interno (admin, supervisor, técnico) ve, crea y edita los
--     equipos de su empresa; el cliente solo ve los de su empresa. Borrar:
--     admin y supervisor, y solo si ningún documento lo marca (si no, se
--     retira con estado 'retirado' y se conserva su historial).
--  2. documento_equipos: equipos atendidos en un documento (reporte). Su
--     historial = los documentos que lo marcan. Solo el autor del documento
--     los marca mientras está en borrador o rechazado, y solo equipos del
--     mismo cliente del documento. Se ve si el documento se ve (el cliente:
--     solo sus reportes aprobados o cerrados).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Equipos
-- ---------------------------------------------------------------------------
create table if not exists public.equipos (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references public.organizaciones(id) on delete cascade,
  cliente_id uuid not null references public.clientes(id),
  proyecto_id uuid references public.proyectos(id) on delete set null,
  sistema text not null check (length(trim(sistema)) > 0),
  tipo text not null check (length(trim(tipo)) > 0),
  nombre text not null check (length(trim(nombre)) >= 2),
  marca text not null default '',
  modelo text not null default '',
  serial text not null default '',
  ubicacion text not null default '',
  estado text not null default 'operativo' check (estado in ('operativo', 'con_falla', 'fuera_servicio', 'retirado')),
  notas text not null default '',
  creado_por uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists equipos_cliente_idx on public.equipos (organizacion_id, cliente_id, sistema);
create index if not exists equipos_proyecto_idx on public.equipos (proyecto_id);
-- Un nombre por cliente y sistema (la app compara igual: sin mayúsculas ni espacios de más)
create unique index if not exists equipos_nombre_unico on public.equipos
  (organizacion_id, cliente_id, sistema, lower(regexp_replace(trim(nombre), '\s+', ' ', 'g')));

drop trigger if exists trg_equipos_touch on public.equipos;
create trigger trg_equipos_touch before update on public.equipos
  for each row execute function public.touch_updated_at();

-- Cliente y proyecto de la misma organización (y el proyecto, del mismo cliente);
-- la organización y el cliente no cambian después de creado
create or replace function public.equipos_coherencia()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'UPDATE' and (new.organizacion_id <> old.organizacion_id or new.cliente_id <> old.cliente_id or new.creado_por <> old.creado_por) then
    raise exception 'No se puede cambiar la organización ni el cliente del equipo' using errcode = '42501';
  end if;
  if not exists (select 1 from public.clientes c where c.id = new.cliente_id and c.organizacion_id = new.organizacion_id) then
    raise exception 'El cliente no pertenece a esta organización' using errcode = '42501';
  end if;
  if new.proyecto_id is not null and not exists (
    select 1 from public.proyectos p
    where p.id = new.proyecto_id and p.organizacion_id = new.organizacion_id and p.cliente_id = new.cliente_id
  ) then
    raise exception 'El proyecto no pertenece a esta organización o a este cliente' using errcode = '42501';
  end if;
  new.nombre := regexp_replace(trim(new.nombre), '\s+', ' ', 'g');
  if tg_op = 'INSERT' then
    perform public.registrar_auditoria(new.organizacion_id, 'Registró equipo', 'equipo', new.id, jsonb_build_object('nombre', new.nombre));
  elsif new.estado <> old.estado then
    perform public.registrar_auditoria(new.organizacion_id, 'Equipo ' || new.estado, 'equipo', new.id, jsonb_build_object('nombre', new.nombre));
  end if;
  return new;
end;
$$;

drop trigger if exists trg_equipos_coherencia on public.equipos;
create trigger trg_equipos_coherencia before insert or update on public.equipos
  for each row execute function public.equipos_coherencia();

alter table public.equipos enable row level security;

drop policy if exists equipos_ver on public.equipos;
create policy equipos_ver on public.equipos for select to authenticated
  using (
    public.tiene_rol(organizacion_id, array['admin', 'supervisor', 'tecnico'])
    or cliente_id = public.cliente_de(organizacion_id)
  );
drop policy if exists equipos_crear on public.equipos;
create policy equipos_crear on public.equipos for insert to authenticated
  with check (creado_por = auth.uid() and public.tiene_rol(organizacion_id, array['admin', 'supervisor', 'tecnico']));
drop policy if exists equipos_editar on public.equipos;
create policy equipos_editar on public.equipos for update to authenticated
  using (public.tiene_rol(organizacion_id, array['admin', 'supervisor', 'tecnico']))
  with check (public.tiene_rol(organizacion_id, array['admin', 'supervisor', 'tecnico']));
-- Borrar solo sin historial (además, la FK de documento_equipos lo impide)
drop policy if exists equipos_borrar on public.equipos;
create policy equipos_borrar on public.equipos for delete to authenticated
  using (public.tiene_rol(organizacion_id, array['admin', 'supervisor']));

-- ---------------------------------------------------------------------------
-- 2. Equipos atendidos en un documento
-- ---------------------------------------------------------------------------
create table if not exists public.documento_equipos (
  organizacion_id uuid not null references public.organizaciones(id) on delete cascade,
  documento_id uuid not null references public.documentos(id) on delete cascade,
  -- restrict: un equipo con historial no se borra, se retira
  equipo_id uuid not null references public.equipos(id) on delete restrict,
  created_at timestamptz not null default now(),
  primary key (documento_id, equipo_id)
);

create index if not exists documento_equipos_equipo_idx on public.documento_equipos (equipo_id);

-- Mismo organización y cliente del documento; solo mientras el documento es editable y lo hace su autor
create or replace function public.documento_equipos_coherencia()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  fila public.documento_equipos := case when tg_op = 'DELETE' then old else new end;
  d public.documentos;
begin
  select * into d from public.documentos where id = fila.documento_id;
  if not found or d.organizacion_id <> fila.organizacion_id then
    raise exception 'El documento no pertenece a esta organización' using errcode = '42501';
  end if;
  if d.estado not in ('borrador', 'rechazado') or d.autor_id is distinct from auth.uid() then
    raise exception 'Solo el autor marca los equipos, y solo antes de enviar el documento' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' and not exists (
    select 1 from public.equipos e
    where e.id = new.equipo_id and e.organizacion_id = d.organizacion_id and e.cliente_id is not distinct from d.cliente_id
  ) then
    raise exception 'El equipo no es del cliente del documento' using errcode = '42501';
  end if;
  return fila;
end;
$$;

drop trigger if exists trg_documento_equipos_coherencia on public.documento_equipos;
create trigger trg_documento_equipos_coherencia before insert or delete on public.documento_equipos
  for each row execute function public.documento_equipos_coherencia();

alter table public.documento_equipos enable row level security;

-- Visible si el documento es visible (la subconsulta aplica la RLS de documentos)
drop policy if exists documento_equipos_ver on public.documento_equipos;
create policy documento_equipos_ver on public.documento_equipos for select to authenticated
  using (exists (select 1 from public.documentos d where d.id = documento_id));
drop policy if exists documento_equipos_crear on public.documento_equipos;
create policy documento_equipos_crear on public.documento_equipos for insert to authenticated
  with check (public.tiene_rol(organizacion_id, array['admin', 'supervisor', 'tecnico']));
drop policy if exists documento_equipos_borrar on public.documento_equipos;
create policy documento_equipos_borrar on public.documento_equipos for delete to authenticated
  using (public.tiene_rol(organizacion_id, array['admin', 'supervisor', 'tecnico']));

-- Las funciones de trigger no se llaman directo (igual que 0006)
revoke execute on function public.equipos_coherencia(), public.documento_equipos_coherencia() from public, anon, authenticated;

-- ======================== supabase/migrations/0011_comercial_solo_admin.sql
-- ============================================================================
-- FormatoDigital — 0011 Lo comercial es solo de la administración
-- (pedido de SOTEC: «que el admin sea el único que tenga acceso a estos
-- módulos de cotización y demás; el técnico no»)
--
--  1. formato_comercial(formato): formatos comerciales (hoy: 'cotizacion').
--     Sus documentos los ven, crean, editan y aprueban solo los miembros con
--     rol admin. El técnico y el Coordinador SST (supervisor) no los ven, ni
--     siquiera los propios. El cliente sigue viendo los de su empresa ya
--     aprobados o aceptados (regla de 0007) y los acepta firmando (0009).
--  2. Flujo de la cotización: sin revisor aparte. La administración es quien
--     cotiza y quien aprueba, así que pasa de borrador (o rechazado) a
--     aprobado = enviada al cliente en un solo paso («Aprobó y envió al
--     cliente»). No pasa por en_revision. La separación de funciones de 0008
--     se mantiene para los demás formatos (nadie aprueba lo propio).
--  3. Cuentas de cobro (y sus ítems): solo admin; el cliente ve las suyas
--     emitidas, enviadas o pagadas. crear_cuenta_cobro exige admin.
--  4. proyectos_borrar cuenta los documentos y cuentas sin RLS (SST ya no
--     ve lo comercial y no debe poder borrar un proyecto que lo tiene).
--  5. Defensa en profundidad: crear_documento ('cotizacion') y
--     crear_enlace_firma exigen admin para lo comercial; las notificaciones
--     de un documento solo se ven si el documento es visible.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Formatos comerciales
-- ---------------------------------------------------------------------------
create or replace function public.formato_comercial(formato uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  -- Agregar aquí la clave de un formato comercial nuevo (y su `requiere` en la aplicación)
  select coalesce((select f.clave in ('cotizacion') from public.formatos f where f.id = formato), false)
$$;

drop policy if exists documentos_ver on public.documentos;
create policy documentos_ver on public.documentos for select to authenticated
  using (
    deleted_at is null and (
      public.tiene_rol(organizacion_id, array['admin'])
      or (not public.formato_comercial(formato_id) and (
            public.tiene_rol(organizacion_id, array['supervisor'])
            or (autor_id = auth.uid() and public.es_miembro(organizacion_id))))
      or (cliente_id = public.cliente_de(organizacion_id) and estado in ('aprobado', 'cerrado')
          and exists (select 1 from public.formatos f where f.id = formato_id and f.visible_cliente))
    )
  );

drop policy if exists documentos_crear on public.documentos;
create policy documentos_crear on public.documentos for insert to authenticated
  with check (
    autor_id = auth.uid()
    and public.tiene_rol(organizacion_id, array['admin', 'supervisor', 'tecnico'])
    and (not public.formato_comercial(formato_id) or public.tiene_rol(organizacion_id, array['admin']))
  );

drop policy if exists documentos_editar on public.documentos;
create policy documentos_editar on public.documentos for update to authenticated
  using (
    public.tiene_rol(organizacion_id, array['admin'])
    or (not public.formato_comercial(formato_id) and (
          public.tiene_rol(organizacion_id, array['supervisor'])
          or (autor_id = auth.uid() and public.es_miembro(organizacion_id))))
  )
  with check (public.es_miembro(organizacion_id));

-- ---------------------------------------------------------------------------
-- 2. Flujo: la cotización la aprueba y la envía la administración en un paso
-- ---------------------------------------------------------------------------
create or replace function public.documentos_flujo()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  rol text := public.rol_en(new.organizacion_id);
  revisor boolean := rol in ('admin', 'supervisor');
  es_autor boolean := new.autor_id = auth.uid();
  comercial boolean := public.formato_comercial(new.formato_id);
  accion text;
begin
  -- La organización, el formato, el código y el autor no cambian
  if new.organizacion_id <> old.organizacion_id or new.formato_id <> old.formato_id
     or new.codigo <> old.codigo or new.autor_id <> old.autor_id then
    raise exception 'No se puede cambiar la organización, el formato, el código ni el autor' using errcode = '42501';
  end if;

  -- Lo comercial no lo toca el personal que no es de la administración
  if comercial and rol in ('supervisor', 'tecnico') then
    raise exception 'Solo la administración gestiona las cotizaciones' using errcode = '42501';
  end if;

  -- Contenido editable solo en borrador/rechazado; al cerrar se permite
  -- completar el cierre (permiso) o la firma del cliente (reporte).
  if new.datos is distinct from old.datos
     and old.estado not in ('borrador', 'rechazado')
     and not (old.estado = 'aprobado' and new.estado = 'cerrado') then
    raise exception 'El documento está bloqueado: después de enviarse no se puede modificar' using errcode = '42501';
  end if;

  -- En borrador o rechazado, el contenido solo lo edita su autor (separación de funciones)
  if new.datos is distinct from old.datos and old.estado in ('borrador', 'rechazado') and not es_autor then
    raise exception 'Solo el autor puede editar el documento' using errcode = '42501';
  end if;

  if new.estado <> old.estado then
    if comercial and old.estado in ('borrador', 'rechazado') and new.estado = 'aprobado' and es_autor and rol = 'admin' then
      -- Cotización: la administración la aprueba y queda enviada al cliente (sin revisor aparte)
      new.enviado_at := now(); new.aprobado_at := now(); new.aprobado_por := auth.uid(); new.motivo_rechazo := null;
      accion := 'Aprobó y envió al cliente';
    elsif comercial and new.estado = 'en_revision' then
      raise exception 'La cotización no pasa por revisión: la administración la aprueba y la envía' using errcode = '42501';
    elsif old.estado in ('borrador', 'rechazado') and new.estado = 'en_revision' and es_autor then
      new.enviado_at := now(); new.motivo_rechazo := null; accion := 'Envió a revisión';
    elsif old.estado = 'rechazado' and new.estado = 'borrador' and es_autor then
      accion := 'Volvió a borrador';
    elsif old.estado = 'en_revision' and new.estado in ('aprobado', 'rechazado') and revisor and es_autor then
      raise exception 'Nadie aprueba ni rechaza su propio documento' using errcode = '42501';
    elsif old.estado = 'en_revision' and new.estado = 'aprobado' and revisor then
      new.aprobado_at := now(); new.aprobado_por := auth.uid(); accion := 'Aprobó';
    elsif old.estado = 'en_revision' and new.estado = 'rechazado' and revisor then
      if coalesce(trim(new.motivo_rechazo), '') = '' then
        raise exception 'El rechazo requiere un motivo' using errcode = '23514';
      end if;
      accion := 'Rechazó';
    elsif old.estado = 'aprobado' and new.estado = 'cerrado' and revisor then
      new.cerrado_at := now(); accion := 'Cerró';
    elsif old.estado = 'aprobado' and new.estado = 'cerrado'
          and current_setting('fd.cierre_por_enlace', true) = 'si'
          and new.datos is not distinct from old.datos
          and exists (select 1 from public.firmas f
                      where f.documento_id = new.id and f.campo = 'firmaCliente' and f.origen = 'enlace') then
      -- Cierre autorizado por la firma remota del cliente (ver firmar_con_enlace)
      new.cerrado_at := now(); accion := 'Cerró con la firma del cliente';
    elsif old.estado = 'aprobado' and new.estado = 'cerrado'
          and current_setting('fd.cierre_por_cliente', true) = 'si'
          and new.datos is not distinct from old.datos
          and exists (select 1 from public.firmas f
                      where f.documento_id = new.id and f.campo = 'firmaCliente' and f.origen = 'portal'
                        and f.firmante_usuario_id = auth.uid()) then
      -- Cierre por la firma del cliente en su portal (ver firmar_como_cliente)
      new.cerrado_at := now(); accion := 'Cerró con la firma del cliente (portal)';
    else
      raise exception 'Transición no permitida: % → % para el rol %', old.estado, new.estado, coalesce(rol, 'sin rol')
        using errcode = '42501';
    end if;

    insert into public.documento_eventos (organizacion_id, documento_id, actor_id, actor_nombre, accion, detalle)
    values (new.organizacion_id, new.id, auth.uid(),
            coalesce((select nombre from public.perfiles where id = auth.uid()), nullif(current_setting('fd.actor_nombre', true), ''), ''),
            accion, case when new.estado = 'rechazado' then new.motivo_rechazo end);
    perform public.registrar_auditoria(new.organizacion_id, accion, 'documento', new.id, jsonb_build_object('codigo', new.codigo));
  end if;

  return new;
end;
$$;

-- crear_documento: igual que 0009, y un formato comercial exige admin
create or replace function public.crear_documento(org uuid, clave_formato text, datos jsonb default '{}'::jsonb,
                                                   orden uuid default null, cliente uuid default null, proyecto uuid default null)
returns public.documentos
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  f public.formatos;
  n int;
  anio int := extract(year from now())::int;
  doc public.documentos;
  cli uuid := cliente;
begin
  if auth.uid() is null or not public.tiene_rol(org, array['admin', 'supervisor', 'tecnico']) then
    raise exception 'Sin permiso para crear documentos en esta organización' using errcode = '42501';
  end if;
  select * into f from public.formatos where organizacion_id = org and clave = clave_formato and activo;
  if not found then
    raise exception 'Formato % no habilitado en esta organización', clave_formato using errcode = 'P0002';
  end if;
  if public.formato_comercial(f.id) and not public.tiene_rol(org, array['admin']) then
    raise exception 'Solo la administración crea cotizaciones' using errcode = '42501';
  end if;
  if proyecto is not null then
    select coalesce(cli, p.cliente_id) into cli from public.proyectos p where p.id = proyecto and p.organizacion_id = org and p.estado <> 'cerrado';
    if not found then
      raise exception 'El proyecto no está abierto en esta organización' using errcode = '42501';
    end if;
  end if;
  if cli is not null and not exists (select 1 from public.clientes where id = cli and organizacion_id = org) then
    raise exception 'El cliente no pertenece a esta organización' using errcode = '42501';
  end if;
  if orden is not null and not exists (select 1 from public.ordenes_servicio where id = orden and organizacion_id = org) then
    raise exception 'La orden no pertenece a esta organización' using errcode = '42501';
  end if;
  n := public.siguiente_consecutivo(org, clave_formato, anio);
  insert into public.documentos (organizacion_id, formato_id, orden_id, cliente_id, proyecto_id, codigo, consecutivo, autor_id, datos)
  values (org, f.id, orden, cli, proyecto, format('%s-%s-%s', f.prefijo, lpad(n::text, 3, '0'), right(anio::text, 2)), n, auth.uid(), coalesce(datos, '{}'::jsonb))
  returning * into doc;
  return doc;
end;
$$;

-- crear_enlace_firma (0008): sobre un documento comercial, solo la administración
create or replace function public.crear_enlace_firma(doc uuid, correo text default '', campo_firma text default 'firmaCliente')
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, extensions
as $$
declare
  d public.documentos;
  token text := encode(gen_random_bytes(24), 'hex');
begin
  select * into d from public.documentos where id = doc and deleted_at is null;
  if not found or not public.tiene_rol(d.organizacion_id, array['admin', 'supervisor', 'tecnico'])
     or (public.formato_comercial(d.formato_id) and not public.tiene_rol(d.organizacion_id, array['admin'])) then
    raise exception 'Documento no disponible' using errcode = '42501';
  end if;
  if d.estado <> 'aprobado' then
    raise exception 'Solo se puede pedir la firma del cliente sobre un documento aprobado' using errcode = '23514';
  end if;
  if exists (select 1 from public.firmas f where f.documento_id = d.id and f.campo = campo_firma) then
    raise exception 'El documento ya tiene esa firma' using errcode = '23514';
  end if;
  insert into public.enlaces_firma (organizacion_id, documento_id, campo, token_hash, correo_destino)
  values (d.organizacion_id, d.id, campo_firma, encode(digest(token, 'sha256'), 'hex'), coalesce(correo, ''));
  perform public.registrar_auditoria(d.organizacion_id, 'Solicitó firma remota', 'documento', d.id, jsonb_build_object('correo', correo));
  return token;
end;
$$;

-- Enlaces de firma: los de lo comercial, solo la administración
drop policy if exists enlaces_ver on public.enlaces_firma;
create policy enlaces_ver on public.enlaces_firma for select to authenticated
  using (
    public.tiene_rol(organizacion_id, array['admin'])
    or (public.tiene_rol(organizacion_id, array['supervisor'])
        and not exists (select 1 from public.documentos d where d.id = documento_id and public.formato_comercial(d.formato_id)))
  );

-- ---------------------------------------------------------------------------
-- 3. Cuentas de cobro: solo admin; el cliente, las suyas emitidas
-- ---------------------------------------------------------------------------
drop policy if exists cuentas_ver on public.cuentas_cobro;
create policy cuentas_ver on public.cuentas_cobro for select to authenticated
  using (public.tiene_rol(organizacion_id, array['admin'])
         or (cliente_id = public.cliente_de(organizacion_id) and estado in ('emitida', 'enviada', 'pagada')));
drop policy if exists cuentas_crear on public.cuentas_cobro;
create policy cuentas_crear on public.cuentas_cobro for insert to authenticated
  with check (creado_por = auth.uid() and public.tiene_rol(organizacion_id, array['admin']));
drop policy if exists cuentas_editar on public.cuentas_cobro;
create policy cuentas_editar on public.cuentas_cobro for update to authenticated
  using (public.tiene_rol(organizacion_id, array['admin']))
  with check (public.tiene_rol(organizacion_id, array['admin']));

drop policy if exists items_escribir on public.cuenta_cobro_items;
create policy items_escribir on public.cuenta_cobro_items for all to authenticated
  using (public.tiene_rol(organizacion_id, array['admin']))
  with check (public.tiene_rol(organizacion_id, array['admin']));

create or replace function public.crear_cuenta_cobro(org uuid, cliente uuid, concepto text, orden uuid default null, proyecto uuid default null)
returns public.cuentas_cobro
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  f public.formatos;
  n int;
  anio int := extract(year from now())::int;
  c public.cuentas_cobro;
  cli uuid := cliente;
begin
  if auth.uid() is null or not public.tiene_rol(org, array['admin']) then
    raise exception 'Solo la administración crea cuentas de cobro' using errcode = '42501';
  end if;
  if proyecto is not null then
    select coalesce(cli, p.cliente_id) into cli from public.proyectos p where p.id = proyecto and p.organizacion_id = org;
    if not found then
      raise exception 'El proyecto no pertenece a esta organización' using errcode = '42501';
    end if;
  end if;
  if not exists (select 1 from public.clientes where id = cli and organizacion_id = org) then
    raise exception 'El cliente no pertenece a esta organización' using errcode = '42501';
  end if;
  if orden is not null and not exists (select 1 from public.ordenes_servicio where id = orden and organizacion_id = org) then
    raise exception 'La orden no pertenece a esta organización' using errcode = '42501';
  end if;
  select * into f from public.formatos where organizacion_id = org and clave = 'cuenta_cobro' and activo;
  if not found then
    raise exception 'Formato cuenta_cobro no habilitado en esta organización' using errcode = 'P0002';
  end if;
  n := public.siguiente_consecutivo(org, 'cuenta_cobro', anio);
  insert into public.cuentas_cobro (organizacion_id, orden_id, cliente_id, proyecto_id, codigo, consecutivo, concepto, creado_por)
  values (org, orden, cli, proyecto, format('%s-%s-%s', f.prefijo, lpad(n::text, 3, '0'), right(anio::text, 2)), n, concepto, auth.uid())
  returning * into c;
  return c;
end;
$$;

-- Un proyecto con historial no se elimina aunque quien borra no vea parte de él
-- (SST no ve las cotizaciones ni las cuentas): se cuenta sin RLS
create or replace function public.proyecto_vacio(proyecto uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select not exists (select 1 from public.documentos d where d.proyecto_id = proyecto)
     and not exists (select 1 from public.cuentas_cobro c where c.proyecto_id = proyecto)
$$;

drop policy if exists proyectos_borrar on public.proyectos;
create policy proyectos_borrar on public.proyectos for delete to authenticated
  using (public.tiene_rol(organizacion_id, array['admin', 'supervisor']) and public.proyecto_vacio(id));

-- ---------------------------------------------------------------------------
-- 4. Notificaciones de un documento: solo si el documento es visible (RLS de documentos)
-- ---------------------------------------------------------------------------
drop policy if exists notif_ver on public.notificaciones;
create policy notif_ver on public.notificaciones for select to authenticated
  using (public.es_miembro(organizacion_id)
         and (usuario_id = auth.uid() or (usuario_id is null and rol = public.rol_en(organizacion_id)))
         and (documento_id is null or exists (select 1 from public.documentos d where d.id = documento_id)));

-- ---------------------------------------------------------------------------
-- Permisos de ejecución (igual que 0006, 0008 y 0009)
-- ---------------------------------------------------------------------------
revoke execute on function public.documentos_flujo() from public, anon, authenticated;
revoke execute on function public.formato_comercial(uuid), public.proyecto_vacio(uuid) from public, anon;
grant execute on function public.formato_comercial(uuid), public.proyecto_vacio(uuid) to authenticated;
revoke execute on function public.crear_documento(uuid, text, jsonb, uuid, uuid, uuid), public.crear_cuenta_cobro(uuid, uuid, text, uuid, uuid),
  public.crear_enlace_firma(uuid, text, text) from public, anon;
grant execute on function public.crear_documento(uuid, text, jsonb, uuid, uuid, uuid), public.crear_cuenta_cobro(uuid, uuid, text, uuid, uuid),
  public.crear_enlace_firma(uuid, text, text) to authenticated;

-- ======================== supabase/migrations/0012_espacio_empresa.sql
-- Espacio de trabajo de la empresa (fase 1 de la conexión de la app).
-- La app guarda aquí su estado completo por organización (el mismo que la demo
-- guarda en el navegador) para compartirlo entre usuarios y equipos. Más adelante
-- cada módulo pasa a sus tablas (documentos, firmas, proyectos…) y esta tabla se retira.
--
-- Concurrencia optimista: quien guarda envía la versión que leyó; si otro guardó
-- antes, la actualización no encuentra la fila y la app recarga lo más reciente.

create table if not exists public.espacios (
  organizacion_id uuid primary key references public.organizaciones(id) on delete cascade,
  estado jsonb not null default '{}'::jsonb,
  version bigint not null default 0,
  actualizado_por uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.espacios enable row level security;

-- El equipo interno lee y guarda el espacio de su empresa; el portal del cliente aún no usa este modo.
drop policy if exists espacios_ver on public.espacios;
create policy espacios_ver on public.espacios for select to authenticated
  using (public.tiene_rol(organizacion_id, array['admin', 'supervisor', 'tecnico']));

drop policy if exists espacios_guardar on public.espacios;
create policy espacios_guardar on public.espacios for update to authenticated
  using (public.tiene_rol(organizacion_id, array['admin', 'supervisor', 'tecnico']))
  with check (public.tiene_rol(organizacion_id, array['admin', 'supervisor', 'tecnico']));

-- La versión solo avanza de a uno y el autor es quien guarda (no se confía en el navegador).
create or replace function public.espacios_al_guardar()
returns trigger language plpgsql as $$
begin
  if new.version <> old.version + 1 then
    raise exception 'version_invalida';
  end if;
  new.actualizado_por := auth.uid();
  new.updated_at := now();
  return new;
end $$;
revoke execute on function public.espacios_al_guardar() from public, anon, authenticated;

drop trigger if exists trg_espacios_guardar on public.espacios;
create trigger trg_espacios_guardar before update on public.espacios
  for each row execute function public.espacios_al_guardar();

grant select, update (estado, version) on public.espacios to authenticated;

-- Un espacio vacío por organización existente (la app lo llena la primera vez).
insert into public.espacios (organizacion_id)
select id from public.organizaciones
on conflict (organizacion_id) do nothing;

-- ======================== supabase/migrations/0013_campo_tecnico.sql
-- ============================================================================
-- FormatoDigital — 0013 Trabajo de campo del técnico (pedidos de Magno, SOTEC)
--
--  1. Firma del cliente en sitio (su «recibido a satisfacción»): el AUTOR puede
--     poner la firma del cliente (datos.firmaCliente, con nombreRecibe y
--     cargoRecibe) en borrador (ya se podía), en revisión o ya aprobado, solo
--     si aún no la tiene y sin tocar nada más del contenido. Queda en `firmas`
--     con origen 'en_sitio' (así no se puede pedir otra por enlace).
--       · En revisión: el estado no cambia; evento «Firma del cliente en sitio».
--       · Aprobado → cerrado por el autor con esa firma: «Cerrado con la firma
--         del cliente en sitio».
--     Al aprobar un reporte que ya trae la firma del cliente, queda CERRADO de
--     una vez (eventos «Aprobó» y «Cerrado con la firma del cliente en sitio»).
--     Formatos con firma del cliente en sitio: `formato_firma_en_sitio` (hoy
--     'reporte'; la cotización no pasa por revisión). La imagen es un PNG en
--     data URL de hasta 300 000 caracteres (igual que el portal y el enlace).
--  2. Retirar para corregir: el autor pasa su documento de en_revision a
--     borrador mientras nadie lo ha aprobado («Retiró el envío para corregir»).
--     Ya aprobado no se retira: solo el revisor lo devuelve con motivo.
--     Quien llegue primero gana (la fila ya no está en el estado esperado).
--     Al retirar o rechazar, la firma del cliente tomada en sitio se ANULA (el
--     contenido va a cambiar): se vacían firmaCliente, nombreRecibe y
--     cargoRecibe, se borra su fila de `firmas` (origen 'en_sitio') y queda el
--     evento «Se anuló la firma del cliente (el contenido cambió)». Así el
--     portal, el enlace o una nueva firma en sitio vuelven a funcionar.
--  3. Clientes desde los formatos: el técnico puede CREAR clientes de su
--     organización (no editarlos, desactivarlos ni borrarlos; eso sigue siendo
--     de admin y supervisor). No se duplican: el nombre se compara sin
--     mayúsculas, tildes (la ñ cuenta), puntuación, espacios de más ni la razón
--     social del final (`clave_nombre`, idéntica a claveNombre de la app).
--     `completar_cliente` llena solo los campos VACÍOS de un cliente activo
--     con lo del formato.
--
-- La aplicación (fase 1, `espacios`) aplica las mismas reglas en
-- src/nucleo/permisos.ts, src/nucleo/clientes.ts y DemoProvider.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1 y 2. Flujo de documentos
-- ---------------------------------------------------------------------------

-- Formatos cuyo cliente firma en sitio el recibido (agregar aquí uno nuevo)
create or replace function public.formato_firma_en_sitio(formato uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select coalesce((select f.clave in ('reporte') from public.formatos f where f.id = formato), false)
$$;

-- El único cambio del contenido es poner la firma del cliente que faltaba (y quién la da)
create or replace function public.solo_firma_cliente(nuevo jsonb, viejo jsonb)
returns boolean
language sql
immutable
set search_path = pg_catalog, public
as $$
  select (coalesce(nuevo, '{}'::jsonb) - array['firmaCliente', 'nombreRecibe', 'cargoRecibe'])
           = (coalesce(viejo, '{}'::jsonb) - array['firmaCliente', 'nombreRecibe', 'cargoRecibe'])
     and coalesce(viejo ->> 'firmaCliente', '') = ''
     and coalesce(nuevo ->> 'firmaCliente', '') like 'data:image/png;base64,%'
     and length(nuevo ->> 'firmaCliente') <= 300000
$$;

create or replace function public.documentos_flujo()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  rol text := public.rol_en(new.organizacion_id);
  revisor boolean := rol in ('admin', 'supervisor');
  es_autor boolean := new.autor_id = auth.uid();
  comercial boolean := public.formato_comercial(new.formato_id);
  -- El autor pone en sitio la firma del cliente que faltaba, sin cambiar nada más
  firma_en_sitio boolean := es_autor and public.formato_firma_en_sitio(new.formato_id)
                            and public.solo_firma_cliente(new.datos, old.datos);
  cierre_en_sitio boolean := false;
  -- Retirar o rechazar un documento con la firma del cliente en sitio la anula
  anula_firma boolean := false;
  actor text := coalesce((select nombre from public.perfiles where id = auth.uid()), nullif(current_setting('fd.actor_nombre', true), ''), '');
  accion text;
begin
  -- La organización, el formato, el código y el autor no cambian
  if new.organizacion_id <> old.organizacion_id or new.formato_id <> old.formato_id
     or new.codigo <> old.codigo or new.autor_id <> old.autor_id then
    raise exception 'No se puede cambiar la organización, el formato, el código ni el autor' using errcode = '42501';
  end if;

  -- Lo comercial no lo toca el personal que no es de la administración
  if comercial and rol in ('supervisor', 'tecnico') then
    raise exception 'Solo la administración gestiona las cotizaciones' using errcode = '42501';
  end if;

  -- Contenido editable solo en borrador/rechazado; al cerrar se permite completar el
  -- cierre (permiso) o la firma del cliente (reporte); en revisión, solo la firma del
  -- cliente en sitio por el autor (0013).
  if new.datos is distinct from old.datos
     and old.estado not in ('borrador', 'rechazado')
     and not (old.estado = 'aprobado' and new.estado = 'cerrado')
     and not (old.estado = 'en_revision' and new.estado = 'en_revision' and firma_en_sitio) then
    raise exception 'El documento está bloqueado: después de enviarse no se puede modificar' using errcode = '42501';
  end if;

  -- En borrador o rechazado, el contenido solo lo edita su autor (separación de funciones)
  if new.datos is distinct from old.datos and old.estado in ('borrador', 'rechazado') and not es_autor then
    raise exception 'Solo el autor puede editar el documento' using errcode = '42501';
  end if;

  -- Firma del cliente en sitio sobre un documento en revisión: el estado no cambia (se cierra al aprobarlo)
  if new.estado = old.estado and old.estado = 'en_revision' and firma_en_sitio then
    insert into public.firmas (organizacion_id, documento_id, campo, firmante_nombre, firmante_usuario_id, imagen, origen)
    values (new.organizacion_id, new.id, 'firmaCliente', coalesce(nullif(trim(new.datos ->> 'nombreRecibe'), ''), 'Cliente'), null, new.datos ->> 'firmaCliente', 'en_sitio')
    -- Una firma en sitio anterior (anulada y vuelta a tomar) se reemplaza; la del portal o el enlace no
    on conflict (documento_id, campo) do update
      set firmante_nombre = excluded.firmante_nombre, imagen = excluded.imagen, firmado_at = now()
      where public.firmas.origen = 'en_sitio';
    insert into public.documento_eventos (organizacion_id, documento_id, actor_id, actor_nombre, accion, detalle)
    values (new.organizacion_id, new.id, auth.uid(), actor, 'Firma del cliente en sitio', nullif(trim(new.datos ->> 'nombreRecibe'), ''));
    perform public.registrar_auditoria(new.organizacion_id, 'Firma del cliente en sitio', 'documento', new.id, jsonb_build_object('codigo', new.codigo));
  end if;

  if new.estado <> old.estado then
    if comercial and old.estado in ('borrador', 'rechazado') and new.estado = 'aprobado' and es_autor and rol = 'admin' then
      -- Cotización: la administración la aprueba y queda enviada al cliente (sin revisor aparte)
      new.enviado_at := now(); new.aprobado_at := now(); new.aprobado_por := auth.uid(); new.motivo_rechazo := null;
      accion := 'Aprobó y envió al cliente';
    elsif comercial and new.estado = 'en_revision' then
      raise exception 'La cotización no pasa por revisión: la administración la aprueba y la envía' using errcode = '42501';
    elsif old.estado in ('borrador', 'rechazado') and new.estado = 'en_revision' and es_autor then
      new.enviado_at := now(); new.motivo_rechazo := null; accion := 'Envió a revisión';
    elsif old.estado = 'rechazado' and new.estado = 'borrador' and es_autor then
      accion := 'Volvió a borrador';
    elsif old.estado = 'en_revision' and new.estado = 'borrador' and es_autor then
      -- Retirar para corregir (0013): solo el autor y antes de la aprobación
      new.enviado_at := null; accion := 'Retiró el envío para corregir';
      anula_firma := coalesce(old.datos ->> 'firmaCliente', '') <> '';
    elsif old.estado = 'en_revision' and new.estado in ('aprobado', 'rechazado') and revisor and es_autor then
      raise exception 'Nadie aprueba ni rechaza su propio documento' using errcode = '42501';
    elsif old.estado = 'en_revision' and new.estado = 'aprobado' and revisor then
      new.aprobado_at := now(); new.aprobado_por := auth.uid(); accion := 'Aprobó';
      -- Ya trae la firma del cliente tomada en sitio: queda cerrado (0013)
      if public.formato_firma_en_sitio(new.formato_id) and coalesce(new.datos ->> 'firmaCliente', '') like 'data:image/%' then
        new.estado := 'cerrado'; new.cerrado_at := now(); cierre_en_sitio := true;
      end if;
    elsif old.estado = 'en_revision' and new.estado = 'rechazado' and revisor then
      if coalesce(trim(new.motivo_rechazo), '') = '' then
        raise exception 'El rechazo requiere un motivo' using errcode = '23514';
      end if;
      accion := 'Rechazó';
      anula_firma := coalesce(old.datos ->> 'firmaCliente', '') <> '';
    elsif old.estado = 'aprobado' and new.estado = 'cerrado' and firma_en_sitio then
      -- El autor toma en sitio la firma del cliente que faltaba sobre un aprobado: lo cierra (0013)
      insert into public.firmas (organizacion_id, documento_id, campo, firmante_nombre, firmante_usuario_id, imagen, origen)
      values (new.organizacion_id, new.id, 'firmaCliente', coalesce(nullif(trim(new.datos ->> 'nombreRecibe'), ''), 'Cliente'), null, new.datos ->> 'firmaCliente', 'en_sitio')
      on conflict (documento_id, campo) do update
        set firmante_nombre = excluded.firmante_nombre, imagen = excluded.imagen, firmado_at = now()
        where public.firmas.origen = 'en_sitio';
      update public.enlaces_firma set usado_at = now() where documento_id = new.id and usado_at is null;
      -- Mismos eventos que la app: «Firma del cliente en sitio» y luego «Cerrado con…»
      insert into public.documento_eventos (organizacion_id, documento_id, actor_id, actor_nombre, accion, detalle)
      values (new.organizacion_id, new.id, auth.uid(), actor, 'Firma del cliente en sitio', nullif(trim(new.datos ->> 'nombreRecibe'), ''));
      perform public.registrar_auditoria(new.organizacion_id, 'Firma del cliente en sitio', 'documento', new.id, jsonb_build_object('codigo', new.codigo));
      new.cerrado_at := now(); accion := 'Cerrado con la firma del cliente en sitio';
    elsif old.estado = 'aprobado' and new.estado = 'cerrado' and revisor then
      new.cerrado_at := now(); accion := 'Cerró';
    elsif old.estado = 'aprobado' and new.estado = 'cerrado'
          and current_setting('fd.cierre_por_enlace', true) = 'si'
          and new.datos is not distinct from old.datos
          and exists (select 1 from public.firmas f
                      where f.documento_id = new.id and f.campo = 'firmaCliente' and f.origen = 'enlace') then
      -- Cierre autorizado por la firma remota del cliente (ver firmar_con_enlace)
      new.cerrado_at := now(); accion := 'Cerró con la firma del cliente';
    elsif old.estado = 'aprobado' and new.estado = 'cerrado'
          and current_setting('fd.cierre_por_cliente', true) = 'si'
          and new.datos is not distinct from old.datos
          and exists (select 1 from public.firmas f
                      where f.documento_id = new.id and f.campo = 'firmaCliente' and f.origen = 'portal'
                        and f.firmante_usuario_id = auth.uid()) then
      -- Cierre por la firma del cliente en su portal (ver firmar_como_cliente)
      new.cerrado_at := now(); accion := 'Cerró con la firma del cliente (portal)';
    else
      raise exception 'Transición no permitida: % → % para el rol %', old.estado, new.estado, coalesce(rol, 'sin rol')
        using errcode = '42501';
    end if;

    insert into public.documento_eventos (organizacion_id, documento_id, actor_id, actor_nombre, accion, detalle)
    values (new.organizacion_id, new.id, auth.uid(), actor, accion, case when new.estado = 'rechazado' then new.motivo_rechazo end);
    perform public.registrar_auditoria(new.organizacion_id, accion, 'documento', new.id, jsonb_build_object('codigo', new.codigo));
    if cierre_en_sitio then
      insert into public.documento_eventos (organizacion_id, documento_id, actor_id, actor_nombre, accion, detalle)
      values (new.organizacion_id, new.id, auth.uid(), actor, 'Cerrado con la firma del cliente en sitio', null);
      perform public.registrar_auditoria(new.organizacion_id, 'Cerrado con la firma del cliente en sitio', 'documento', new.id, jsonb_build_object('codigo', new.codigo));
    end if;
    -- Sale de revisión para corregirse: la firma del cliente en sitio ya no vale (portal, enlace o en sitio otra vez)
    if anula_firma then
      new.datos := new.datos || '{"firmaCliente":"","nombreRecibe":"","cargoRecibe":""}'::jsonb;
      delete from public.firmas where documento_id = new.id and campo = 'firmaCliente' and origen = 'en_sitio';
      insert into public.documento_eventos (organizacion_id, documento_id, actor_id, actor_nombre, accion, detalle)
      values (new.organizacion_id, new.id, auth.uid(), actor, 'Se anuló la firma del cliente (el contenido cambió)', null);
      perform public.registrar_auditoria(new.organizacion_id, 'Se anuló la firma del cliente (el contenido cambió)', 'documento', new.id, jsonb_build_object('codigo', new.codigo));
    end if;
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Clientes desde los formatos (el técnico crea; no edita ni borra)
-- ---------------------------------------------------------------------------

-- Nombre comparable, idéntico a claveNombre (src/nucleo/clientes.ts; mismos casos de prueba en
-- tests/unit/clientes.test.ts y supabase/tests): NFC, sin tildes (la ñ cuenta: «Peña» ≠ «Pena»),
-- minúsculas, sin puntuación, un solo espacio (también tabulaciones y espacios duros) y sin la
-- razón social del final («S.A.S.», «SAS», «S.A.», «Ltda.», «S. en C.», «E.U.»). Solo para comparar.
create or replace function public.clave_nombre(t text)
returns text
language sql
immutable
set search_path = pg_catalog, public
as $$
  select btrim(regexp_replace(
           btrim(regexp_replace(regexp_replace(lower(translate(normalize(coalesce(t, ''), NFC),
             'ÁÀÄÂÃÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÇÑáàäâãéèëêíìïîóòöôõúùüûçñ',
             'aaaaaeeeeiiiiooooouuuucñaaaaaeeeeiiiiooooouuuucñ')),
             '[.,''’´`"]', '', 'g'),
             '[^a-z0-9ñ]+', ' ', 'g')),
           ' (s ?a ?s|s ?a|ltda|limitada|s en c( ?s)?|e ?u)$', ''))
$$;

-- Sin duplicados por organización con otras mayúsculas, tildes o espacios (incluye los creados por el técnico).
-- Es un trigger y no un índice único para no fallar con duplicados que ya existan en una base en uso
-- (p. ej. «X S.A.S.» y «X SAS» creados antes de 0013). Dos altas simultáneas del mismo nombre no se
-- cuelan: el candado por organización y nombre comparable hace que la segunda espere a la primera
-- y la vea al revisar.
create or replace function public.clientes_sin_duplicar()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  new.nombre := btrim(regexp_replace(normalize(new.nombre, NFC), '[\s\u00a0\u1680\u2000-\u200b\u2028\u2029\u202f\u205f\u3000\ufeff]+', ' ', 'g'));
  if new.nombre = '' then
    raise exception 'El cliente necesita un nombre' using errcode = '23514';
  end if;
  perform pg_advisory_xact_lock(hashtext(new.organizacion_id::text || '|' || public.clave_nombre(new.nombre)));
  if (tg_op = 'INSERT' or public.clave_nombre(new.nombre) <> public.clave_nombre(old.nombre))
     and exists (select 1 from public.clientes c
                 where c.organizacion_id = new.organizacion_id and c.id <> new.id
                   -- El mismo nombre exacto lo resuelve la restricción única (y `on conflict` de la semilla)
                   and c.nombre <> new.nombre
                   and public.clave_nombre(c.nombre) = public.clave_nombre(new.nombre)) then
    raise exception 'El cliente «%» ya está en el directorio', new.nombre using errcode = '23505';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_clientes_sin_duplicar on public.clientes;
create trigger trg_clientes_sin_duplicar before insert or update of nombre on public.clientes
  for each row execute function public.clientes_sin_duplicar();

-- El técnico agrega clientes activos de su organización (admin y supervisor ya escriben con clientes_escribir)
drop policy if exists clientes_registrar_tecnico on public.clientes;
create policy clientes_registrar_tecnico on public.clientes for insert to authenticated
  with check (public.tiene_rol(organizacion_id, array['tecnico']) and activo);

-- Llena solo los campos vacíos de un cliente ACTIVO con lo escrito en un formato (nunca sobrescribe);
-- solo deja auditoría si algo cambió
create or replace function public.completar_cliente(cliente uuid, datos jsonb)
returns public.clientes
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  c public.clientes;
  antes public.clientes;
  d jsonb := coalesce(datos, '{}'::jsonb);
  correo_nuevo text := btrim(coalesce(d ->> 'correo', ''));
  telefono_nuevo text := btrim(coalesce(d ->> 'telefono', ''));
begin
  select * into c from public.clientes where id = cliente;
  if not found or not public.tiene_rol(c.organizacion_id, array['admin', 'supervisor', 'tecnico']) then
    raise exception 'Cliente no disponible' using errcode = '42501';
  end if;
  -- Un cliente desactivado no se completa desde los formatos
  if not c.activo then
    return c;
  end if;
  antes := c;
  if correo_nuevo !~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' then correo_nuevo := ''; end if;
  if length(regexp_replace(telefono_nuevo, '\D', '', 'g')) < 7 then telefono_nuevo := ''; end if;
  update public.clientes set
    nit       = case when btrim(nit) = ''       then btrim(coalesce(d ->> 'nit', ''))       else nit end,
    direccion = case when btrim(direccion) = '' then btrim(coalesce(d ->> 'direccion', '')) else direccion end,
    contacto  = case when btrim(contacto) = ''  then btrim(coalesce(d ->> 'contacto', ''))  else contacto end,
    cargo     = case when btrim(cargo) = ''     then btrim(coalesce(d ->> 'cargo', ''))     else cargo end,
    correo    = case when btrim(correo) = ''   then correo_nuevo   else correo end,
    telefono  = case when btrim(telefono) = '' then telefono_nuevo else telefono end
  where id = cliente
  returning * into c;
  -- (updated_at lo cambia el trigger de toque aunque no se haya llenado nada)
  if (to_jsonb(c) - 'updated_at') is distinct from (to_jsonb(antes) - 'updated_at') then
    perform public.registrar_auditoria(c.organizacion_id, 'Completó datos del cliente', 'cliente', c.id, jsonb_build_object('nombre', c.nombre));
  end if;
  return c;
end;
$$;

-- ---------------------------------------------------------------------------
-- Permisos de ejecución (igual que 0006, 0008, 0009 y 0011)
-- ---------------------------------------------------------------------------
revoke execute on function public.documentos_flujo(), public.clientes_sin_duplicar() from public, anon, authenticated;
revoke execute on function public.formato_firma_en_sitio(uuid), public.solo_firma_cliente(jsonb, jsonb), public.clave_nombre(text),
  public.completar_cliente(uuid, jsonb) from public, anon;
grant execute on function public.formato_firma_en_sitio(uuid), public.solo_firma_cliente(jsonb, jsonb), public.clave_nombre(text),
  public.completar_cliente(uuid, jsonb) to authenticated;

-- ======================== supabase/migrations/0014_corregir_en_revision.sql
-- ============================================================================
-- FormatoDigital — 0014 Corregir en revisión (pedido de Magno, SOTEC)
--
--  El AUTOR puede corregir su documento mientras está en revisión, sin retirarlo:
--  sigue en_revision, queda el evento «Corrigió mientras estaba en revisión» y el
--  revisor ve el contenido corregido. Ya aprobado, rechazado por el revisor o
--  cerrado, no (el rechazado vuelve al autor y se edita como siempre). En la base,
--  en_revision implica que nadie lo ha revisado: aprobar o rechazar lo saca de ahí.
--    · Contenido (datos), proyecto/cliente y equipos atendidos: solo el autor.
--    · Lo comercial (cotización) no pasa por revisión: no aplica.
--    · La firma del cliente no se pone ni se cambia en el mismo paso (va aparte,
--      como en 0013). Si el documento ya traía la firma del cliente tomada en
--      sitio, al corregirlo se ANULA (respaldaba lo anterior), igual que al retirar.
--
-- La aplicación (fase 1, `espacios`) aplica las mismas reglas en
-- src/nucleo/permisos.ts (puedeEditarDoc, revisionSinTocar) y DemoProvider (guardar).
-- ============================================================================

-- Flujo de documentos: 0013 + la corrección en revisión
create or replace function public.documentos_flujo()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  rol text := public.rol_en(new.organizacion_id);
  revisor boolean := rol in ('admin', 'supervisor');
  es_autor boolean := new.autor_id = auth.uid();
  comercial boolean := public.formato_comercial(new.formato_id);
  -- El autor pone en sitio la firma del cliente que faltaba, sin cambiar nada más
  firma_en_sitio boolean := es_autor and public.formato_firma_en_sitio(new.formato_id)
                            and public.solo_firma_cliente(new.datos, old.datos);
  -- El autor corrige su documento en revisión sin retirarlo (0014): sigue en revisión.
  -- En la base, en revisión implica que nadie lo ha revisado (aprobar o rechazar lo saca de ahí).
  -- La firma del cliente no se pone ni se cambia en el mismo paso (va aparte: firma_en_sitio).
  corrige_en_revision boolean := es_autor and not comercial
                                 and old.estado = 'en_revision' and new.estado = 'en_revision'
                                 and new.datos is distinct from old.datos and not firma_en_sitio
                                 and coalesce(new.datos ->> 'firmaCliente', '') in (coalesce(old.datos ->> 'firmaCliente', ''), '');
  cierre_en_sitio boolean := false;
  -- Retirar o rechazar un documento con la firma del cliente en sitio la anula
  anula_firma boolean := false;
  actor text := coalesce((select nombre from public.perfiles where id = auth.uid()), nullif(current_setting('fd.actor_nombre', true), ''), '');
  accion text;
begin
  -- La organización, el formato, el código y el autor no cambian
  if new.organizacion_id <> old.organizacion_id or new.formato_id <> old.formato_id
     or new.codigo <> old.codigo or new.autor_id <> old.autor_id then
    raise exception 'No se puede cambiar la organización, el formato, el código ni el autor' using errcode = '42501';
  end if;

  -- Lo comercial no lo toca el personal que no es de la administración
  if comercial and rol in ('supervisor', 'tecnico') then
    raise exception 'Solo la administración gestiona las cotizaciones' using errcode = '42501';
  end if;

  -- Contenido editable solo en borrador/rechazado; al cerrar se permite completar el
  -- cierre (permiso) o la firma del cliente (reporte); en revisión, solo la firma del
  -- cliente en sitio por el autor (0013) o corregirlo su autor sin retirarlo (0014).
  if new.datos is distinct from old.datos
     and old.estado not in ('borrador', 'rechazado')
     and not (old.estado = 'aprobado' and new.estado = 'cerrado')
     and not (old.estado = 'en_revision' and new.estado = 'en_revision' and (firma_en_sitio or corrige_en_revision)) then
    raise exception 'El documento está bloqueado: después de enviarse no se puede modificar' using errcode = '42501';
  end if;

  -- En borrador o rechazado, el contenido solo lo edita su autor (separación de funciones)
  if new.datos is distinct from old.datos and old.estado in ('borrador', 'rechazado') and not es_autor then
    raise exception 'Solo el autor puede editar el documento' using errcode = '42501';
  end if;

  -- Firma del cliente en sitio sobre un documento en revisión: el estado no cambia (se cierra al aprobarlo)
  if new.estado = old.estado and old.estado = 'en_revision' and firma_en_sitio then
    insert into public.firmas (organizacion_id, documento_id, campo, firmante_nombre, firmante_usuario_id, imagen, origen)
    values (new.organizacion_id, new.id, 'firmaCliente', coalesce(nullif(trim(new.datos ->> 'nombreRecibe'), ''), 'Cliente'), null, new.datos ->> 'firmaCliente', 'en_sitio')
    -- Una firma en sitio anterior (anulada y vuelta a tomar) se reemplaza; la del portal o el enlace no
    on conflict (documento_id, campo) do update
      set firmante_nombre = excluded.firmante_nombre, imagen = excluded.imagen, firmado_at = now()
      where public.firmas.origen = 'en_sitio';
    insert into public.documento_eventos (organizacion_id, documento_id, actor_id, actor_nombre, accion, detalle)
    values (new.organizacion_id, new.id, auth.uid(), actor, 'Firma del cliente en sitio', nullif(trim(new.datos ->> 'nombreRecibe'), ''));
    perform public.registrar_auditoria(new.organizacion_id, 'Firma del cliente en sitio', 'documento', new.id, jsonb_build_object('codigo', new.codigo));
  end if;

  -- Corrigió en revisión: queda en el historial y la firma del cliente en sitio (respaldaba lo anterior) se anula
  if corrige_en_revision then
    insert into public.documento_eventos (organizacion_id, documento_id, actor_id, actor_nombre, accion, detalle)
    values (new.organizacion_id, new.id, auth.uid(), actor, 'Corrigió mientras estaba en revisión', null);
    perform public.registrar_auditoria(new.organizacion_id, 'Corrigió mientras estaba en revisión', 'documento', new.id, jsonb_build_object('codigo', new.codigo));
    if coalesce(old.datos ->> 'firmaCliente', '') <> '' then
      new.datos := new.datos || '{"firmaCliente":"","nombreRecibe":"","cargoRecibe":""}'::jsonb;
      delete from public.firmas where documento_id = new.id and campo = 'firmaCliente' and origen = 'en_sitio';
      insert into public.documento_eventos (organizacion_id, documento_id, actor_id, actor_nombre, accion, detalle)
      values (new.organizacion_id, new.id, auth.uid(), actor, 'Se anuló la firma del cliente (el contenido cambió)', null);
      perform public.registrar_auditoria(new.organizacion_id, 'Se anuló la firma del cliente (el contenido cambió)', 'documento', new.id, jsonb_build_object('codigo', new.codigo));
    end if;
  end if;

  if new.estado <> old.estado then
    if comercial and old.estado in ('borrador', 'rechazado') and new.estado = 'aprobado' and es_autor and rol = 'admin' then
      -- Cotización: la administración la aprueba y queda enviada al cliente (sin revisor aparte)
      new.enviado_at := now(); new.aprobado_at := now(); new.aprobado_por := auth.uid(); new.motivo_rechazo := null;
      accion := 'Aprobó y envió al cliente';
    elsif comercial and new.estado = 'en_revision' then
      raise exception 'La cotización no pasa por revisión: la administración la aprueba y la envía' using errcode = '42501';
    elsif old.estado in ('borrador', 'rechazado') and new.estado = 'en_revision' and es_autor then
      new.enviado_at := now(); new.motivo_rechazo := null; accion := 'Envió a revisión';
    elsif old.estado = 'rechazado' and new.estado = 'borrador' and es_autor then
      accion := 'Volvió a borrador';
    elsif old.estado = 'en_revision' and new.estado = 'borrador' and es_autor then
      -- Retirar para corregir (0013): solo el autor y antes de la aprobación
      new.enviado_at := null; accion := 'Retiró el envío para corregir';
      anula_firma := coalesce(old.datos ->> 'firmaCliente', '') <> '';
    elsif old.estado = 'en_revision' and new.estado in ('aprobado', 'rechazado') and revisor and es_autor then
      raise exception 'Nadie aprueba ni rechaza su propio documento' using errcode = '42501';
    elsif old.estado = 'en_revision' and new.estado = 'aprobado' and revisor then
      new.aprobado_at := now(); new.aprobado_por := auth.uid(); accion := 'Aprobó';
      -- Ya trae la firma del cliente tomada en sitio: queda cerrado (0013)
      if public.formato_firma_en_sitio(new.formato_id) and coalesce(new.datos ->> 'firmaCliente', '') like 'data:image/%' then
        new.estado := 'cerrado'; new.cerrado_at := now(); cierre_en_sitio := true;
      end if;
    elsif old.estado = 'en_revision' and new.estado = 'rechazado' and revisor then
      if coalesce(trim(new.motivo_rechazo), '') = '' then
        raise exception 'El rechazo requiere un motivo' using errcode = '23514';
      end if;
      accion := 'Rechazó';
      anula_firma := coalesce(old.datos ->> 'firmaCliente', '') <> '';
    elsif old.estado = 'aprobado' and new.estado = 'cerrado' and firma_en_sitio then
      -- El autor toma en sitio la firma del cliente que faltaba sobre un aprobado: lo cierra (0013)
      insert into public.firmas (organizacion_id, documento_id, campo, firmante_nombre, firmante_usuario_id, imagen, origen)
      values (new.organizacion_id, new.id, 'firmaCliente', coalesce(nullif(trim(new.datos ->> 'nombreRecibe'), ''), 'Cliente'), null, new.datos ->> 'firmaCliente', 'en_sitio')
      on conflict (documento_id, campo) do update
        set firmante_nombre = excluded.firmante_nombre, imagen = excluded.imagen, firmado_at = now()
        where public.firmas.origen = 'en_sitio';
      update public.enlaces_firma set usado_at = now() where documento_id = new.id and usado_at is null;
      -- Mismos eventos que la app: «Firma del cliente en sitio» y luego «Cerrado con…»
      insert into public.documento_eventos (organizacion_id, documento_id, actor_id, actor_nombre, accion, detalle)
      values (new.organizacion_id, new.id, auth.uid(), actor, 'Firma del cliente en sitio', nullif(trim(new.datos ->> 'nombreRecibe'), ''));
      perform public.registrar_auditoria(new.organizacion_id, 'Firma del cliente en sitio', 'documento', new.id, jsonb_build_object('codigo', new.codigo));
      new.cerrado_at := now(); accion := 'Cerrado con la firma del cliente en sitio';
    elsif old.estado = 'aprobado' and new.estado = 'cerrado' and revisor then
      new.cerrado_at := now(); accion := 'Cerró';
    elsif old.estado = 'aprobado' and new.estado = 'cerrado'
          and current_setting('fd.cierre_por_enlace', true) = 'si'
          and new.datos is not distinct from old.datos
          and exists (select 1 from public.firmas f
                      where f.documento_id = new.id and f.campo = 'firmaCliente' and f.origen = 'enlace') then
      -- Cierre autorizado por la firma remota del cliente (ver firmar_con_enlace)
      new.cerrado_at := now(); accion := 'Cerró con la firma del cliente';
    elsif old.estado = 'aprobado' and new.estado = 'cerrado'
          and current_setting('fd.cierre_por_cliente', true) = 'si'
          and new.datos is not distinct from old.datos
          and exists (select 1 from public.firmas f
                      where f.documento_id = new.id and f.campo = 'firmaCliente' and f.origen = 'portal'
                        and f.firmante_usuario_id = auth.uid()) then
      -- Cierre por la firma del cliente en su portal (ver firmar_como_cliente)
      new.cerrado_at := now(); accion := 'Cerró con la firma del cliente (portal)';
    else
      raise exception 'Transición no permitida: % → % para el rol %', old.estado, new.estado, coalesce(rol, 'sin rol')
        using errcode = '42501';
    end if;

    insert into public.documento_eventos (organizacion_id, documento_id, actor_id, actor_nombre, accion, detalle)
    values (new.organizacion_id, new.id, auth.uid(), actor, accion, case when new.estado = 'rechazado' then new.motivo_rechazo end);
    perform public.registrar_auditoria(new.organizacion_id, accion, 'documento', new.id, jsonb_build_object('codigo', new.codigo));
    if cierre_en_sitio then
      insert into public.documento_eventos (organizacion_id, documento_id, actor_id, actor_nombre, accion, detalle)
      values (new.organizacion_id, new.id, auth.uid(), actor, 'Cerrado con la firma del cliente en sitio', null);
      perform public.registrar_auditoria(new.organizacion_id, 'Cerrado con la firma del cliente en sitio', 'documento', new.id, jsonb_build_object('codigo', new.codigo));
    end if;
    -- Sale de revisión para corregirse: la firma del cliente en sitio ya no vale (portal, enlace o en sitio otra vez)
    if anula_firma then
      new.datos := new.datos || '{"firmaCliente":"","nombreRecibe":"","cargoRecibe":""}'::jsonb;
      delete from public.firmas where documento_id = new.id and campo = 'firmaCliente' and origen = 'en_sitio';
      insert into public.documento_eventos (organizacion_id, documento_id, actor_id, actor_nombre, accion, detalle)
      values (new.organizacion_id, new.id, auth.uid(), actor, 'Se anuló la firma del cliente (el contenido cambió)', null);
      perform public.registrar_auditoria(new.organizacion_id, 'Se anuló la firma del cliente (el contenido cambió)', 'documento', new.id, jsonb_build_object('codigo', new.codigo));
    end if;
  end if;

  return new;
end;
$$;

-- El proyecto (y su cliente) también se corrige en revisión, solo por el autor
create or replace function public.proyecto_coherente()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  editable boolean;
begin
  if new.proyecto_id is null then return new; end if;
  if tg_op = 'UPDATE' and new.proyecto_id is not distinct from old.proyecto_id and new.cliente_id is not distinct from old.cliente_id then return new; end if;
  if tg_op = 'UPDATE' and new.proyecto_id is distinct from old.proyecto_id then
    -- Documento: borrador o rechazado, o en revisión corregido por su autor sin retirarlo (0014)
    editable := case tg_table_name
      when 'documentos' then old.estado in ('borrador', 'rechazado')
        or (old.estado = 'en_revision' and new.estado = 'en_revision' and old.autor_id = auth.uid())
      else old.estado = 'borrador' end;
    if not editable then
      raise exception 'El proyecto no se puede cambiar después de enviar o emitir' using errcode = '42501';
    end if;
  end if;
  if not exists (
    select 1 from public.proyectos p
    where p.id = new.proyecto_id and p.organizacion_id = new.organizacion_id
      and (new.cliente_id is null or p.cliente_id = new.cliente_id)
  ) then
    raise exception 'El proyecto no pertenece a esta organización o a este cliente' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- Equipos atendidos: también los corrige el autor en revisión
create or replace function public.documento_equipos_coherencia()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  fila public.documento_equipos := case when tg_op = 'DELETE' then old else new end;
  d public.documentos;
begin
  select * into d from public.documentos where id = fila.documento_id;
  if not found or d.organizacion_id <> fila.organizacion_id then
    raise exception 'El documento no pertenece a esta organización' using errcode = '42501';
  end if;
  -- En revisión también: su autor lo corrige sin retirarlo (0014)
  if d.estado not in ('borrador', 'rechazado', 'en_revision') or d.autor_id is distinct from auth.uid() then
    raise exception 'Solo el autor marca los equipos, y solo mientras puede editar el documento' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' and not exists (
    select 1 from public.equipos e
    where e.id = new.equipo_id and e.organizacion_id = d.organizacion_id and e.cliente_id is not distinct from d.cliente_id
  ) then
    raise exception 'El equipo no es del cliente del documento' using errcode = '42501';
  end if;
  return fila;
end;
$$;

-- ======================== supabase/migrations/0015_clientes_tipo_persona.sql
-- ============================================================================
-- FormatoDigital — 0015 Clientes: persona jurídica o natural (pedido de Magno, SOTEC)
--
--  El directorio de clientes se clasifica por tipo de persona: jurídica (empresa,
--  con NIT) o natural (persona, con cédula). El documento sigue en la columna `nit`
--  (su etiqueta cambia: «NIT» o «C.C.»). Los clientes que ya existían quedan como
--  jurídicos (decisión aprobada). Quien ya escribe clientes (admin, supervisor y el
--  técnico al crearlos desde un formato, 0013) también elige el tipo: las políticas
--  no cambian.
--
-- La aplicación (fase 1, `espacios`) aplica lo mismo en src/nucleo/tipos.ts
-- (Cliente.tipoPersona; sin valor = jurídica) y src/nucleo/personas.ts.
-- ============================================================================

alter table public.clientes
  add column if not exists tipo_persona text not null default 'juridica';

alter table public.clientes drop constraint if exists clientes_tipo_persona_valido;
alter table public.clientes
  add constraint clientes_tipo_persona_valido check (tipo_persona in ('juridica', 'natural'));

comment on column public.clientes.tipo_persona is
  'Persona jurídica (NIT) o natural (cédula); la columna nit guarda el documento de ambas.';

-- Para listar el directorio agrupado por tipo
create index if not exists clientes_org_tipo_idx on public.clientes (organizacion_id, tipo_persona);

-- ======================== supabase/migrations/0016_espacio_seguro.sql
-- ============================================================================
-- FormatoDigital — 0016 Espacio de la empresa con permisos en la base (fase 1)
--
-- Problema (auditoría C1): con 0012, cualquier miembro interno (técnico,
-- supervisor) podía leer y REESCRIBIR todo el JSON de `espacios` llamando a la
-- API directamente: los permisos solo estaban en la interfaz. La RLS trabaja
-- por filas y el espacio es UNA fila, así que no puede filtrar partes del JSON.
--
-- Solución mínima viable, sin migrar todavía a las tablas de la fase 2:
--   1. Nadie toca `espacios` directamente (se quitan las políticas y los
--      permisos de tabla). Todo pasa por funciones SECURITY DEFINER que
--      validan el rol con `rol_en` (miembros activos):
--        · leer_espacio(org)            → el estado FILTRADO por rol.
--        · version_espacio(org)         → solo la versión (sondeo liviano).
--        · guardar_espacio(org, versión, cambios) → aplica un PARCHE por
--          elemento (no el JSON completo), solo lo que el rol puede cambiar.
--   2. Datos sensibles (claves del panel de alarma del acta de entrega) fuera
--      del JSON, en `espacio_sensibles`, con RLS por rol: los ve el autor del
--      documento, la coordinación (supervisor) y la administración, igual que
--      `puedeVerSensibles` (src/nucleo/permisos.ts). leer_espacio las vuelve a
--      poner solo para quien puede verlas; guardar_espacio las saca del JSON.
--
-- Qué ve cada rol en leer_espacio:
--   admin:      todo (con las claves de todas las actas).
--   supervisor: sin lo comercial (cotizaciones, cuentas de cobro, datos
--               bancarios y catálogo de servicios), sin auditoría ni enlaces de
--               firma; avisos solo los suyos; claves de todas las actas.
--   técnico:    como el supervisor, pero solo SUS documentos (y sus claves).
--
-- Qué puede cambiar cada rol en guardar_espacio (lo demás se ignora y se
-- devuelve en `rechazados`; la app recarga y avisa):
--   admin:      todo.
--   supervisor: documentos propios (flujo de autor), revisar lo ajeno en
--               revisión (aprobar, rechazar, cerrar lo aprobado) sin tocar su
--               contenido, clientes, proyectos, equipos.
--   técnico:    documentos propios (crear, editar, enviar, retirar, firma del
--               cliente en sitio; nunca aprobarse ni tocar lo aprobado o
--               cerrado), clientes nuevos y completar campos vacíos, proyectos
--               nuevos desde un formato, equipos.
--   ambos:      agregar avisos, entradas de auditoría a su nombre, marcar sus
--               avisos como leídos, opciones «＋ Agregar otro» (solo agregar),
--               consecutivos (solo suben) y su propia ficha de usuario.
--   nunca:      cuentas de cobro, enlaces de firma, configuración general,
--               cotizaciones (lo comercial es solo de la administración).
--
-- Formato del parche (src/nucleo/datos/cambios.ts lo calcula y lo aplica igual):
--   { "colecciones": { "<col>": { "poner": [elemento...], "quitar": [id...] } },
--     "config": { "<clave>": valor | null },
--     "opciones": { "agregar": { "<clave>": [texto] }, "quitar": { ... } },
--     "consecutivos": { "<serie>": número } }
--   Elementos nuevos: al principio de la lista (usuarios y clientes, al final).
--
-- Concurrencia (C3): guardar_espacio exige la versión leída; si otro guardó
-- antes responde {"conflicto": true} y la app REBASA su parche sobre lo más
-- reciente (fusiona por elemento; si el mismo elemento cambió en los dos
-- lados gana el servidor y lo local queda aparte con aviso).
--
-- Se aplica junto con el despliegue de la app que usa estas funciones (la app
-- anterior escribía la tabla directamente y dejaría de guardar).
-- Reversión: ver el final del archivo.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Datos sensibles fuera del JSON
-- ---------------------------------------------------------------------------
create table if not exists public.espacio_sensibles (
  organizacion_id uuid not null references public.organizaciones(id) on delete cascade,
  -- id del documento dentro del espacio («d-…») y su autor (id de auth.users en texto)
  documento_id text not null,
  autor_id text not null default '',
  datos jsonb not null default '{}'::jsonb,
  actualizado_por uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (organizacion_id, documento_id)
);
alter table public.espacio_sensibles enable row level security;

-- Igual que puedeVerSensibles: el autor, la coordinación y la administración
create or replace function public.puede_ver_sensibles(org uuid, autor text)
returns boolean language sql stable security definer
set search_path = pg_catalog, public
as $$
  select coalesce(public.rol_en(org) in ('admin', 'supervisor')
    or (public.rol_en(org) = 'tecnico' and autor = auth.uid()::text), false)
$$;
revoke execute on function public.puede_ver_sensibles(uuid, text) from public, anon;
grant execute on function public.puede_ver_sensibles(uuid, text) to authenticated;

drop policy if exists espacio_sensibles_ver on public.espacio_sensibles;
create policy espacio_sensibles_ver on public.espacio_sensibles for select to authenticated
  using (public.puede_ver_sensibles(organizacion_id, autor_id));
-- Solo lectura con RLS; se escriben únicamente desde guardar_espacio
revoke all on public.espacio_sensibles from anon, authenticated;
grant select on public.espacio_sensibles to authenticated;

-- Claves de un acta: { claveMaestra, claveInstalador, usuarios: [claveTelefonica por posición] }
create or replace function public.espacio_claves_de(doc jsonb)
returns jsonb language sql immutable
set search_path = pg_catalog, public
as $$
  select jsonb_build_object(
    'claveMaestra', coalesce(doc #>> '{datos,claveMaestra}', ''),
    'claveInstalador', coalesce(doc #>> '{datos,claveInstalador}', ''),
    'usuarios', coalesce((
      select jsonb_agg(coalesce(case when jsonb_typeof(u) = 'object' then u ->> 'claveTelefonica' end, '') order by i)
      from jsonb_array_elements(case when jsonb_typeof(doc #> '{datos,usuarios}') = 'array' then doc #> '{datos,usuarios}' else '[]'::jsonb end)
        with ordinality as t(u, i)
    ), '[]'::jsonb))
$$;

-- El acta sin claves (vacías), como sinClaves de src/modulos/actas/claves.ts
create or replace function public.espacio_sin_claves(doc jsonb)
returns jsonb language plpgsql immutable
set search_path = pg_catalog, public
as $$
declare d jsonb;
begin
  if doc ->> 'tipo' is distinct from 'acta' or jsonb_typeof(doc -> 'datos') is distinct from 'object' then
    return doc;
  end if;
  d := (doc -> 'datos') || '{"claveMaestra": "", "claveInstalador": ""}'::jsonb;
  if jsonb_typeof(d -> 'usuarios') = 'array' then
    d := jsonb_set(d, '{usuarios}', coalesce((
      select jsonb_agg(case when jsonb_typeof(u) = 'object' then u || '{"claveTelefonica": ""}'::jsonb else u end order by i)
      from jsonb_array_elements(d -> 'usuarios') with ordinality as t(u, i)), '[]'::jsonb));
  end if;
  return jsonb_set(doc, '{datos}', d);
end $$;

-- El acta con sus claves de vuelta (para quien puede verlas)
create or replace function public.espacio_con_claves(doc jsonb, claves jsonb)
returns jsonb language plpgsql immutable
set search_path = pg_catalog, public
as $$
declare d jsonb;
begin
  if claves is null or jsonb_typeof(doc -> 'datos') is distinct from 'object' then
    return doc;
  end if;
  d := (doc -> 'datos') || jsonb_build_object(
    'claveMaestra', coalesce(claves ->> 'claveMaestra', ''),
    'claveInstalador', coalesce(claves ->> 'claveInstalador', ''));
  if jsonb_typeof(d -> 'usuarios') = 'array' then
    d := jsonb_set(d, '{usuarios}', coalesce((
      select jsonb_agg(case when jsonb_typeof(u) = 'object'
        then u || jsonb_build_object('claveTelefonica', coalesce(claves -> 'usuarios' ->> (i - 1)::int, ''))
        else u end order by i)
      from jsonb_array_elements(d -> 'usuarios') with ordinality as t(u, i)), '[]'::jsonb));
  end if;
  return jsonb_set(doc, '{datos}', d);
end $$;

-- Las claves que ya estén dentro del JSON pasan a la tabla aparte (antes de quitar el acceso directo)
do $$
declare r record;
begin
  for r in select organizacion_id, estado from public.espacios
           where jsonb_typeof(estado -> 'documentos') = 'array'
             and exists (select 1 from jsonb_array_elements(estado -> 'documentos') d where d ->> 'tipo' = 'acta')
  loop
    insert into public.espacio_sensibles (organizacion_id, documento_id, autor_id, datos)
    select r.organizacion_id, d ->> 'id', coalesce(d ->> 'autorId', ''), public.espacio_claves_de(d)
    from jsonb_array_elements(r.estado -> 'documentos') d
    where d ->> 'tipo' = 'acta' and d ->> 'id' is not null
    on conflict (organizacion_id, documento_id) do nothing;
    update public.espacios
      set estado = jsonb_set(estado, '{documentos}', (
            select jsonb_agg(public.espacio_sin_claves(d) order by i)
            from jsonb_array_elements(estado -> 'documentos') with ordinality as t(d, i))),
          version = version + 1
      where organizacion_id = r.organizacion_id;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Sin acceso directo a la tabla: solo por las funciones
-- ---------------------------------------------------------------------------
drop policy if exists espacios_ver on public.espacios;
drop policy if exists espacios_guardar on public.espacios;
revoke all on public.espacios from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Lectura filtrada por rol
-- ---------------------------------------------------------------------------
create or replace function public.leer_espacio(p_org uuid)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public
as $$
declare
  v_rol text := public.rol_en(p_org);
  v_uid text := auth.uid()::text;
  e record;
  est jsonb;
begin
  if v_rol is null or v_rol not in ('admin', 'supervisor', 'tecnico') then
    raise exception 'sin_acceso' using errcode = '42501';
  end if;
  select estado, version into e from public.espacios where organizacion_id = p_org;
  if not found then
    return null;
  end if;
  est := coalesce(e.estado, '{}'::jsonb);
  if jsonb_typeof(est -> 'documentos') = 'array' then
    est := jsonb_set(est, '{documentos}', coalesce((
      select jsonb_agg(
        case when d ->> 'tipo' = 'acta' and (v_rol in ('admin', 'supervisor') or d ->> 'autorId' = v_uid)
          then public.espacio_con_claves(d, s.datos) else public.espacio_sin_claves(d) end
        order by i)
      from jsonb_array_elements(est -> 'documentos') with ordinality as t(d, i)
      left join public.espacio_sensibles s on s.organizacion_id = p_org and s.documento_id = d ->> 'id'
      where v_rol = 'admin'
         or ((d ->> 'tipo') is distinct from 'cotizacion' and (v_rol = 'supervisor' or d ->> 'autorId' = v_uid))
    ), '[]'::jsonb));
  end if;
  if v_rol <> 'admin' then
    est := est - 'cuentas' - 'auditoria' - 'enlaces';
    if jsonb_typeof(est -> 'notificaciones') = 'array' then
      est := jsonb_set(est, '{notificaciones}', coalesce((
        select jsonb_agg(n order by i) from jsonb_array_elements(est -> 'notificaciones') with ordinality as t(n, i)
        where n ->> 'para' in (v_rol, v_uid)), '[]'::jsonb));
    end if;
    if jsonb_typeof(est -> 'config') = 'object' then
      est := jsonb_set(est, '{config}', (est -> 'config') - 'banco' - 'tipoCuenta' - 'numeroCuenta' - 'titularCuenta' - 'serviciosPropios');
    end if;
  end if;
  -- Valor del servicio del cliente (0018): solo la administración y la supervisión lo ven
  if v_rol = 'tecnico' and jsonb_typeof(est -> 'clientes') = 'array' then
    est := jsonb_set(est, '{clientes}', coalesce((
      select jsonb_agg(c - 'valorServicio' order by i) from jsonb_array_elements(est -> 'clientes') with ordinality as t(c, i)), '[]'::jsonb));
  end if;
  return jsonb_build_object('estado', est, 'version', e.version, 'rol', v_rol);
end $$;

create or replace function public.version_espacio(p_org uuid)
returns bigint language plpgsql stable security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.tiene_rol(p_org, array['admin', 'supervisor', 'tecnico']) then
    raise exception 'sin_acceso' using errcode = '42501';
  end if;
  return (select version from public.espacios where organizacion_id = p_org);
end $$;

-- ---------------------------------------------------------------------------
-- 4. Reglas por elemento (lo que la app ya exige en permisos.ts y DemoProvider)
-- ---------------------------------------------------------------------------
-- ¿Vacío? (para «completar solo los campos vacíos» del cliente)
create or replace function public.espacio_vacio(v jsonb)
returns boolean language sql immutable
set search_path = pg_catalog, public
as $$
  select v is null or v = 'null'::jsonb or v = '""'::jsonb or v = '[]'::jsonb or v = '{}'::jsonb
$$;

-- Devuelve el elemento a guardar (quizá ajustado) o null si el rol no puede ponerlo
create or replace function public.espacio_permitir(p_col text, p_viejo jsonb, p_nuevo jsonb, p_uid text, p_rol text)
returns jsonb language plpgsql immutable
set search_path = pg_catalog, public
as $$
declare
  ve text := coalesce(p_viejo ->> 'estado', '');
  ne text := coalesce(p_nuevo ->> 'estado', '');
  k text;
  v jsonb;
begin
  if p_rol = 'admin' then
    return p_nuevo;
  end if;
  if p_col = 'documentos' then
    -- Lo comercial es solo de la administración
    if p_nuevo ->> 'tipo' = 'cotizacion' or p_viejo ->> 'tipo' = 'cotizacion' then return null; end if;
    if p_viejo is null then
      -- Documento nuevo: propio y sin aprobar
      if p_nuevo ->> 'autorId' is distinct from p_uid or ne not in ('borrador', 'en_revision') then return null; end if;
      return p_nuevo;
    end if;
    -- Lo que identifica al documento no cambia
    if (p_nuevo -> 'tipo', p_nuevo -> 'autorId', p_nuevo -> 'codigo', p_nuevo -> 'consecutivo')
       is distinct from (p_viejo -> 'tipo', p_viejo -> 'autorId', p_viejo -> 'codigo', p_viejo -> 'consecutivo') then
      return null;
    end if;
    if p_viejo ->> 'autorId' = p_uid then
      -- Flujo del autor: nunca se aprueba ni se rechaza a sí mismo; lo aprobado solo se cierra
      -- (firma del cliente en sitio) y lo aprobado o cerrado no cambia de contenido
      if ne = 'aprobado' and ve <> 'aprobado' then return null; end if;
      if ne = 'rechazado' and ve <> 'rechazado' then return null; end if;
      if ne = 'cerrado' and ve not in ('aprobado', 'cerrado') then return null; end if;
      if ve = 'cerrado' and ne <> 'cerrado' then return null; end if;
      if ve = 'aprobado' and ne not in ('aprobado', 'cerrado') then return null; end if;
      if ve in ('aprobado', 'cerrado') and ne = ve and (p_nuevo -> 'datos') is distinct from (p_viejo -> 'datos') then return null; end if;
      return p_nuevo;
    end if;
    if p_rol = 'supervisor' then
      -- Revisión de lo ajeno: aprobar, rechazar o cerrar; sin editar el contenido en los demás casos
      if ve = 'en_revision' and ne in ('aprobado', 'rechazado', 'cerrado') then return p_nuevo; end if;
      if ve = 'aprobado' and ne = 'cerrado' then return p_nuevo; end if;
      if ne = ve and (p_nuevo -> 'datos') is not distinct from (p_viejo -> 'datos') then return p_nuevo; end if;
      return null;
    end if;
    return null;
  elsif p_col = 'clientes' then
    if p_rol = 'supervisor' then return p_nuevo; end if;
    -- Técnico: el servicio que se le carga al cliente y su valor (0018) no son suyos. Un cliente
    -- nuevo queda sin servicio; en uno existente se conserva lo guardado (él no ve el valor).
    if p_viejo is null then
      return (p_nuevo - 'valorServicio' - 'periodicidadServicio') || '{"servicio": "ninguno"}'::jsonb;
    end if;
    p_nuevo := (p_nuevo - 'servicio' - 'valorServicio' - 'periodicidadServicio')
      || jsonb_strip_nulls(jsonb_build_object('servicio', p_viejo -> 'servicio', 'valorServicio', p_viejo -> 'valorServicio', 'periodicidadServicio', p_viejo -> 'periodicidadServicio'));
    -- Técnico: solo completa los campos vacíos de un cliente existente
    for k, v in select * from jsonb_each(p_viejo) loop
      if not public.espacio_vacio(v) and (p_nuevo -> k) is distinct from v then return null; end if;
    end loop;
    return p_nuevo;
  elsif p_col = 'proyectos' then
    if p_rol = 'supervisor' then return p_nuevo; end if;
    -- Técnico: solo el proyecto nuevo (activo) que crea desde un formato
    if p_viejo is null and p_nuevo ->> 'estado' = 'activo' then return p_nuevo; end if;
    return null;
  elsif p_col = 'equipos' then
    return p_nuevo;
  elsif p_col = 'notificaciones' then
    if p_viejo is null then return p_nuevo; end if;
    -- Solo marcar como leídos sus avisos
    if p_viejo ->> 'para' in (p_uid, p_rol) and (p_nuevo - 'leida') = (p_viejo - 'leida') then return p_nuevo; end if;
    return null;
  elsif p_col = 'auditoria' then
    if p_viejo is null and p_nuevo ->> 'usuarioId' = p_uid then return p_nuevo; end if;
    return null;
  elsif p_col = 'usuarios' then
    -- Solo su propia ficha; el rol real es el de `miembros`
    if p_nuevo ->> 'id' = p_uid then return p_nuevo || jsonb_build_object('rol', p_rol, 'activo', true); end if;
    return null;
  end if;
  -- cuentas, enlaces y cualquier otra colección: solo la administración
  return null;
end $$;

create or replace function public.espacio_puede_quitar(p_col text, p_viejo jsonb, p_uid text, p_rol text, p_estado jsonb)
returns boolean language plpgsql immutable
set search_path = pg_catalog, public
as $$
begin
  if p_rol = 'admin' then return true; end if;
  if p_col = 'documentos' then
    return p_viejo ->> 'autorId' = p_uid and p_viejo ->> 'estado' = 'borrador' and (p_viejo ->> 'tipo') is distinct from 'cotizacion';
  elsif p_col in ('clientes', 'proyectos') then
    return p_rol = 'supervisor';
  elsif p_col = 'equipos' then
    return true;
  elsif p_col = 'notificaciones' then
    -- Avisos de sus propios documentos (p. ej. «envió … a revisión» al retirar el envío)
    return exists (select 1 from jsonb_array_elements(coalesce(p_estado -> 'documentos', '[]'::jsonb)) d
                   where d ->> 'id' = p_viejo ->> 'docId' and d ->> 'autorId' = p_uid);
  end if;
  return false;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Aplicar un parche (mismo resultado que aplicarCambios de la app)
-- ---------------------------------------------------------------------------
create or replace function public.espacio_aplicar(p_org uuid, p_estado jsonb, p_cambios jsonb, p_uid text, p_rol text)
returns jsonb language plpgsql
set search_path = pg_catalog, public
as $$
declare
  est jsonb := coalesce(p_estado, '{}'::jsonb);
  rech jsonb := '[]'::jsonb;
  col text;
  ccol jsonb;
  clave text;
  lista jsonb;
  nuevos jsonb;
  item jsonb;
  permitido jsonb;
  viejo jsonb;
  vid text;
  cfg jsonb;
  k text;
  v jsonb;
  vals jsonb;
begin
  if jsonb_typeof(p_cambios) is distinct from 'object' then
    raise exception 'cambios_invalidos' using errcode = '22023';
  end if;

  -- Colecciones: poner (actualiza en su lugar o agrega) y quitar
  for col, ccol in select * from jsonb_each(coalesce(p_cambios -> 'colecciones', '{}'::jsonb)) loop
    if col not in ('usuarios', 'clientes', 'documentos', 'notificaciones', 'auditoria', 'cuentas', 'proyectos', 'equipos', 'enlaces') then
      rech := rech || to_jsonb(col);
      continue;
    end if;
    clave := case when col = 'enlaces' then 'token' else 'id' end;
    lista := case when jsonb_typeof(est -> col) = 'array' then est -> col else '[]'::jsonb end;
    nuevos := '[]'::jsonb;
    for item in select x from jsonb_array_elements(case when jsonb_typeof(ccol -> 'poner') = 'array' then ccol -> 'poner' else '[]'::jsonb end) x loop
      vid := item ->> clave;
      if jsonb_typeof(item) is distinct from 'object' or vid is null then
        rech := rech || to_jsonb(col);
        continue;
      end if;
      select x into viejo from jsonb_array_elements(lista) x where x ->> clave = vid limit 1;
      if not found then viejo := null; end if;
      permitido := public.espacio_permitir(col, viejo, item, p_uid, p_rol);
      if permitido is null then
        rech := rech || to_jsonb(col || ':' || vid);
        continue;
      end if;
      -- Claves del acta: a la tabla aparte (el autor queda para la RLS); el JSON queda sin ellas
      if col = 'documentos' and permitido ->> 'tipo' = 'acta' then
        insert into public.espacio_sensibles (organizacion_id, documento_id, autor_id, datos, actualizado_por, updated_at)
        values (p_org, vid, coalesce(permitido ->> 'autorId', ''), public.espacio_claves_de(permitido), auth.uid(), now())
        on conflict (organizacion_id, documento_id) do update
          set autor_id = excluded.autor_id, datos = excluded.datos, actualizado_por = excluded.actualizado_por, updated_at = now();
        permitido := public.espacio_sin_claves(permitido);
      end if;
      if viejo is null then
        nuevos := nuevos || jsonb_build_array(permitido);
      else
        lista := (select jsonb_agg(case when x ->> clave = vid then permitido else x end order by i)
                  from jsonb_array_elements(lista) with ordinality as t(x, i));
      end if;
    end loop;
    for vid in select jsonb_array_elements_text(case when jsonb_typeof(ccol -> 'quitar') = 'array' then ccol -> 'quitar' else '[]'::jsonb end) loop
      select x into viejo from jsonb_array_elements(lista) x where x ->> clave = vid limit 1;
      if not found then continue; end if;
      if not public.espacio_puede_quitar(col, viejo, p_uid, p_rol, est) then
        rech := rech || to_jsonb(col || ':' || vid);
        continue;
      end if;
      lista := coalesce((select jsonb_agg(x order by i) from jsonb_array_elements(lista) with ordinality as t(x, i)
                         where (x ->> clave) is distinct from vid), '[]'::jsonb);
    end loop;
    -- Lo nuevo va al principio (usuarios y clientes, al final), como en la app
    est := jsonb_set(est, array[col], case when col in ('usuarios', 'clientes') then lista || nuevos else nuevos || lista end);
  end loop;

  -- Configuración general: solo la administración (null quita la clave)
  if jsonb_typeof(p_cambios -> 'config') = 'object' then
    if p_rol = 'admin' then
      cfg := case when jsonb_typeof(est -> 'config') = 'object' then est -> 'config' else '{}'::jsonb end;
      for k, v in select * from jsonb_each(p_cambios -> 'config') loop
        cfg := case when v = 'null'::jsonb then cfg - k else cfg || jsonb_build_object(k, v) end;
      end loop;
      est := jsonb_set(est, '{config}', cfg);
    else
      rech := rech || '"config"'::jsonb;
    end if;
  end if;

  -- Opciones «＋ Agregar otro»: cualquiera agrega; solo la administración quita
  if jsonb_typeof(p_cambios -> 'opciones') = 'object' then
    cfg := case when jsonb_typeof(est -> 'config') = 'object' then est -> 'config' else '{}'::jsonb end;
    if jsonb_typeof(cfg -> 'opcionesPropias') is distinct from 'object' then
      cfg := cfg || '{"opcionesPropias": {}}'::jsonb;
    end if;
    for k, v in select * from jsonb_each(case when jsonb_typeof(p_cambios #> '{opciones,agregar}') = 'object' then p_cambios #> '{opciones,agregar}' else '{}'::jsonb end) loop
      vals := case when jsonb_typeof(cfg #> array['opcionesPropias', k]) = 'array' then cfg #> array['opcionesPropias', k] else '[]'::jsonb end;
      vals := vals || coalesce((select jsonb_agg(x order by i) from jsonb_array_elements(case when jsonb_typeof(v) = 'array' then v else '[]'::jsonb end) with ordinality as t(x, i)
                                where jsonb_typeof(x) = 'string' and not vals @> jsonb_build_array(x)), '[]'::jsonb);
      cfg := jsonb_set(cfg, array['opcionesPropias', k], vals);
    end loop;
    if jsonb_typeof(p_cambios #> '{opciones,quitar}') = 'object' then
      if p_rol = 'admin' then
        for k, v in select * from jsonb_each(p_cambios #> '{opciones,quitar}') loop
          if jsonb_typeof(cfg #> array['opcionesPropias', k]) = 'array' then
            cfg := jsonb_set(cfg, array['opcionesPropias', k], coalesce((
              select jsonb_agg(x order by i) from jsonb_array_elements(cfg #> array['opcionesPropias', k]) with ordinality as t(x, i)
              where not (case when jsonb_typeof(v) = 'array' then v else '[]'::jsonb end) @> jsonb_build_array(x)), '[]'::jsonb));
          end if;
        end loop;
      else
        rech := rech || '"opciones"'::jsonb;
      end if;
    end if;
    est := jsonb_set(est, '{config}', cfg);
  end if;

  -- Consecutivos: solo suben (no se reutilizan números)
  if jsonb_typeof(p_cambios -> 'consecutivos') = 'object' then
    cfg := case when jsonb_typeof(est -> 'consecutivos') = 'object' then est -> 'consecutivos' else '{}'::jsonb end;
    for k, v in select * from jsonb_each(p_cambios -> 'consecutivos') loop
      if jsonb_typeof(v) = 'number' and (jsonb_typeof(cfg -> k) is distinct from 'number' or (v)::numeric > (cfg ->> k)::numeric) then
        cfg := cfg || jsonb_build_object(k, v);
      end if;
    end loop;
    est := jsonb_set(est, '{consecutivos}', cfg);
  end if;

  return jsonb_build_object('estado', est, 'rechazados', rech);
end $$;

-- ---------------------------------------------------------------------------
-- 6. Guardar: versión optimista + parche validado
-- ---------------------------------------------------------------------------
create or replace function public.guardar_espacio(p_org uuid, p_version bigint, p_cambios jsonb)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare
  v_rol text := public.rol_en(p_org);
  e record;
  r jsonb;
begin
  if v_rol is null or v_rol not in ('admin', 'supervisor', 'tecnico') or auth.uid() is null then
    raise exception 'sin_acceso' using errcode = '42501';
  end if;
  select estado, version into e from public.espacios where organizacion_id = p_org for update;
  if not found then
    raise exception 'sin_espacio' using errcode = 'P0002';
  end if;
  if e.version <> p_version then
    return jsonb_build_object('conflicto', true, 'version', e.version);
  end if;
  r := public.espacio_aplicar(p_org, e.estado, p_cambios, auth.uid()::text, v_rol);
  update public.espacios set estado = r -> 'estado', version = e.version + 1 where organizacion_id = p_org;
  return jsonb_build_object('version', e.version + 1, 'rechazados', r -> 'rechazados');
end $$;

-- Las funciones internas no se llaman desde la API
revoke execute on function public.espacio_claves_de(jsonb), public.espacio_sin_claves(jsonb), public.espacio_con_claves(jsonb, jsonb),
  public.espacio_vacio(jsonb), public.espacio_permitir(text, jsonb, jsonb, text, text),
  public.espacio_puede_quitar(text, jsonb, text, text, jsonb), public.espacio_aplicar(uuid, jsonb, jsonb, text, text)
  from public, anon, authenticated;
revoke execute on function public.leer_espacio(uuid), public.version_espacio(uuid), public.guardar_espacio(uuid, bigint, jsonb) from public, anon;
grant execute on function public.leer_espacio(uuid), public.version_espacio(uuid), public.guardar_espacio(uuid, bigint, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Reversión (manual, solo si hay que volver a la app anterior):
--   update public.espacios e set version = version + 1, estado = jsonb_set(estado, '{documentos}', (
--     select jsonb_agg(case when s.datos is null then d else public.espacio_con_claves(d, s.datos) end order by i)
--     from jsonb_array_elements(e.estado -> 'documentos') with ordinality t(d, i)
--     left join public.espacio_sensibles s on s.organizacion_id = e.organizacion_id and s.documento_id = d ->> 'id'))
--   where jsonb_typeof(estado -> 'documentos') = 'array';
--   -- y volver a crear las políticas espacios_ver / espacios_guardar y el grant de 0012.
-- ---------------------------------------------------------------------------

-- ======================== supabase/migrations/0017_espacio_historial.sql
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

-- ======================== supabase/migrations/0018_clientes_servicio.sql
-- ============================================================================
-- FormatoDigital — 0018 Clientes: servicio que se le carga y su valor (pedido de Magno, SOTEC)
--
--  «Al crear un cliente no sale qué servicio se le va a cargar»: cada cliente lleva su
--  servicio (GPS vehicular, Internet, Asistencia técnica o Ningún servicio), el valor en
--  pesos (COP, entero; obligatorio y mayor que 0 si hay servicio) y la periodicidad del
--  cobro (mensual por defecto, anual o pago único). Los clientes que ya existían quedan
--  con «ninguno».
--
--  Quién lo pone: quien gestiona clientes (admin y supervisor, política clientes_escribir
--  de 0001). El técnico que registra un cliente desde un formato (0013) solo lo crea sin
--  servicio ni valor; completar_cliente (0013) no toca estas columnas.
--
--  Numeración: 0016 y 0017 quedan para la rama seguridad-paso-1 (espacio seguro), aún sin
--  unir; esta va después para que el orden no choque.
--
-- La aplicación (fase 1, `espacios`) aplica lo mismo en src/nucleo/tipos.ts
-- (Cliente.servicio, valorServicio, periodicidadServicio) y src/nucleo/servicios.ts.
-- ============================================================================

alter table public.clientes
  add column if not exists servicio text not null default 'ninguno',
  add column if not exists valor_servicio numeric(14, 0),
  add column if not exists periodicidad_servicio text not null default 'mensual';

alter table public.clientes drop constraint if exists clientes_servicio_valido;
alter table public.clientes
  add constraint clientes_servicio_valido check (servicio in ('gps_vehicular', 'internet', 'asistencia_tecnica', 'ninguno'));

alter table public.clientes drop constraint if exists clientes_periodicidad_servicio_valida;
alter table public.clientes
  add constraint clientes_periodicidad_servicio_valida check (periodicidad_servicio in ('mensual', 'anual', 'unico'));

-- Con servicio, el valor es obligatorio y mayor que 0; sin servicio, no lleva valor
alter table public.clientes drop constraint if exists clientes_valor_servicio_valido;
alter table public.clientes
  add constraint clientes_valor_servicio_valido check (
    (servicio = 'ninguno' and valor_servicio is null)
    or (servicio <> 'ninguno' and valor_servicio > 0 and valor_servicio <= 999999999999)
  );

comment on column public.clientes.servicio is
  'Servicio que se le carga al cliente: gps_vehicular, internet, asistencia_tecnica o ninguno.';
comment on column public.clientes.valor_servicio is
  'Valor del servicio en pesos colombianos (entero). Obligatorio y > 0 si hay servicio; null sin servicio.';
comment on column public.clientes.periodicidad_servicio is
  'Cada cuánto se cobra el valor del servicio: mensual (por defecto), anual o unico.';

-- El técnico registra clientes desde un formato SIN servicio ni valor (eso lo decide quien
-- gestiona clientes). Misma política de 0013 con esa condición más.
drop policy if exists clientes_registrar_tecnico on public.clientes;
create policy clientes_registrar_tecnico on public.clientes for insert to authenticated
  with check (public.tiene_rol(organizacion_id, array['tecnico']) and activo and servicio = 'ninguno' and valor_servicio is null);

-- Para listar el directorio por servicio
create index if not exists clientes_org_servicio_idx on public.clientes (organizacion_id, servicio);

-- ======================== supabase/migrations/0019_actividades.sql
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

-- ======================== supabase/seed.sql
-- ============================================================================
-- Datos iniciales del piloto: organización SOTEC, sus formatos y clientes.
-- Los usuarios se crean desde Supabase Auth (invitación por correo) y luego se
-- agregan a `miembros` con su rol.
-- ============================================================================
insert into public.organizaciones (slug, nombre, nit, config)
values ('sotec', 'SOTEC', '', '{"vigenciaPermisoHoras": 12, "exigirFirmaCliente": true}')
on conflict (slug) do nothing;

with o as (select id from public.organizaciones where slug = 'sotec')
insert into public.formatos (organizacion_id, clave, codigo, nombre, version, fecha_version, prefijo)
select o.id, f.clave, f.codigo, f.nombre, f.version, f.fecha::date, f.prefijo
from o, (values
  ('reporte',      'FO-GSST-22', 'Formato de reporte técnico', '01', '2020-03-01', 'RT'),
  ('permiso',      'F-GSST-13',  'Permiso de trabajo',         '01', '2019-03-01', 'PT'),
  ('cuenta_cobro', 'CC-01',      'Cuenta de cobro',            '01', null,         'CC'),
  ('orden',        'OS-01',      'Orden de servicio',          '01', null,         'OS'),
  ('gasto',        'FO-GSST-25', 'Formato de legalización y registro de gastos operativos', '01', '2020-03-01', 'LG'),
  ('cotizacion',   'FO-COM-01',  'Cotización',                 '01', '2026-10-01', 'COT')
) as f(clave, codigo, nombre, version, fecha, prefijo)
on conflict (organizacion_id, clave) do nothing;

-- Internos: el cliente no los ve. La cotización sí (visible_cliente = true por defecto)
update public.formatos set visible_cliente = false where clave = 'gasto';
update public.formatos set visible_cliente = true where clave = 'cotizacion';

with o as (select id from public.organizaciones where slug = 'sotec')
insert into public.clientes (organizacion_id, nombre, direccion, contacto, cargo, correo, telefono)
select o.id, c.* from o, (values
  ('Ladrillera Arcillas del Caribe', 'Zona Industrial, Cartagena', 'Ing. Daniel', 'Ing. sistemas', 'sistemas@arcillasdelcaribe.example', '3000000000')
) as c(nombre, direccion, contacto, cargo, correo, telefono)
on conflict (organizacion_id, nombre) do nothing;
