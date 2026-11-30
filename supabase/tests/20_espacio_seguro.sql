-- Pruebas del espacio de la empresa con permisos en la base (0016) y su historial (0017).
-- Corre después de 10_rls_y_flujo.sql (usa sus organizaciones, usuarios y miembros):
--   a1 admin · a2 supervisor · a3 técnico · a4 técnico 2 · a5 cliente · b1 admin de otra empresa.
\set ON_ERROR_STOP on
set client_min_messages = warning;
\pset tuples_only on
\pset format unaligned
reset role;

create or replace function pg_temp.como(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid::text, ''), false);
  if uid is null then execute 'set role anon'; else execute 'set role authenticated'; end if;
end $$;

-- Falla si la sentencia NO lanza error (para probar lo prohibido)
create or replace function pg_temp.debe_fallar(sql text, msg text) returns void language plpgsql as $$
begin
  begin
    execute sql;
  exception when others then
    return;
  end;
  raise exception 'debía fallar: %', msg;
end $$;
grant execute on function pg_temp.debe_fallar(text, text) to anon, authenticated;

create temp table r (k text primary key, v jsonb);
grant all on r to anon, authenticated;

-- ------------------------------------------------ 0. espacio de prueba (como lo dejaría la app)
insert into public.espacios (organizacion_id) values ('10000000-0000-0000-0000-000000000001') on conflict do nothing;
insert into public.espacios (organizacion_id) values ('20000000-0000-0000-0000-000000000002') on conflict do nothing;

-- ------------------------------------------------ 0b. 0016 sacó las claves de los espacios existentes
do $$ declare e record; begin
  select * into e from public.espacios where organizacion_id = '30000000-0000-0000-0000-000000000003';
  assert e.version = 5, '0016 sube la versión del espacio que tenía claves (las apps recargan)';
  assert e.estado::text not like '%1111%' and e.estado::text not like '%2222%' and e.estado::text not like '%3333%', '0016 quita las claves del JSON';
  assert e.estado #>> '{documentos,1,datos,asunto}' = 'sin claves', '0016 no toca los demás documentos';
  assert (select datos from public.espacio_sensibles where organizacion_id = e.organizacion_id and documento_id = 'd-viejo')
    = '{"claveMaestra": "1111", "claveInstalador": "2222", "usuarios": ["3333"]}'::jsonb, '0016 pasa las claves a espacio_sensibles';
end $$;

-- ------------------------------------------------ 1. nadie toca la tabla directamente
select pg_temp.como('00000000-0000-0000-0000-0000000000a3');
select pg_temp.debe_fallar($q$select estado from public.espacios$q$, 'el técnico no lee la tabla espacios');
select pg_temp.debe_fallar($q$update public.espacios set estado = '{}', version = version + 1$q$, 'el técnico no reescribe la tabla espacios');
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
select pg_temp.debe_fallar($q$update public.espacios set estado = '{}', version = version + 1$q$, 'ni el admin escribe la tabla directamente (solo por guardar_espacio)');
reset role;

