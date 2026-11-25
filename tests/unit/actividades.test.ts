// Pruebas del calendario de actividades (pedido de Magno): fechas en hora de Colombia, quién
// asigna y quién cambia el estado, a quién le llega cada aviso, los recordatorios del día
// anterior y del mismo día a las 8:00 (13:00 UTC) y que el envío sea idempotente.
// Uso: npx tsx tests/unit/actividades.test.ts — datos ficticios.
import { claveRecordatorio, cronAutorizado, procesarRecordatorios, recordatoriosDebidos, type CargaPush, type Recordatorio, type SuscripcionPush } from "../../src/modulos/actividades/avisos";
import { cuadriculaMes, diaSemana, diasSemana, esFecha, esHora, fechaColombia, fechaLegible, horaColombia, horaLegible, HORA_AVISO_UTC, inicioSemana, nombreSemana, sumarDias, sumarMeses } from "../../src/modulos/actividades/fechas";
import { asignables, cambiarEstadoActividad, delDia, eliminarActividad, guardarActividad, puedeAsignarActividades, puedeCambiarEstadoActividad, puedeVerActividad, validarActividad } from "../../src/modulos/actividades/reglas";
import { actividadesSeed } from "../../src/modulos/actividades/seed";
import type { Actividad, BorradorActividad } from "../../src/modulos/actividades/tipos";
import type { Cliente, Proyecto, Usuario } from "../../src/nucleo/tipos";

let fallos = 0;
let casos = 0;
function igual<T>(nombre: string, r: T, esperado: T) {
  casos++;
  if (JSON.stringify(r) !== JSON.stringify(esperado)) {
    fallos++;
    console.log(`✗ ${nombre}: ${JSON.stringify(r)} (esperado ${JSON.stringify(esperado)})`);
  }
}

// ── Fechas en hora de Colombia (UTC−5, sin horario de verano) ──
const utc = (iso: string) => new Date(`${iso}Z`);
igual("04:59 UTC aún es el día anterior en Colombia", fechaColombia(utc("2026-11-26T04:59:59")), "2026-11-25");
igual("05:00 UTC ya es el día siguiente", fechaColombia(utc("2026-11-26T05:00:00")), "2026-11-26");
igual("año nuevo: 31 dic 23:30 en Colombia = 1 ene 04:30 UTC", fechaColombia(utc("2027-01-01T04:30:00")), "2026-12-31");
igual("13:00 UTC son las 8 en Colombia", horaColombia(utc("2026-11-25T13:00:00")), 8);
igual("hora del cron", HORA_AVISO_UTC, 13);
igual("12:59 UTC son las 7", horaColombia(utc("2026-11-25T12:59:00")), 7);
igual("sumar días cruza mes y año", sumarDias("2026-12-31", 1), "2027-01-01");
igual("restar días cruza marzo bisiesto", sumarDias("2028-03-01", -1), "2028-02-29");
igual("sumar meses recorta el día", sumarMeses("2026-01-31", 1), "2026-02-28");
igual("restar meses cruza el año", sumarMeses("2026-01-15", -1), "2025-12-15");
igual("miércoles 25 nov 2026 = índice 2 (lunes 0)", diaSemana("2026-11-25"), 2);
igual("domingo = 6", diaSemana("2026-11-29"), 6);
igual("lunes de la semana", inicioSemana("2026-11-29"), "2026-11-23");
igual("semana de lunes a domingo", diasSemana("2026-11-25"), ["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29"]);
const grilla = cuadriculaMes("2026-11-25");
igual("cuadrícula: 6 semanas × 7 días", [grilla.length, grilla.every((s) => s.length === 7)], [6, true]);
igual("cuadrícula de noviembre 2026 arranca el lunes 26 oct", grilla[0][0], "2026-10-26");
igual("y contiene el 30 de noviembre", grilla.flat().includes("2026-11-30"), true);
igual("fecha válida", [esFecha("2026-02-29"), esFecha("2028-02-29"), esFecha("2026-13-01"), esFecha("26-11-25")], [false, true, false, false]);
igual("hora válida", [esHora("08:00"), esHora("23:59"), esHora("24:00"), esHora("8:00")], [true, true, false, false]);
igual("fecha legible", fechaLegible("2026-11-25"), "Miércoles 25 de noviembre");
igual("semana entre meses", nombreSemana("2026-12-01"), "Semana del 30 de noviembre al 6 de diciembre");
igual("hora legible", [horaLegible("08:05"), horaLegible("12:00"), horaLegible("00:30"), horaLegible("17:45")], ["8:05 a. m.", "12:00 p. m.", "12:30 a. m.", "5:45 p. m."]);

