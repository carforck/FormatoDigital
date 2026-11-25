/**
 * Actividades ficticias de la demo, relativas al día de hoy (hora de Colombia) para que el
 * calendario y el widget «Hoy / Mañana» siempre tengan algo: hoy, mañana, la semana y el mes.
 * Técnicos u-tec1 (Andrés) y u-tec2 (Julián); las asignan la coordinadora (u-sup) y Gerencia (u-adm).
 */
import { fechaColombia, sumarDias } from "./fechas";
import type { Actividad } from "./tipos";

export function actividadesSeed(hoy: string = fechaColombia()): Actividad[] {
  const d = (n: number) => sumarDias(hoy, n);
  const a = (id: string, x: Omit<Actividad, "id" | "creado" | "actualizado" | "descripcion"> & { descripcion?: string }): Actividad => ({
    id,
    descripcion: "",
    creado: `${d(-7)}T09:00:00`,
    actualizado: `${d(-7)}T09:00:00`,
    ...x,
  });
  return [
    a("act-1", { titulo: "Mantenimiento preventivo CCTV hornos", tecnicoId: "u-tec1", fecha: d(0), horaInicio: "08:00", horaFin: "11:00", clienteId: "c-clay", proyectoId: "p-1", estado: "en_curso", creadoPor: "u-sup", descripcion: "Limpieza de domos, revisión de enlaces de fibra y del NVR." }),
    a("act-2", { titulo: "Revisión de lectoras torre B", tecnicoId: "u-tec2", fecha: d(0), horaInicio: "14:00", horaFin: "16:00", clienteId: "c-tango", proyectoId: "p-2", estado: "pendiente", creadoPor: "u-sup" }),
    a("act-3", { titulo: "Visita técnica detección de incendio", tecnicoId: "u-tec1", fecha: d(1), horaInicio: "09:00", clienteId: "c-puerto", proyectoId: "p-5", estado: "pendiente", creadoPor: "u-adm", descripcion: "Levantamiento de sensores de la bodega 2 para la ampliación." }),
    a("act-4", { titulo: "Capacitación interna SG-SST", tecnicoId: "u-tec2", fecha: d(1), estado: "pendiente", creadoPor: "u-sup" }),
    a("act-5", { titulo: "Cambio de cámara PTZ portería", tecnicoId: "u-tec1", fecha: d(3), horaInicio: "07:30", horaFin: "12:00", clienteId: "c-conj", estado: "pendiente", creadoPor: "u-sup" }),
    a("act-6", { titulo: "Cableado oficina de obra", tecnicoId: "u-tec2", fecha: d(5), horaInicio: "08:00", horaFin: "17:00", clienteId: "c-tango", proyectoId: "p-2", estado: "pendiente", creadoPor: "u-adm" }),
    a("act-7", { titulo: "Ajuste de grabación NVR", tecnicoId: "u-tec1", fecha: d(-1), horaInicio: "10:00", clienteId: "c-clay", proyectoId: "p-1", estado: "hecha", creadoPor: "u-sup" }),
    a("act-8", { titulo: "Inspección de alarmas perimetrales", tecnicoId: "u-tec2", fecha: d(-2), clienteId: "c-conj", estado: "cancelada", creadoPor: "u-sup" }),
    a("act-9", { titulo: "Entrega de EPP a cuadrilla", tecnicoId: "u-tec1", fecha: d(10), horaInicio: "07:00", horaFin: "08:00", estado: "pendiente", creadoPor: "u-sup" }),
  ];
}