-- ------------------------------------------------ 2. el admin arma el espacio
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
insert into r select 'g1', public.guardar_espacio('10000000-0000-0000-0000-000000000001', 0, $j${
  "colecciones": {
    "usuarios": { "poner": [
      {"id": "00000000-0000-0000-0000-0000000000a1", "nombre": "Gerencia", "rol": "admin", "activo": true},
      {"id": "00000000-0000-0000-0000-0000000000a3", "nombre": "Técnico", "rol": "tecnico", "activo": true}
    ] },
    "clientes": { "poner": [ {"id": "c1", "nombre": "Cliente Uno", "correo": "", "telefono": "300", "activo": true, "servicio": "internet", "valorServicio": 350000, "periodicidadServicio": "mensual"} ] },
    "documentos": { "poner": [
      {"id": "d-acta", "tipo": "acta", "autorId": "00000000-0000-0000-0000-0000000000a3", "estado": "en_revision", "codigo": "AE-001-26", "consecutivo": 1,
       "datos": {"cliente": "Cliente Uno", "claveMaestra": "4321", "claveInstalador": "9876", "usuarios": [{"nombre": "Portero", "claveTelefonica": "5555"}, {"nombre": "Admin", "claveTelefonica": ""}]}},
      {"id": "d-rt4", "tipo": "reporte", "autorId": "00000000-0000-0000-0000-0000000000a4", "estado": "borrador", "codigo": "RT-001-26", "consecutivo": 1, "datos": {"asunto": "del técnico 2"}},
      {"id": "d-rt3", "tipo": "reporte", "autorId": "00000000-0000-0000-0000-0000000000a3", "estado": "aprobado", "codigo": "RT-002-26", "consecutivo": 2, "datos": {"asunto": "aprobado del técnico"}},
      {"id": "d-cot", "tipo": "cotizacion", "autorId": "00000000-0000-0000-0000-0000000000a1", "estado": "aprobado", "codigo": "COT-001-26", "consecutivo": 1, "datos": {"total": 1000}}
    ] },
    "cuentas": { "poner": [ {"id": "cc1", "codigo": "CC-001-26", "total": 5000} ] },
    "auditoria": { "poner": [ {"id": "a1", "usuarioId": "00000000-0000-0000-0000-0000000000a1", "accion": "Creó"} ] },
    "notificaciones": { "poner": [
      {"id": "n-sup", "para": "supervisor", "texto": "para la coordinación", "leida": false},
      {"id": "n-tec", "para": "00000000-0000-0000-0000-0000000000a3", "texto": "para el técnico", "docId": "d-rt3", "leida": false}
    ] },
    "enlaces": { "poner": [ {"token": "tok1", "docId": "d-rt3"} ] }
  },
  "config": {"empresa": "SOTEC prueba", "banco": "Banco Real", "numeroCuenta": "123-456", "prefijoReporte": "RT"},
  "opciones": {"agregar": {"permiso.epp": ["Arnés"]}},
  "consecutivos": {"reporte-2026": 2, "acta-2026": 1}
}$j$);
do $$ begin
  assert (select v ->> 'version' from r where k = 'g1') = '1', 'el admin guarda (versión 1)';
  assert (select v -> 'rechazados' from r where k = 'g1') = '[]'::jsonb, 'al admin no se le rechaza nada';
end $$;
reset role;

-- Las claves NO quedan en el JSON: van a espacio_sensibles
do $$ begin
  assert (select estado::text from public.espacios where organizacion_id = '10000000-0000-0000-0000-000000000001') not like '%4321%', 'la clave maestra no queda en el JSON';
  assert (select estado::text from public.espacios where organizacion_id = '10000000-0000-0000-0000-000000000001') not like '%5555%', 'la clave telefónica no queda en el JSON';
  assert (select datos ->> 'claveMaestra' from public.espacio_sensibles where documento_id = 'd-acta') = '4321', 'la clave queda en espacio_sensibles';
  assert (select datos -> 'usuarios' from public.espacio_sensibles where documento_id = 'd-acta') = '["5555", ""]'::jsonb, 'claves telefónicas por posición';
  assert (select autor_id from public.espacio_sensibles where documento_id = 'd-acta') = '00000000-0000-0000-0000-0000000000a3', 'autor de las claves';
end $$;