// ── Personas y directorio ficticios ──
const tec1: Usuario = { id: "t1", nombre: "Tomás Ficticio Uno", cargo: "Técnico", rol: "tecnico", email: "t1@ejemplo.test", activo: true };
const tec2: Usuario = { ...tec1, id: "t2", nombre: "Lina Inventada", email: "t2@ejemplo.test" };
const tecInactivo: Usuario = { ...tec1, id: "t3", nombre: "Pedro Retirado", activo: false };
const coord: Usuario = { id: "s1", nombre: "Sara Supuesta", cargo: "Coordinadora SST", rol: "supervisor", email: "s@ejemplo.test", activo: true };
const admin: Usuario = { id: "a1", nombre: "Gerencia", cargo: "Gerente", rol: "admin", email: "g@ejemplo.test", activo: true };
const cliente: Usuario = { id: "c1", nombre: "Carla Cliente", cargo: "Cliente", rol: "cliente", email: "c@ejemplo.test", clienteId: "cl-1", activo: true };
const usuarios = [tec1, tec2, tecInactivo, coord, admin, cliente];
const clientes = [{ id: "cl-1", nombre: "Cliente Ficticio Uno" }, { id: "cl-2", nombre: "Cliente Ficticio Dos" }] as Cliente[];
const proyectos = [{ id: "p-1", clienteId: "cl-1", nombre: "Obra Uno" }] as Proyecto[];
let n = 0;
const ctx = (u: Usuario | undefined) => ({ usuario: u, usuarios, clientes, proyectos, ahora: "2026-11-25T10:00:00", nuevoId: () => `x-${++n}` });
const borrador = (x: Partial<BorradorActividad> = {}): BorradorActividad => ({ titulo: "Mantenimiento CCTV", tecnicoId: "t1", fecha: "2026-11-26", horaInicio: "08:00", horaFin: "10:00", clienteId: "cl-1", proyectoId: "p-1", descripcion: "", estado: "pendiente", ...x });

// ── Permisos ──
igual("asignan: coordinación y administración", [coord, admin, tec1, cliente].map(puedeAsignarActividades), [true, true, false, false]);
const deT1 = { tecnicoId: "t1" };
igual("ver: coordinación sí, técnico la suya, otro técnico no, cliente no", [puedeVerActividad(coord, deT1), puedeVerActividad(tec1, deT1), puedeVerActividad(tec2, deT1), puedeVerActividad(cliente, deT1)], [true, true, false, false]);
igual("estado: técnico la suya, otro técnico no", [puedeCambiarEstadoActividad(tec1, deT1), puedeCambiarEstadoActividad(tec2, deT1), puedeCambiarEstadoActividad(admin, deT1)], [true, false, true]);
igual("asignables: solo técnicos activos, por nombre", asignables(usuarios).map((u) => u.id), ["t2", "t1"]);

