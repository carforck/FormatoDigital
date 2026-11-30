/**
 * Cron `/api/cron/avisos-actividades` (vercel.json: `0 13 * * *` = 8:00 a. m. de Colombia):
 * envía por Web Push los recordatorios de las actividades del calendario al técnico asignado,
 * el día anterior y el mismo día (reglas en @/modulos/actividades/avisos).
 *
 * - Protegido: `Authorization: Bearer <CRON_SECRET>` (así llama Vercel Cron). Sin
 *   CRON_SECRET configurado responde 503; con otro valor, 401.
 * - Idempotente: cada recordatorio se reserva en `public.avisos_enviados` (clave única)
 *   antes de enviarlo; otra ejecución el mismo día no lo repite.
 * - Lee todas las organizaciones con la llave secreta (`SUPABASE_SECRET_KEY`).
 * - Sin claves VAPID, reserva igual (el aviso dentro de la app sigue funcionando) y lo informa.
 * - Correo: punto de extensión en `otrosCanales` (hoy vacío).
 *
 * Respuesta: el resumen `ResumenAvisos` (cuántos correspondían, nuevos, enviados…).
 */
import { NextResponse } from "next/server";

import { cronAutorizado, procesarRecordatorios, type Recordatorio } from "@/modulos/actividades/avisos";
import type { Actividad } from "@/modulos/actividades/tipos";
import { COLUMNAS, desdeFila, type FilaActividad } from "@/modulos/actividades/filas";
import { enviarPush, pushConfigurado } from "@/servidor/push";
import { clienteAdmin, respuestaError as error } from "@/servidor/supabase-admin";

export const dynamic = "force-dynamic";
// Margen si hay muchas suscripciones (el plan Hobby admite hasta 300 s)
export const maxDuration = 60;

export async function GET(req: Request) {
  if (!process.env.CRON_SECRET) return error("CRON_SECRET no está configurado.", 503);
  if (!cronAutorizado(req.headers.get("authorization"), process.env.CRON_SECRET)) return error("No autorizado.", 401);
  const sb = clienteAdmin();
  if (!sb) return error("Supabase no está configurado en este despliegue.", 503);

  try {
    const resumen = await procesarRecordatorios(
      {
        async actividadesDe(fechas) {
          const { data, error: e } = await sb
            .from("actividades")
            .select(COLUMNAS)
            .in("fecha", fechas)
            .in("estado", ["pendiente", "en_curso"]);
          if (e) throw new Error("No se pudieron leer las actividades.");
          return (data ?? []).map((f) => desdeFila(f as FilaActividad)) as Actividad[];
        },
        async reservar(r: Recordatorio) {
          // on conflict do nothing: si ya existía, no vuelve ninguna fila → ya se envió
          const { data, error: e } = await sb
            .from("avisos_enviados")
            .upsert({ clave: r.clave, actividad_id: r.actividadId, tipo: r.tipo, fecha: r.fecha }, { onConflict: "clave", ignoreDuplicates: true })
            .select("clave");
          if (e) throw new Error("No se pudo reservar el aviso.");
          return Boolean(data?.length);
        },
        async suscripcionesDe(usuarioId) {
          if (!pushConfigurado()) return [];
          const { data } = await sb.from("suscripciones_push").select("endpoint, p256dh, auth").eq("usuario_id", usuarioId);
          return (data ?? []) as { endpoint: string; p256dh: string; auth: string }[];
        },
        enviar: enviarPush,
        async borrarSuscripcion(endpoint) {
          await sb.from("suscripciones_push").delete().eq("endpoint", endpoint);
        },
        // Punto de extensión: correo (Resend) u otros canales por recordatorio
        otrosCanales: [],
      },
      new Date(),
    );
    const respuesta = { ...resumen, push: pushConfigurado() ? "configurado" : "sin claves VAPID" };
    console.log("[avisos-actividades]", JSON.stringify(respuesta));
    return NextResponse.json(respuesta);
  } catch (e) {
    console.error("[avisos-actividades]", e);
    return error(e instanceof Error ? e.message : "Falló el envío de avisos.", 500);
  }
}
