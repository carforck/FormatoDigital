/**
 * Fechas del calendario en hora de Colombia, sin depender de la zona del equipo ni del
 * servidor (Vercel corre en UTC). Colombia está en UTC−5 todo el año (sin horario de
 * verano), así que basta un desfase fijo. Los días se manejan como texto «AAAA-MM-DD»
 * y la aritmética se hace en UTC para no tropezar con cambios de hora del navegador.
 *
 * Los avisos salen a las 8:00 a. m. de Colombia = 13:00 UTC (cron `0 13 * * *` de vercel.json).
 * Puro: sin React ni `window`.
 */

/** Desfase de Colombia respecto de UTC, en horas (UTC−5, sin horario de verano). */
export const DESFASE_COLOMBIA_H = -5;
/** Hora local de Colombia a la que salen los avisos. */
export const HORA_AVISO = 8;
/** La misma hora en UTC (la del cron). */
export const HORA_AVISO_UTC = HORA_AVISO - DESFASE_COLOMBIA_H; // 13

const p2 = (n: number) => String(n).padStart(2, "0");
const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const RE_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

/** «AAAA-MM-DD» válida (existe en el calendario). */
export function esFecha(f: string | undefined | null): f is string {
  if (!f || !RE_FECHA.test(f)) return false;
  const d = new Date(`${f}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === f;
}

/** «HH:mm» válida (00:00 a 23:59). */
export const esHora = (h: string | undefined | null): h is string => Boolean(h && RE_HORA.test(h));

/** El instante `d` visto en Colombia: sus campos UTC son los de la hora local de Colombia. */
function enColombia(d: Date): Date {
  return new Date(d.getTime() + DESFASE_COLOMBIA_H * 3600_000);
}

/** Día «AAAA-MM-DD» de Colombia en el instante `d` (por defecto, ahora). */
export function fechaColombia(d: Date = new Date()): string {
  const c = enColombia(d);
  return `${c.getUTCFullYear()}-${p2(c.getUTCMonth() + 1)}-${p2(c.getUTCDate())}`;
}

/** Hora (0–23) de Colombia en el instante `d`. */
export function horaColombia(d: Date = new Date()): number {
  return enColombia(d).getUTCHours();
}

/** Fecha y hora local de Colombia «AAAA-MM-DDTHH:mm:ss» (marca de avisos y registros). */
export function ahoraColombia(d: Date = new Date()): string {
  const c = enColombia(d);
  return `${fechaColombia(d)}T${p2(c.getUTCHours())}:${p2(c.getUTCMinutes())}:${p2(c.getUTCSeconds())}`;
}

/** Suma (o resta) días a una fecha «AAAA-MM-DD». */
export function sumarDias(f: string, n: number): string {
  const d = new Date(`${f}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Suma meses conservando el día cuando existe (31 de enero + 1 → 28/29 de febrero). */
export function sumarMeses(f: string, n: number): string {
  const [a, m, dia] = f.split("-").map(Number);
  const total = a * 12 + (m - 1) + n;
  const anio = Math.floor(total / 12);
  const mes = (total % 12) + 1;
  const ultimo = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
  return `${anio}-${p2(mes)}-${p2(Math.min(dia, ultimo))}`;
}

/** Día de la semana con lunes = 0 … domingo = 6 (semana colombiana). */
export function diaSemana(f: string): number {
  return (new Date(`${f}T00:00:00Z`).getUTCDay() + 6) % 7;
}

/** Lunes de la semana de `f`. */
export const inicioSemana = (f: string) => sumarDias(f, -diaSemana(f));

/** Los 7 días (lunes a domingo) de la semana de `f`. */
export function diasSemana(f: string): string[] {
  const l = inicioSemana(f);
  return Array.from({ length: 7 }, (_, i) => sumarDias(l, i));
}

/** Primer día del mes de `f`. */
export const inicioMes = (f: string) => `${f.slice(0, 7)}-01`;

/**
 * Cuadrícula del mes de `f`: 6 semanas × 7 días desde el lunes de la semana del día 1
 * (incluye días del mes anterior y siguiente para completar las filas).
 */
export function cuadriculaMes(f: string): string[][] {
  const desde = inicioSemana(inicioMes(f));
  return Array.from({ length: 6 }, (_, s) => Array.from({ length: 7 }, (_, d) => sumarDias(desde, s * 7 + d)));
}

export const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export const DIAS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
export const DIAS_CORTOS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

const mayus = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** «Noviembre de 2026». */
export function nombreMes(f: string): string {
  return mayus(`${MESES[Number(f.slice(5, 7)) - 1]} de ${f.slice(0, 4)}`);
}

/** «Miércoles 25 de noviembre» (con el año si `conAnio`). */
export function fechaLegible(f: string, conAnio = false): string {
  const t = `${DIAS[diaSemana(f)]} ${Number(f.slice(8, 10))} de ${MESES[Number(f.slice(5, 7)) - 1]}`;
  return mayus(conAnio ? `${t} de ${f.slice(0, 4)}` : t);
}

/** «25 nov.» corto para listas. */
export function fechaBreve(f: string): string {
  return `${Number(f.slice(8, 10))} ${MESES[Number(f.slice(5, 7)) - 1].slice(0, 3)}.`;
}

/** «Semana del 23 al 29 de noviembre» (o entre meses: «del 30 de noviembre al 6 de diciembre»). */
export function nombreSemana(f: string): string {
  const [l, , , , , , d] = diasSemana(f);
  const mesL = MESES[Number(l.slice(5, 7)) - 1];
  const mesD = MESES[Number(d.slice(5, 7)) - 1];
  return mesL === mesD ? `Semana del ${Number(l.slice(8))} al ${Number(d.slice(8))} de ${mesD}` : `Semana del ${Number(l.slice(8))} de ${mesL} al ${Number(d.slice(8))} de ${mesD}`;
}

/** «8:00 a. m.» a partir de «08:00». */
export function horaLegible(h: string): string {
  const [hh, mm] = h.split(":").map(Number);
  const sufijo = hh < 12 ? "a. m." : "p. m.";
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${h12}:${p2(mm)} ${sufijo}`;
}