// ── Validación ──
const dir = { usuarios, clientes, proyectos };
igual("borrador válido", validarActividad(borrador(), dir), null);
igual("sin título", validarActividad(borrador({ titulo: "  " }), dir), "Escribe el título de la actividad.");
igual("técnico inactivo", validarActividad(borrador({ tecnicoId: "t3" }), dir), "Elige el técnico al que se asigna.");
igual("no se asigna a la coordinadora", validarActividad(borrador({ tecnicoId: "s1" }), dir), "Elige el técnico al que se asigna.");
igual("fecha imposible", validarActividad(borrador({ fecha: "2026-02-30" }), dir), "Elige una fecha válida.");
igual("fin antes del inicio", validarActividad(borrador({ horaInicio: "10:00", horaFin: "09:00" }), dir), "La hora de fin debe ser posterior a la de inicio.");
igual("fin sin inicio", validarActividad(borrador({ horaInicio: "", horaFin: "09:00" }), dir), "Si pones hora de fin, pon también la de inicio.");
igual("sin horas: todo el día", validarActividad(borrador({ horaInicio: "", horaFin: "" }), dir), null);
igual("proyecto de otro cliente", validarActividad(borrador({ clienteId: "cl-2" }), dir), "El proyecto no es del cliente elegido.");

// ── Crear, editar y avisos: a quién le llega cada uno ──
const creada = guardarActividad([], borrador(), ctx(coord));
igual("la coordinadora crea", [creada.error, creada.actividades.length, creada.actividad?.creadoPor, creada.actividad?.titulo], [undefined, 1, "s1", "Mantenimiento CCTV"]);
igual("el técnico asignado recibe el aviso (y nadie más)", creada.avisos.map((a) => [a.para, a.texto]), [["t1", "Sara Supuesta te asignó «Mantenimiento CCTV» para el jueves 26 de noviembre"]]);
igual("el técnico no crea", guardarActividad([], borrador(), ctx(tec1)).error, "Solo la coordinación o la administración asignan actividades.");
igual("el cliente no crea", guardarActividad([], borrador(), ctx(cliente)).actividades.length, 0);
const a1 = creada.actividad!;
const reasignada = guardarActividad(creada.actividades, { ...a1, tecnicoId: "t2" }, ctx(admin));
igual("reasignar: avisa al nuevo y al anterior", reasignada.avisos.map((a) => a.para), ["t2", "t1"]);
igual("reasignar conserva quién la creó", reasignada.actividad?.creadoPor, "s1");
const movida = guardarActividad(creada.actividades, { ...a1, fecha: "2026-11-27" }, ctx(coord));
igual("mover de día: avisa al técnico", movida.avisos.map((a) => a.para), ["t1"]);
igual("editar solo la descripción: sin aviso", guardarActividad(creada.actividades, { ...a1, descripcion: "Llevar escalera" }, ctx(coord)).avisos.length, 0);
igual("editar una que ya no existe", guardarActividad([], { ...a1 }, ctx(coord)).error, "La actividad ya no existe (otra persona la eliminó).");

// Estado
const enCurso = cambiarEstadoActividad(creada.actividades, a1.id, "en_curso", ctx(tec1));
igual("el técnico la pone en curso y avisa a quien la asignó", [enCurso.actividad?.estado, enCurso.avisos.map((a) => a.para)], ["en_curso", ["s1"]]);
igual("otro técnico no cambia el estado", cambiarEstadoActividad(creada.actividades, a1.id, "hecha", ctx(tec2)).error, "Solo el técnico asignado o la coordinación cambian el estado.");
igual("el técnico no cancela", cambiarEstadoActividad(creada.actividades, a1.id, "cancelada", ctx(tec1)).error, "Cancelar una actividad lo hace la coordinación.");
igual("la coordinación cambia el estado sin avisarse a sí misma", cambiarEstadoActividad(creada.actividades, a1.id, "hecha", ctx(coord)).avisos.length, 0);

// Eliminar
igual("el técnico no elimina", eliminarActividad(creada.actividades, a1.id, ctx(tec1)).actividades.length, 1);
const borrada = eliminarActividad(creada.actividades, a1.id, ctx(admin));
igual("la administración elimina y el técnico recibe el aviso", [borrada.actividades.length, borrada.avisos.map((a) => a.para)], [0, ["t1"]]);

