-- Pruebas del calendario de actividades y los avisos (0019). Corre después de
-- 10_rls_y_flujo.sql y reutiliza sus usuarios y organizaciones:
--   a1 admin · a2 coordinadora (supervisor) · a3 técnico · a4 técnico 2 · a5 cliente · b1 admin de otra empresa.
\set ON_ERROR_STOP on
set client_min_messages = warning;
\pset tuples_only on
\pset format unaligned

create or replace function pg_temp.como(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid::text, ''), false);
  if uid is null then execute 'set role anon'; else execute 'set role authenticated'; end if;
end $$;
create temp table ctx (k text primary key, v text);
grant all on ctx to anon, authenticated;

-- ------------------------------------------------- 1. la coordinadora asigna al técnico
select pg_temp.como('00000000-0000-0000-0000-0000000000a2');
with x as (insert into public.actividades (organizacion_id, tecnico_id, titulo, fecha, hora_inicio, hora_fin, cliente_id, descripcion, creado_por)
  values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'Mantenimiento CCTV', current_date + 1, '08:00', '10:00', 'c-ficticio', 'Revisar NVR', '00000000-0000-0000-0000-0000000000a1')
  returning id)
insert into ctx select 'a1', id from x;
do $$ begin
  assert (select creado_por from public.actividades where id = (select v::uuid from ctx where k = 'a1')) = '00000000-0000-0000-0000-0000000000a2', 'creado_por lo pone la base (no el navegador)';
  assert (select estado from public.actividades where id = (select v::uuid from ctx where k = 'a1')) = 'pendiente', 'arranca pendiente';
end $$;
-- Solo a técnicos activos de la organización
do $$ begin
  insert into public.actividades (organizacion_id, tecnico_id, titulo, fecha) values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a5', 'Al cliente', current_date);
  raise exception 'FALLO: asignó una actividad al cliente';
exception when check_violation then null; end $$;
do $$ begin
  insert into public.actividades (organizacion_id, tecnico_id, titulo, fecha) values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1', 'A otra empresa', current_date);
  raise exception 'FALLO: asignó a alguien de otra empresa';
exception when check_violation then null; end $$;
-- Horas: fin después del inicio
do $$ begin
  insert into public.actividades (organizacion_id, tecnico_id, titulo, fecha, hora_inicio, hora_fin) values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'Horas al revés', current_date, '10:00', '09:00');
  raise exception 'FALLO: aceptó hora de fin antes del inicio';
exception when check_violation then null; end $$;
reset role;

-- La administración también asigna (al técnico 2)
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
with x as (insert into public.actividades (organizacion_id, tecnico_id, titulo, fecha) values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a4', 'Visita técnica', current_date) returning id)
insert into ctx select 'a2', id from x;
do $$ begin assert (select count(*) from public.actividades) = 2, 'la administración ve todas las de su empresa'; end $$;
reset role;

-- ------------------------------------------------- 2. visibilidad
select pg_temp.como('00000000-0000-0000-0000-0000000000a3');
do $$ begin
  assert (select count(*) from public.actividades) = 1, 'el técnico solo ve las suyas';
  assert (select titulo from public.actividades) = 'Mantenimiento CCTV', 'y es la suya';
end $$;
-- El técnico no crea actividades
do $$ begin
  insert into public.actividades (organizacion_id, tecnico_id, titulo, fecha) values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'Me la asigno', current_date);
  raise exception 'FALLO: el técnico creó una actividad';
exception when insufficient_privilege then null; end $$;
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000a5');
do $$ begin assert (select count(*) from public.actividades) = 0, 'el cliente no ve actividades'; end $$;
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
do $$ begin assert (select count(*) from public.actividades) = 0, 'otra empresa no ve las actividades'; end $$;
reset role;
select pg_temp.como(null);
do $$ begin
  perform count(*) from public.actividades;
  raise exception 'FALLO: anónimo leyó actividades';
exception when insufficient_privilege then null; end $$;
reset role;

-- ------------------------------------------------- 3. el técnico solo cambia el estado de la suya
select pg_temp.como('00000000-0000-0000-0000-0000000000a3');
update public.actividades set estado = 'en_curso' where id = (select v::uuid from ctx where k = 'a1');
do $$ begin assert (select estado from public.actividades where id = (select v::uuid from ctx where k = 'a1')) = 'en_curso', 'el técnico marca «en curso»'; end $$;
do $$ begin
  update public.actividades set titulo = 'Otro título' where id = (select v::uuid from ctx where k = 'a1');
  raise exception 'FALLO: el técnico cambió el título';
exception when insufficient_privilege then null; end $$;
do $$ begin
  update public.actividades set fecha = fecha + 3 where id = (select v::uuid from ctx where k = 'a1');
  raise exception 'FALLO: el técnico movió la fecha';
