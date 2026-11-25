/**
 * Recordatorios de las actividades (pedido de Magno): al técnico asignado, el día anterior y
 * el mismo día a las 8:00 a. m. de Colombia. Una sola regla para los dos canales:
 *
 * - Dentro de la app (campana): el proveedor de datos crea el aviso cuando el técnico tiene
 *   la app abierta a partir de esa hora (id `rec-<clave>`, así no se repite).
 * - Web Push: el cron diario `/api/cron/avisos-actividades` (13:00 UTC) llama a
 *   `procesarRecordatorios`, que reserva cada clave en `avisos_enviados` ANTES de enviar
 *   (si otra ejecución ya la reservó, no se envía de nuevo: idempotente).
 *
 * Solo generan recordatorio las actividades abiertas (pendiente o en curso). La clave lleva
 * la fecha: si la actividad se mueve a otro día, vuelve a avisar para la fecha nueva.
 * Puro: sin React, sin Supabase ni web-push (se inyectan en `procesarRecordatorios`).
 */
import { fechaColombia, fechaLegible, horaColombia, horaLegible, HORA_AVISO, sumarDias } from "./fechas";
import type { Actividad } from "./tipos";

/** «dia_anterior»: la víspera a las 8:00 · «mismo_dia»: el día a las 8:00. */
export type TipoRecordatorio = "dia_anterior" | "mismo_dia";

export interface Recordatorio {
  /** `<actividadId>:<tipo>:<fecha>`: identifica el aviso para no repetirlo. */
  clave: string;
  tipo: TipoRecordatorio;
  actividadId: string;
  /** Quién lo recibe: siempre el técnico asignado. */
  para: string;
  /** Fecha de la actividad. */
  fecha: string;
  titulo: string;
  cuerpo: string;
  /** Momento «AAAA-MM-DDT08:00:00» (Colombia) en que corresponde el aviso. */
  momento: string;
}

/** Clave única del recordatorio. */
export const claveRecordatorio = (actividadId: string, tipo: TipoRecordatorio, fecha: string) => `${actividadId}:${tipo}:${fecha}`;

/** Texto del recordatorio (el mismo en la campana y en la notificación del celular). */
export function textoRecordatorio(a: Pick<Actividad, "titulo" | "fecha" | "horaInicio" | "horaFin">, tipo: TipoRecordatorio, cliente?: string): { titulo: string; cuerpo: string } {
  const hora = a.horaInicio ? ` · ${horaLegible(a.horaInicio)}${a.horaFin ? ` a ${horaLegible(a.horaFin)}` : ""}` : "";
  const donde = cliente ? ` · ${cliente}` : "";
  return tipo === "dia_anterior"
    ? { titulo: `Mañana: ${a.titulo}`, cuerpo: `${fechaLegible(a.fecha)}${hora}${donde}` }
    : { titulo: `Hoy: ${a.titulo}`, cuerpo: `${fechaLegible(a.fecha)}${hora}${donde}` };
}

/**
 * Recordatorios que ya corresponden en el instante `ahora`: desde las 8:00 de Colombia, el
 * «mismo día» de las actividades de hoy y el «día anterior» de las de mañana. Antes de las
 * 8:00 no hay ninguno; las pasadas, hechas o canceladas, tampoco. `excluir`: claves ya
 * enviadas o ya creadas (idempotencia).
 */
export function recordatoriosDebidos(actividades: Actividad[], ahora: Date, excluir: ReadonlySet<string> = new Set(), clienteDe: (id?: string) => string | undefined = () => undefined): Recordatorio[] {
  if (horaColombia(ahora) < HORA_AVISO) return [];
  const hoy = fechaColombia(ahora);
  const manana = sumarDias(hoy, 1);
  const r: Recordatorio[] = [];
  for (const a of actividades) {
    if (a.estado !== "pendiente" && a.estado !== "en_curso") continue;
    const tipo: TipoRecordatorio | null = a.fecha === hoy ? "mismo_dia" : a.fecha === manana ? "dia_anterior" : null;
    if (!tipo) continue;
    const clave = claveRecordatorio(a.id, tipo, a.fecha);
    if (excluir.has(clave)) continue;
    const momento = `${tipo === "mismo_dia" ? a.fecha : sumarDias(a.fecha, -1)}T${String(HORA_AVISO).padStart(2, "0")}:00:00`;
    r.push({ clave, tipo, actividadId: a.id, para: a.tecnicoId, fecha: a.fecha, momento, ...textoRecordatorio(a, tipo, clienteDe(a.clienteId)) });
  }
  return r;
}

// ── Envío de los recordatorios (cron) ─────────────────────────────────────────────

