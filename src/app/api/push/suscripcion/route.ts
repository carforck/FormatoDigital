/**
 * API `/api/push/suscripcion`: guarda o quita la suscripción Web Push de este navegador
 * (o app instalada) para la persona que llama (modo empresa).
 *
 * - `POST { endpoint, keys: { p256dh, auth } }` → `{ ok: true }`. Si el mismo equipo ya
 *   estaba suscrito con otra cuenta, pasa a la de quien llama (un equipo, una persona).
 * - `DELETE ?endpoint=` → `{ ok: true }`. Solo borra las propias.
 *
 * Autenticación: `Authorization: Bearer <access_token>` de Supabase; cualquier miembro activo
 * del equipo interno (`internoQueLlama`). Usa la llave secreta (public.suscripciones_push, 0016).
 */
import { NextResponse } from "next/server";

import { internoQueLlama, respuestaError as error } from "@/servidor/supabase-admin";

export const dynamic = "force-dynamic";

const texto = (v: unknown, max: number) => (typeof v === "string" && v.length > 0 && v.length <= max ? v : null);

export async function POST(req: Request) {
  const c = await internoQueLlama(req);
  if ("falla" in c) return c.falla;
  let cuerpo: { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  try {
    cuerpo = await req.json();
  } catch {
    return error("Cuerpo inválido.");
  }
  const endpoint = texto(cuerpo.endpoint, 1000);
  const p256dh = texto(cuerpo.keys?.p256dh, 200);
  const auth = texto(cuerpo.keys?.auth, 100);
  if (!endpoint || !endpoint.startsWith("https://") || !p256dh || !auth) return error("Suscripción inválida.");
  const agente = (req.headers.get("user-agent") ?? "").slice(0, 300);
  const { error: e } = await c.sb
    .from("suscripciones_push")
    .upsert({ endpoint, p256dh, auth, agente, usuario_id: c.yo, organizacion_id: c.org }, { onConflict: "endpoint" });
  if (e) return error("No se pudo guardar la suscripción.", 500);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const c = await internoQueLlama(req);
  if ("falla" in c) return c.falla;
  const endpoint = new URL(req.url).searchParams.get("endpoint");
  if (!endpoint) return error("Falta el endpoint.");
  const { error: e } = await c.sb.from("suscripciones_push").delete().eq("endpoint", endpoint).eq("usuario_id", c.yo);
  if (e) return error("No se pudo quitar la suscripción.", 500);
  return NextResponse.json({ ok: true });
}
