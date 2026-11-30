/**
 * Código SOLO del servidor: envío de Web Push con la librería `web-push` y las claves VAPID
 * de las variables de entorno (nunca en el repositorio):
 *
 * - `NEXT_PUBLIC_VAPID_PUBLIC_KEY`: clave pública (también la usa el navegador para suscribirse).
 * - `VAPID_PRIVATE_KEY`: clave privada (solo servidor).
 * - `VAPID_SUBJECT`: contacto del remitente, `mailto:…` o `https://…` (lo exige el estándar).
 *
 * Generarlas una vez (fuera del repo): `npx web-push generate-vapid-keys`.
 */
import webpush from "web-push";

import type { CargaPush, ResultadoEnvio, SuscripcionPush } from "@/modulos/actividades/avisos";

let configurado: boolean | null = null;

/** Configura web-push con las claves VAPID; false si faltan (el envío queda desactivado). */
export function pushConfigurado(): boolean {
  if (configurado !== null) return configurado;
  const publica = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privada = process.env.VAPID_PRIVATE_KEY;
  const sujeto = process.env.VAPID_SUBJECT;
  if (!publica || !privada || !sujeto) return (configurado = false);
  try {
    webpush.setVapidDetails(sujeto, publica, privada);
    configurado = true;
  } catch {
    configurado = false;
  }
  return configurado;
}

/**
 * Envía una notificación a una suscripción. «vencida» si el servicio de push dice que ya no
 * existe (404/410: el usuario quitó el permiso o desinstaló): hay que borrarla.
 */
export async function enviarPush(s: SuscripcionPush, carga: CargaPush): Promise<ResultadoEnvio> {
  if (!pushConfigurado()) return "error";
  try {
    await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(carga), {
      TTL: 12 * 3600, // si el celular está apagado, el aviso espera hasta 12 h
      urgency: "normal",
    });
    return "ok";
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    return status === 404 || status === 410 ? "vencida" : "error";
  }
}