/** Suscripción Web Push guardada (public.suscripciones_push). */
export interface SuscripcionPush {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** Resultado de enviar a una suscripción: «vencida» = el navegador la dio de baja (404/410). */
export type ResultadoEnvio = "ok" | "vencida" | "error";

/** Lo que el cron necesita del mundo exterior (Supabase y web-push), inyectado para probarlo. */
export interface DependenciasAvisos {
  /** Actividades abiertas de esos días (todas las organizaciones). */
  actividadesDe: (fechas: string[]) => Promise<Actividad[]>;
  /** Reserva la clave: true si es nueva (hay que enviar); false si otra ejecución ya la tomó. */
  reservar: (r: Recordatorio) => Promise<boolean>;
  suscripcionesDe: (usuarioId: string) => Promise<SuscripcionPush[]>;
  enviar: (s: SuscripcionPush, carga: CargaPush) => Promise<ResultadoEnvio>;
  borrarSuscripcion: (endpoint: string) => Promise<void>;
  /** Nombre del cliente para el texto (opcional). */
  clienteDe?: (a: Actividad) => string | undefined;
  /**
   * Otros canales (punto de extensión: correo con Resend, WhatsApp…). Se llaman una vez por
   * recordatorio reservado; hoy no hay ninguno configurado.
   */
  otrosCanales?: ((r: Recordatorio) => Promise<void>)[];
}

/** Lo que recibe el service worker (public/sw.js, evento `push`). */
export interface CargaPush {
  titulo: string;
  cuerpo: string;
  url: string;
  tag: string;
}

export interface ResumenAvisos {
  hoy: string;
  manana: string;
  debidos: number;
  /** Recordatorios reservados en esta ejecución (los demás ya habían salido). */
  nuevos: number;
  omitidos: number;
  /** Notificaciones push entregadas al servicio del navegador. */
  enviados: number;
  sinSuscripcion: number;
  vencidas: number;
  errores: number;
}

/** Ruta que abre la notificación: el día de la actividad en el calendario. */
export const urlActividad = (a: Pick<Recordatorio, "actividadId" | "fecha">) => `/app/calendario?vista=dia&fecha=${a.fecha}&actividad=${encodeURIComponent(a.actividadId)}`;

/**
 * Envía los recordatorios que corresponden en `ahora`. Idempotente: cada clave se reserva
 * antes de enviar y una clave ya reservada no se vuelve a enviar (dos ejecuciones del cron,
 * o un reintento manual, no duplican). Las suscripciones vencidas se borran.
 */
export async function procesarRecordatorios(dep: DependenciasAvisos, ahora: Date): Promise<ResumenAvisos> {
  const hoy = fechaColombia(ahora);
  const manana = sumarDias(hoy, 1);
  const resumen: ResumenAvisos = { hoy, manana, debidos: 0, nuevos: 0, omitidos: 0, enviados: 0, sinSuscripcion: 0, vencidas: 0, errores: 0 };
  const acts = await dep.actividadesDe([hoy, manana]);
  const porId = new Map(acts.map((a) => [a.id, a]));
  const debidos = recordatoriosDebidos(acts, ahora);
  resumen.debidos = debidos.length;
  for (const base of debidos) {
    const a = porId.get(base.actividadId)!;
    const cliente = dep.clienteDe?.(a);
    const r = cliente ? { ...base, ...textoRecordatorio(a, base.tipo, cliente) } : base;
    if (!(await dep.reservar(r))) {
      resumen.omitidos++;
      continue;
    }
    resumen.nuevos++;
    const subs = await dep.suscripcionesDe(r.para);
    if (!subs.length) resumen.sinSuscripcion++;
    for (const s of subs) {
      const res = await dep.enviar(s, { titulo: r.titulo, cuerpo: r.cuerpo, url: urlActividad(r), tag: r.clave });
      if (res === "ok") resumen.enviados++;
      else if (res === "vencida") {
        resumen.vencidas++;
        await dep.borrarSuscripcion(s.endpoint);
      } else resumen.errores++;
    }
    for (const canal of dep.otrosCanales ?? []) {
      try {
        await canal(r);
      } catch {
        resumen.errores++;
      }
    }
  }
  return resumen;
}

/**
 * Autoriza el cron: `Authorization: Bearer <CRON_SECRET>` (así llama Vercel Cron). Sin
 * secreto configurado no se autoriza nada. Comparación en tiempo constante.
 */
export function cronAutorizado(cabecera: string | null, secreto: string | undefined): boolean {
  if (!secreto || secreto.length < 16 || !cabecera) return false;
  const esperado = `Bearer ${secreto}`;
  if (cabecera.length !== esperado.length) return false;
  let dif = 0;
  for (let i = 0; i < esperado.length; i++) dif |= cabecera.charCodeAt(i) ^ esperado.charCodeAt(i);
  return dif === 0;
}