// Orden del día: primero las de todo el día, luego por hora
const dia: Actividad[] = [
  { ...a1, id: "b", horaInicio: "14:00", horaFin: undefined, titulo: "Tarde" },
  { ...a1, id: "c", horaInicio: undefined, horaFin: undefined, titulo: "Todo el día" },
  { ...a1, id: "d", horaInicio: "07:00", horaFin: undefined, titulo: "Temprano" },
];
igual("orden del día", delDia(dia, a1.fecha).map((a) => a.id), ["c", "d", "b"]);

// ── Recordatorios: el día anterior y el mismo día a las 8:00 de Colombia ──
const act = (id: string, fecha: string, estado: Actividad["estado"] = "pendiente", tecnicoId = "t1"): Actividad => ({ ...a1, id, fecha, estado, tecnicoId });
const acts = [act("hoy", "2026-11-25"), act("manana", "2026-11-26", "pendiente", "t2"), act("pasado", "2026-11-27"), act("ayer", "2026-11-24"), act("hecha", "2026-11-25", "hecha"), act("cancelada", "2026-11-26", "cancelada"), act("curso", "2026-11-25", "en_curso")];
igual("antes de las 8:00 (12:59 UTC): ninguno", recordatoriosDebidos(acts, utc("2026-11-25T12:59:59")).length, 0);
const alas8 = recordatoriosDebidos(acts, utc("2026-11-25T13:00:00"));
igual("a las 8:00: hoy (mismo día) y mañana (día anterior); no hechas, canceladas, pasadas ni de pasado mañana", alas8.map((r) => `${r.actividadId}:${r.tipo}`).sort(), ["curso:mismo_dia", "hoy:mismo_dia", "manana:dia_anterior"]);
igual("cada aviso va al técnico asignado", alas8.map((r) => [r.actividadId, r.para]).sort(), [["curso", "t1"], ["hoy", "t1"], ["manana", "t2"]]);
igual("momento del aviso (8:00 de la víspera)", alas8.find((r) => r.actividadId === "manana")?.momento, "2026-11-25T08:00:00");
igual("texto del recordatorio", [alas8.find((r) => r.actividadId === "manana")?.titulo, alas8.find((r) => r.actividadId === "manana")?.cuerpo], ["Mañana: Mantenimiento CCTV", "Jueves 26 de noviembre · 8:00 a. m. a 10:00 a. m."]);
igual("cron tardío (13:59 UTC) también", recordatoriosDebidos(acts, utc("2026-11-25T13:59:00")).length, 3);
igual("de noche (23:00 Colombia = 04:00 UTC del 26) siguen siendo los del 25", recordatoriosDebidos(acts, utc("2026-11-26T04:00:00")).map((r) => r.actividadId).sort(), ["curso", "hoy", "manana"]);
igual("excluir lo ya enviado", recordatoriosDebidos(acts, utc("2026-11-25T13:00:00"), new Set([claveRecordatorio("hoy", "mismo_dia", "2026-11-25")])).map((r) => r.actividadId).sort(), ["curso", "manana"]);
igual("al día siguiente, la de mañana pasa a «mismo día» con otra clave", recordatoriosDebidos(acts, utc("2026-11-26T13:00:00")).map((r) => r.clave).sort(), ["manana:mismo_dia:2026-11-26", "pasado:dia_anterior:2026-11-27"]);
igual("si se mueve de día, avisa de nuevo para la fecha nueva", claveRecordatorio("x", "dia_anterior", "2026-11-26") !== claveRecordatorio("x", "dia_anterior", "2026-11-27"), true);

