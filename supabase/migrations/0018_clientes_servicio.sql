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
