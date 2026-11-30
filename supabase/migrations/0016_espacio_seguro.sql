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