// ── Envío idempotente (como el cron, con dependencias en memoria) ──
async function idempotencia() {
  const reservadas = new Set<string>();
  const enviados: { endpoint: string; carga: CargaPush }[] = [];
  let suscripciones: Record<string, SuscripcionPush[]> = {
    t1: [{ endpoint: "https://push.example/t1-cel", p256dh: "p", auth: "a" }, { endpoint: "https://push.example/t1-vieja", p256dh: "p", auth: "a" }],
    t2: [],
  };
  const otros: Recordatorio[] = [];
  const dep = {
    actividadesDe: async (fechas: string[]) => acts.filter((a) => fechas.includes(a.fecha) && (a.estado === "pendiente" || a.estado === "en_curso")),
    reservar: async (r: Recordatorio) => (reservadas.has(r.clave) ? false : (reservadas.add(r.clave), true)),
    suscripcionesDe: async (id: string) => suscripciones[id] ?? [],
    enviar: async (s: SuscripcionPush, carga: CargaPush) => {
      if (s.endpoint.endsWith("vieja")) return "vencida" as const;
      enviados.push({ endpoint: s.endpoint, carga });
      return "ok" as const;
    },
    borrarSuscripcion: async (endpoint: string) => {
      suscripciones = Object.fromEntries(Object.entries(suscripciones).map(([k, v]) => [k, v.filter((s) => s.endpoint !== endpoint)]));
    },
    clienteDe: (a: Actividad) => clientes.find((c) => c.id === a.clienteId)?.nombre,
    otrosCanales: [async (r: Recordatorio) => void otros.push(r)],
  };
  const primera = await procesarRecordatorios(dep, utc("2026-11-25T13:00:00"));
  igual("primera ejecución: 3 debidos, 3 nuevos", [primera.hoy, primera.manana, primera.debidos, primera.nuevos, primera.omitidos], ["2026-11-25", "2026-11-26", 3, 3, 0]);
  igual("envía al celular de t1 (2 avisos) y borra la suscripción vencida (una vez)", [primera.enviados, primera.vencidas, suscripciones.t1.length], [2, 1, 1]);
  igual("t2 sin suscripción: cuenta como sin suscripción", primera.sinSuscripcion, 1);
  igual("la notificación abre el día de la actividad", enviados[0].carga.url.startsWith("/app/calendario?vista=dia&fecha=2026-11-25&actividad="), true);
  igual("el texto lleva el cliente", enviados[0].carga.cuerpo.includes("Cliente Ficticio Uno"), true);
  igual("el punto de extensión (correo) recibe cada recordatorio una vez", otros.length, 3);
  const segunda = await procesarRecordatorios(dep, utc("2026-11-25T13:40:00"));
  igual("segunda ejecución el mismo día: no duplica", [segunda.nuevos, segunda.omitidos, segunda.enviados, enviados.length, otros.length], [0, 3, 0, 2, 3]);
  const otroDia = await procesarRecordatorios(dep, utc("2026-11-26T13:00:00"));
  igual("al día siguiente salen los nuevos (mañana → mismo día; pasado → día anterior)", otroDia.nuevos, 2);
}

// ── Autorización del cron ──
const secreto = "s3creto-de-prueba-0123456789";
igual("cron con el secreto correcto", cronAutorizado(`Bearer ${secreto}`, secreto), true);
igual("cron con otro secreto", cronAutorizado("Bearer otro-secreto-de-prueba-0123", secreto), false);
igual("cron sin cabecera", cronAutorizado(null, secreto), false);
igual("sin CRON_SECRET configurado no se autoriza nada", cronAutorizado("Bearer ", undefined), false);
igual("secreto demasiado corto", cronAutorizado("Bearer corto", "corto"), false);

// ── Semilla de la demo: relativa a hoy, con algo para hoy y mañana ──
const semilla = actividadesSeed("2026-11-25");
igual("semilla: hoy y mañana tienen actividades", [semilla.some((a) => a.fecha === "2026-11-25"), semilla.some((a) => a.fecha === "2026-11-26")], [true, true]);
igual("semilla: todas válidas para sus técnicos", semilla.every((a) => ["u-tec1", "u-tec2"].includes(a.tecnicoId)), true);

idempotencia().then(() => {
  console.log(fallos ? `\n${fallos} de ${casos} casos fallaron` : `✓ actividades: ${casos} casos`);
  process.exit(fallos ? 1 : 0);
});