-- ------------------------------------------------ 3. lectura filtrada por rol
-- Técnico autor: ve sus documentos con sus claves; nada comercial, ni auditoría, ni enlaces, ni banco
select pg_temp.como('00000000-0000-0000-0000-0000000000a3');
insert into r select 'l3', public.leer_espacio('10000000-0000-0000-0000-000000000001');
insert into r select 's3', to_jsonb(count(*)) from public.espacio_sensibles;
do $$ declare e jsonb := (select v -> 'estado' from r where k = 'l3'); begin
  assert (select jsonb_agg(d ->> 'id' order by d ->> 'id') from jsonb_array_elements(e -> 'documentos') d) = '["d-acta", "d-rt3"]'::jsonb, 'el técnico solo ve sus documentos';
  assert (select d #>> '{datos,claveMaestra}' from jsonb_array_elements(e -> 'documentos') d where d ->> 'id' = 'd-acta') = '4321', 'el autor ve sus claves';
  assert (select d #>> '{datos,usuarios,0,claveTelefonica}' from jsonb_array_elements(e -> 'documentos') d where d ->> 'id' = 'd-acta') = '5555', 'el autor ve la clave telefónica';
  assert not (e ? 'cuentas') and not (e ? 'auditoria') and not (e ? 'enlaces'), 'sin cuentas, auditoría ni enlaces';
  assert not (e -> 'config' ? 'banco') and not (e -> 'config' ? 'numeroCuenta'), 'sin datos bancarios';
  assert e #>> '{config,empresa}' = 'SOTEC prueba', 'el resto de la configuración sí';
  assert (select jsonb_agg(n ->> 'id') from jsonb_array_elements(e -> 'notificaciones') n) = '["n-tec"]'::jsonb, 'solo sus avisos';
  assert (select c ->> 'servicio' from jsonb_array_elements(e -> 'clientes') c where c ->> 'id' = 'c1') = 'internet', 'el técnico ve el servicio del cliente';
  assert not exists (select 1 from jsonb_array_elements(e -> 'clientes') c where c ? 'valorServicio'), 'el técnico no ve el valor del servicio';
  assert (select v from r where k = 's3') = '1'::jsonb, 'el autor ve la fila de sus claves (RLS)';
end $$;
reset role;

-- Otro técnico: no ve el acta ajena ni sus claves (ni por la función ni por la tabla)
select pg_temp.como('00000000-0000-0000-0000-0000000000a4');
insert into r select 'l4', public.leer_espacio('10000000-0000-0000-0000-000000000001');
insert into r select 's4', to_jsonb(count(*)) from public.espacio_sensibles;
do $$ declare e jsonb := (select v -> 'estado' from r where k = 'l4'); begin
  assert (select jsonb_agg(d ->> 'id') from jsonb_array_elements(e -> 'documentos') d) = '["d-rt4"]'::jsonb, 'el técnico 2 solo ve lo suyo';
  assert e::text not like '%4321%' and e::text not like '%9876%' and e::text not like '%5555%', 'el técnico 2 no lee ninguna clave';
  assert (select v from r where k = 's4') = '0'::jsonb, 'el técnico 2 no ve filas de espacio_sensibles (RLS)';
end $$;
reset role;

-- Supervisor: ve todos los documentos menos lo comercial, con las claves (revisa)
select pg_temp.como('00000000-0000-0000-0000-0000000000a2');
insert into r select 'l2', public.leer_espacio('10000000-0000-0000-0000-000000000001');
do $$ declare e jsonb := (select v -> 'estado' from r where k = 'l2'); begin
  assert (select jsonb_agg(d ->> 'id' order by d ->> 'id') from jsonb_array_elements(e -> 'documentos') d) = '["d-acta", "d-rt3", "d-rt4"]'::jsonb, 'el supervisor ve todo menos la cotización';
  assert (select d #>> '{datos,claveInstalador}' from jsonb_array_elements(e -> 'documentos') d where d ->> 'id' = 'd-acta') = '9876', 'el supervisor ve las claves';
  assert not (e ? 'cuentas'), 'el supervisor no ve cuentas de cobro';
end $$;
reset role;

-- Admin: todo, con claves
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
insert into r select 'l1', public.leer_espacio('10000000-0000-0000-0000-000000000001');
do $$ declare e jsonb := (select v -> 'estado' from r where k = 'l1'); begin
  assert jsonb_array_length(e -> 'documentos') = 4 and jsonb_array_length(e -> 'cuentas') = 1, 'el admin ve todo';
  assert e #>> '{config,banco}' = 'Banco Real', 'el admin ve el banco';
  assert (select d #>> '{datos,claveMaestra}' from jsonb_array_elements(e -> 'documentos') d where d ->> 'id' = 'd-acta') = '4321', 'el admin ve las claves';
end $$;
reset role;

-- Cliente, anónimo y otra empresa: nada
select pg_temp.como('00000000-0000-0000-0000-0000000000a5');
select pg_temp.debe_fallar($q$select public.leer_espacio('10000000-0000-0000-0000-000000000001')$q$, 'el cliente no lee el espacio');
select pg_temp.debe_fallar($q$select public.guardar_espacio('10000000-0000-0000-0000-000000000001', 1, '{}')$q$, 'el cliente no guarda el espacio');
reset role;
select pg_temp.como(null);
select pg_temp.debe_fallar($q$select public.leer_espacio('10000000-0000-0000-0000-000000000001')$q$, 'anónimo no lee el espacio');
select pg_temp.debe_fallar($q$select public.version_espacio('10000000-0000-0000-0000-000000000001')$q$, 'anónimo no consulta la versión');
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
select pg_temp.debe_fallar($q$select public.leer_espacio('10000000-0000-0000-0000-000000000001')$q$, 'otra empresa no lee el espacio');
select pg_temp.debe_fallar($q$select public.guardar_espacio('10000000-0000-0000-0000-000000000001', 1, '{}')$q$, 'otra empresa no guarda el espacio');
select pg_temp.debe_fallar($q$select public.espacio_aplicar('10000000-0000-0000-0000-000000000001', '{}', '{}', 'x', 'admin')$q$, 'las funciones internas no se llaman desde la API');
reset role;

-- ------------------------------------------------ 4. el técnico 2 intenta reescribir lo ajeno
select pg_temp.como('00000000-0000-0000-0000-0000000000a4');
insert into r select 'g4', public.guardar_espacio('10000000-0000-0000-0000-000000000001', 1, $j${
  "colecciones": {
    "documentos": {
      "poner": [
        {"id": "d-acta", "tipo": "acta", "autorId": "00000000-0000-0000-0000-0000000000a3", "estado": "en_revision", "codigo": "AE-001-26", "consecutivo": 1, "datos": {"claveMaestra": "0000"}},
        {"id": "d-rt4", "tipo": "reporte", "autorId": "00000000-0000-0000-0000-0000000000a4", "estado": "aprobado", "codigo": "RT-001-26", "consecutivo": 1, "datos": {"asunto": "me apruebo"}},
        {"id": "d-hack", "tipo": "reporte", "autorId": "00000000-0000-0000-0000-0000000000a3", "estado": "borrador", "codigo": "RT-009-26", "consecutivo": 9, "datos": {}},
        {"id": "d-cot2", "tipo": "cotizacion", "autorId": "00000000-0000-0000-0000-0000000000a4", "estado": "borrador", "codigo": "COT-009-26", "consecutivo": 9, "datos": {}},
        {"id": "d-nuevo4", "tipo": "reporte", "autorId": "00000000-0000-0000-0000-0000000000a4", "estado": "en_revision", "codigo": "RT-003-26", "consecutivo": 3, "datos": {"asunto": "nuevo"}}
      ],
      "quitar": ["d-rt3"]
    },
    "cuentas": { "poner": [ {"id": "cc1", "codigo": "CC-001-26", "total": 1} ] },
    "usuarios": { "poner": [
      {"id": "00000000-0000-0000-0000-0000000000a3", "nombre": "Cambiado", "rol": "admin"},
      {"id": "00000000-0000-0000-0000-0000000000a4", "nombre": "Técnico 2", "rol": "admin", "activo": true}
    ] },
    "clientes": { "poner": [ {"id": "c1", "nombre": "Otro nombre", "correo": "nuevo@x.co", "telefono": "300", "activo": true} ] },
    "auditoria": { "poner": [
      {"id": "a-falsa", "usuarioId": "00000000-0000-0000-0000-0000000000a1", "accion": "Firmó como gerencia"},
      {"id": "a-propia", "usuarioId": "00000000-0000-0000-0000-0000000000a4", "accion": "Creó"}
    ] },
    "enlaces": { "poner": [ {"token": "tok2", "docId": "d-rt4"} ] }
  },
  "config": {"banco": "Banco del atacante"},
  "opciones": {"agregar": {"permiso.epp": ["Casco"]}, "quitar": {"permiso.epp": ["Arnés"]}},
  "consecutivos": {"reporte-2026": 3, "acta-2026": 0}
}$j$);
reset role;
do $$
declare
  g jsonb := (select v from r where k = 'g4');
  e jsonb := (select estado from public.espacios where organizacion_id = '10000000-0000-0000-0000-000000000001');
begin
  assert g ->> 'version' = '2', 'el guardado aplica lo permitido (versión 2)';
  assert g -> 'rechazados' @> '["documentos:d-acta", "documentos:d-rt4", "documentos:d-hack", "documentos:d-cot2", "documentos:d-rt3", "cuentas:cc1", "usuarios:00000000-0000-0000-0000-0000000000a3", "clientes:c1", "auditoria:a-falsa", "enlaces:tok2", "config", "opciones"]'::jsonb,
    format('rechaza lo ajeno, lo comercial y la configuración: %s', g -> 'rechazados');
  assert (select datos ->> 'claveMaestra' from public.espacio_sensibles where documento_id = 'd-acta') = '4321', 'las claves ajenas no cambian';
  assert (select d ->> 'estado' from jsonb_array_elements(e -> 'documentos') d where d ->> 'id' = 'd-rt4') = 'borrador', 'no se aprueba a sí mismo';
  assert exists (select 1 from jsonb_array_elements(e -> 'documentos') d where d ->> 'id' = 'd-rt3'), 'no borra documentos ajenos';
  assert not exists (select 1 from jsonb_array_elements(e -> 'documentos') d where d ->> 'id' in ('d-hack', 'd-cot2')), 'no crea a nombre de otro ni cotizaciones';
  assert exists (select 1 from jsonb_array_elements(e -> 'documentos') d where d ->> 'id' = 'd-nuevo4'), 'sí crea su propio documento';
  assert (select c ->> 'total' from jsonb_array_elements(e -> 'cuentas') c) = '5000', 'no toca las cuentas de cobro';
  assert e #>> '{config,banco}' = 'Banco Real', 'no cambia el banco';
  assert e #> '{config,opcionesPropias,permiso.epp}' = '["Arnés", "Casco"]'::jsonb, 'agrega opciones, no las quita';
  assert (select u ->> 'rol' from jsonb_array_elements(e -> 'usuarios') u where u ->> 'id' = '00000000-0000-0000-0000-0000000000a4') = 'tecnico', 'su ficha queda con su rol real';
  assert (select u ->> 'nombre' from jsonb_array_elements(e -> 'usuarios') u where u ->> 'id' = '00000000-0000-0000-0000-0000000000a3') = 'Técnico', 'no cambia la ficha de otro';
  assert (select c ->> 'nombre' from jsonb_array_elements(e -> 'clientes') c where c ->> 'id' = 'c1') = 'Cliente Uno', 'no renombra clientes';
  assert exists (select 1 from jsonb_array_elements(e -> 'auditoria') a where a ->> 'id' = 'a-propia') and not exists (select 1 from jsonb_array_elements(e -> 'auditoria') a where a ->> 'id' = 'a-falsa'), 'auditoría solo a su nombre';
  assert e #>> '{consecutivos,reporte-2026}' = '3' and e #>> '{consecutivos,acta-2026}' = '1', 'los consecutivos solo suben';
end $$;

-- El técnico completa un campo vacío del cliente (sí) y su autor sigue con su flujo
select pg_temp.como('00000000-0000-0000-0000-0000000000a4');
insert into r select 'g5', public.guardar_espacio('10000000-0000-0000-0000-000000000001', 2, $j${
  "colecciones": { "clientes": { "poner": [
    {"id": "c1", "nombre": "Cliente Uno", "correo": "nuevo@x.co", "telefono": "300", "activo": true, "servicio": "ninguno"},
    {"id": "c-tec", "nombre": "Cliente del técnico", "servicio": "gps_vehicular", "valorServicio": 99, "periodicidadServicio": "anual"}
  ] } }
}$j$);
-- Versión vieja: conflicto, no se aplica nada
insert into r select 'g6', public.guardar_espacio('10000000-0000-0000-0000-000000000001', 2, $j${
  "colecciones": { "documentos": { "quitar": ["d-rt4"] } }
}$j$);
reset role;
do $$ begin
  assert (select v -> 'rechazados' from r where k = 'g5') = '[]'::jsonb, 'completar un campo vacío del cliente se permite';
  assert (select c ->> 'correo' from public.espacios, jsonb_array_elements(estado -> 'clientes') c where organizacion_id = '10000000-0000-0000-0000-000000000001' and c ->> 'id' = 'c1') = 'nuevo@x.co', 'el correo del cliente quedó';
  assert (select c - 'correo' - 'nombre' - 'telefono' - 'activo' - 'id' from public.espacios, jsonb_array_elements(estado -> 'clientes') c where organizacion_id = '10000000-0000-0000-0000-000000000001' and c ->> 'id' = 'c1')
    = '{"servicio": "internet", "valorServicio": 350000, "periodicidadServicio": "mensual"}'::jsonb, 'el técnico no quita ni cambia el servicio ni su valor';
  assert (select c - 'nombre' - 'id' from public.espacios, jsonb_array_elements(estado -> 'clientes') c where organizacion_id = '10000000-0000-0000-0000-000000000001' and c ->> 'id' = 'c-tec')
    = '{"servicio": "ninguno"}'::jsonb, 'el cliente que crea el técnico queda sin servicio ni valor';
  assert (select v ->> 'conflicto' from r where k = 'g6') = 'true', 'versión vieja: conflicto';
  assert (select version from public.espacios where organizacion_id = '10000000-0000-0000-0000-000000000001') = 3, 'el conflicto no cambia la versión';
end $$;

-- El autor (técnico 1) cierra su aprobado con la firma del cliente en sitio y no puede reabrirlo
select pg_temp.como('00000000-0000-0000-0000-0000000000a3');
insert into r select 'g7', public.guardar_espacio('10000000-0000-0000-0000-000000000001', 3, $j${
  "colecciones": { "documentos": { "poner": [
    {"id": "d-rt3", "tipo": "reporte", "autorId": "00000000-0000-0000-0000-0000000000a3", "estado": "cerrado", "codigo": "RT-002-26", "consecutivo": 2, "datos": {"asunto": "aprobado del técnico", "firmaCliente": "data:image/png;base64,AAA"}}
  ] } }
}$j$);
insert into r select 'g8', public.guardar_espacio('10000000-0000-0000-0000-000000000001', 4, $j${
  "colecciones": { "documentos": { "poner": [
    {"id": "d-rt3", "tipo": "reporte", "autorId": "00000000-0000-0000-0000-0000000000a3", "estado": "borrador", "codigo": "RT-002-26", "consecutivo": 2, "datos": {"asunto": "reabierto"}}
  ] } }
}$j$);
reset role;
do $$ begin
  assert (select v -> 'rechazados' from r where k = 'g7') = '[]'::jsonb, 'el autor cierra su aprobado con la firma en sitio';
  assert (select v -> 'rechazados' from r where k = 'g8') = '["documentos:d-rt3"]'::jsonb, 'lo cerrado no se reabre';
end $$;

-- El supervisor aprueba el acta ajena en revisión (y sus claves siguen protegidas)
select pg_temp.como('00000000-0000-0000-0000-0000000000a2');
insert into r select 'g9', public.guardar_espacio('10000000-0000-0000-0000-000000000001', 5, $j${
  "colecciones": { "documentos": { "poner": [
    {"id": "d-acta", "tipo": "acta", "autorId": "00000000-0000-0000-0000-0000000000a3", "estado": "aprobado", "codigo": "AE-001-26", "consecutivo": 1,
     "datos": {"cliente": "Cliente Uno", "claveMaestra": "4321", "claveInstalador": "9876", "usuarios": [{"nombre": "Portero", "claveTelefonica": "5555"}, {"nombre": "Admin", "claveTelefonica": ""}]}}
  ] } }
}$j$);
reset role;
do $$ begin
  assert (select v -> 'rechazados' from r where k = 'g9') = '[]'::jsonb, 'el supervisor aprueba lo ajeno en revisión';
  assert (select estado::text from public.espacios where organizacion_id = '10000000-0000-0000-0000-000000000001') not like '%4321%', 'aprobar no devuelve las claves al JSON';
  assert (select datos ->> 'claveMaestra' from public.espacio_sensibles where documento_id = 'd-acta') = '4321', 'las claves siguen en su tabla';
end $$;

-- El admin sí puede reescribir lo ajeno (y borrar)
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
insert into r select 'g10', public.guardar_espacio('10000000-0000-0000-0000-000000000001', 6, $j${
  "colecciones": { "documentos": { "poner": [
    {"id": "d-rt4", "tipo": "reporte", "autorId": "00000000-0000-0000-0000-0000000000a4", "estado": "borrador", "codigo": "RT-001-26", "consecutivo": 1, "datos": {"asunto": "corregido por gerencia"}}
  ], "quitar": ["d-nuevo4"] } },
  "opciones": {"quitar": {"permiso.epp": ["Casco"]}}
}$j$);
reset role;
do $$ declare e jsonb := (select estado from public.espacios where organizacion_id = '10000000-0000-0000-0000-000000000001'); begin
  assert (select v -> 'rechazados' from r where k = 'g10') = '[]'::jsonb, 'el admin reescribe lo ajeno';
  assert (select d #>> '{datos,asunto}' from jsonb_array_elements(e -> 'documentos') d where d ->> 'id' = 'd-rt4') = 'corregido por gerencia', 'quedó el cambio del admin';
  assert not exists (select 1 from jsonb_array_elements(e -> 'documentos') d where d ->> 'id' = 'd-nuevo4'), 'el admin borra';
  assert e #> '{config,opcionesPropias,permiso.epp}' = '["Arnés"]'::jsonb, 'el admin quita opciones';
end $$;

-- ------------------------------------------------ 5. historial y restauración (0017)
do $$ begin
  -- Hubo varios guardados en menos de 10 minutos: una sola copia automática (la del estado vacío no se guarda)
  assert (select count(*) from public.espacios_historial where organizacion_id = '10000000-0000-0000-0000-000000000001') = 1, 'una copia automática cada 10 minutos';
  assert (select version from public.espacios_historial where organizacion_id = '10000000-0000-0000-0000-000000000001') = 1, 'la copia es del estado anterior (versión 1)';
  assert (select estado::text from public.espacios_historial) not like '%4321%', 'las copias no llevan claves';
end $$;
-- Pasados 10 minutos, el siguiente guardado deja otra copia
update public.espacios_historial set creado = creado - interval '11 minutes';
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
select public.guardar_espacio('10000000-0000-0000-0000-000000000001', 7, '{"colecciones": {"documentos": {"quitar": ["d-rt4"]}}}');
reset role;
do $$ begin
  assert (select count(*) from public.espacios_historial where organizacion_id = '10000000-0000-0000-0000-000000000001') = 2, 'segunda copia tras 10 minutos';
end $$;

-- El técnico no ve el historial ni restaura
select pg_temp.como('00000000-0000-0000-0000-0000000000a3');
insert into r select 'h3', to_jsonb(count(*)) from public.espacios_historial;
select pg_temp.debe_fallar($q$select public.restaurar_espacio((select max(id) from public.espacios_historial))$q$, 'el técnico no restaura');
select pg_temp.debe_fallar($q$select public.respaldar_espacio('10000000-0000-0000-0000-000000000001')$q$, 'el técnico no hace copias');
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000a2');
select pg_temp.debe_fallar($q$select public.restaurar_espacio(1)$q$, 'el supervisor no restaura');
reset role;
-- Otra empresa tampoco
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
insert into r select 'hb', to_jsonb(count(*)) from public.espacios_historial;
select pg_temp.debe_fallar($q$select public.restaurar_espacio(1)$q$, 'otra empresa no restaura');
reset role;
do $$ begin
  assert (select v from r where k = 'h3') = '0'::jsonb, 'el técnico no ve el historial (RLS)';
  assert (select v from r where k = 'hb') = '0'::jsonb, 'otra empresa no ve el historial (RLS)';
end $$;

-- El admin restaura la última copia (el estado antes de borrar d-rt4): vuelve d-rt4 y se puede deshacer
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
insert into r select 'hver', to_jsonb(public.restaurar_espacio((select max(id) from public.espacios_historial where motivo = 'Automático')));
insert into r select 'hcopia', to_jsonb(public.respaldar_espacio('10000000-0000-0000-0000-000000000001', 'Antes de un cambio grande'));
insert into r select 'hn', to_jsonb(count(*)) from public.espacios_historial;
reset role;
do $$ declare e record; begin
  select * into e from public.espacios where organizacion_id = '10000000-0000-0000-0000-000000000001';
  assert (select v from r where k = 'hver') = to_jsonb(e.version), 'restaurar devuelve la versión nueva';
  assert e.version = 9, 'restaurar sube la versión (los equipos recargan)';
  assert exists (select 1 from jsonb_array_elements(e.estado -> 'documentos') d where d ->> 'id' = 'd-rt4'), 'el documento borrado volvió';
  assert exists (select 1 from public.espacios_historial where motivo like 'Antes de restaurar #%'), 'antes de restaurar se copia lo actual';
  assert (select v from r where k = 'hn') = '4'::jsonb, 'el admin ve el historial (2 automáticas + antes de restaurar + manual)';
end $$;

-- Se conservan solo las últimas 60 copias
do $$ begin
  for i in 1..70 loop
    perform public.espacios_copiar('10000000-0000-0000-0000-000000000001', 0, '{}'::jsonb, null, now(), 'prueba');
  end loop;
  assert (select count(*) from public.espacios_historial where organizacion_id = '10000000-0000-0000-0000-000000000001') = 60, 'se conservan 60 copias';
end $$;

\echo 'OK: espacio seguro e historial'