exception when insufficient_privilege then null; end $$;
do $$ begin
  update public.actividades set estado = 'cancelada' where id = (select v::uuid from ctx where k = 'a1');
  raise exception 'FALLO: el técnico canceló';
exception when insufficient_privilege then null; end $$;
-- La de otro técnico: ni la ve ni la cambia (0 filas)
update public.actividades set estado = 'hecha' where id = (select v::uuid from ctx where k = 'a2');
do $$ begin
  delete from public.actividades where id = (select v::uuid from ctx where k = 'a1');
end $$;
reset role;
do $$ begin
  assert (select estado from public.actividades where id = (select v::uuid from ctx where k = 'a2')) = 'pendiente', 'el técnico no cambia la de otro';
  assert exists (select 1 from public.actividades where id = (select v::uuid from ctx where k = 'a1')), 'el técnico no elimina';
  assert (select titulo from public.actividades where id = (select v::uuid from ctx where k = 'a1')) = 'Mantenimiento CCTV', 'el título sigue igual';
end $$;

-- ------------------------------------------------- 4. la coordinadora edita, reasigna y elimina
select pg_temp.como('00000000-0000-0000-0000-0000000000a2');
update public.actividades set tecnico_id = '00000000-0000-0000-0000-0000000000a4', creado_por = '00000000-0000-0000-0000-0000000000a5' where id = (select v::uuid from ctx where k = 'a1');
do $$ begin
  assert (select tecnico_id from public.actividades where id = (select v::uuid from ctx where k = 'a1')) = '00000000-0000-0000-0000-0000000000a4', 'la coordinadora reasigna';
  assert (select creado_por from public.actividades where id = (select v::uuid from ctx where k = 'a1')) = '00000000-0000-0000-0000-0000000000a2', 'creado_por no se reescribe';
end $$;
do $$ begin
  update public.actividades set tecnico_id = '00000000-0000-0000-0000-0000000000a5' where id = (select v::uuid from ctx where k = 'a1');
  raise exception 'FALLO: reasignó al cliente';
exception when check_violation then null; end $$;
delete from public.actividades where id = (select v::uuid from ctx where k = 'a2');
do $$ begin assert (select count(*) from public.actividades) = 1, 'la coordinadora elimina'; end $$;
reset role;

-- ------------------------------------------------- 5. suscripciones push: cada quien las suyas
select pg_temp.como('00000000-0000-0000-0000-0000000000a3');
insert into public.suscripciones_push (organizacion_id, endpoint, p256dh, auth) values ('10000000-0000-0000-0000-000000000001', 'https://push.example/t1', 'p', 'a');
do $$ begin
  assert (select usuario_id from public.suscripciones_push) = '00000000-0000-0000-0000-0000000000a3', 'la suscripción queda a nombre de quien la crea';
  insert into public.suscripciones_push (organizacion_id, usuario_id, endpoint, p256dh, auth) values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a4', 'https://push.example/ajena', 'p', 'a');
  raise exception 'FALLO: creó una suscripción a nombre de otro';
exception when insufficient_privilege then null; end $$;
do $$ begin
  insert into public.suscripciones_push (organizacion_id, endpoint, p256dh, auth) values ('20000000-0000-0000-0000-000000000002', 'https://push.example/otra', 'p', 'a');
  raise exception 'FALLO: se suscribió en una empresa ajena';
exception when insufficient_privilege then null; end $$;
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
do $$ begin assert (select count(*) from public.suscripciones_push) = 0, 'ni la administración ve las suscripciones ajenas'; end $$;
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000a5');
do $$ begin
  insert into public.suscripciones_push (organizacion_id, endpoint, p256dh, auth) values ('10000000-0000-0000-0000-000000000001', 'https://push.example/cli', 'p', 'a');
  raise exception 'FALLO: el cliente se suscribió';
exception when insufficient_privilege then null; end $$;
reset role;

-- ------------------------------------------------- 6. avisos_enviados: solo el servidor; la clave no se repite
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
do $$ begin
  perform count(*) from public.avisos_enviados;
  raise exception 'FALLO: un usuario leyó avisos_enviados';
exception when insufficient_privilege then null; end $$;
reset role;
-- Como el cron (llave secreta = sin RLS): reservar dos veces la misma clave solo inserta una
insert into public.avisos_enviados (clave, actividad_id, tipo, fecha)
select id || ':dia_anterior:' || fecha, id, 'dia_anterior', fecha from public.actividades on conflict (clave) do nothing;
insert into public.avisos_enviados (clave, actividad_id, tipo, fecha)
select id || ':dia_anterior:' || fecha, id, 'dia_anterior', fecha from public.actividades on conflict (clave) do nothing;
do $$ begin assert (select count(*) from public.avisos_enviados) = 1, 'la misma clave se reserva una sola vez'; end $$;

select 'OK: actividades y avisos' as resultado;
