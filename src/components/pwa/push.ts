"use client";

/**
 * Web Push en el navegador: si el equipo lo soporta, suscribirse con la clave pública VAPID
 * (`NEXT_PUBLIC_VAPID_PUBLIC_KEY`) a través del service worker (public/sw.js) y registrar la
 * suscripción en el servidor (`/api/push/suscripcion`, modo empresa); y darse de baja.
 *
 * iPhone/iPad: Web Push solo funciona con la app instalada en la pantalla de inicio
 * (Compartir → Agregar a pantalla de inicio) y abierta desde el ícono, con iOS 16.4 o posterior.
 */

/** Clave pública VAPID (pública por diseño; la privada solo está en el servidor). */
export const VAPID_PUBLICA = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

export interface SoportePush {
  /** El navegador tiene service worker, PushManager y Notification. */
  soportado: boolean;
  /** iPhone o iPad (incluye iPadOS que se presenta como Mac con pantalla táctil). */
  ios: boolean;
  /** Corre como app instalada (pantalla completa). */
  instalada: boolean;
  /** «granted», «denied» o «default». */
  permiso: NotificationPermission | "no-disponible";
}

export function soportePush(): SoportePush {
  if (typeof window === "undefined") return { soportado: false, ios: false, instalada: false, permiso: "no-disponible" };
  const ua = navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
  const instalada = window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const soportado = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  return { soportado, ios, instalada, permiso: "Notification" in window ? Notification.permission : "no-disponible" };
}

/** Clave VAPID base64url → bytes (lo que pide `pushManager.subscribe`). */
export function claveABytes(base64url: string): Uint8Array<ArrayBuffer> {
  const relleno = "=".repeat((4 - (base64url.length % 4)) % 4);
  const b64 = (base64url + relleno).replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64);
  const bytes = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/** Registro del service worker activo (solo en la app publicada); null si no hay en 4 s. */
async function registro(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return null;
  const listo = navigator.serviceWorker.ready;
  const espera = new Promise<null>((ok) => setTimeout(() => ok(null), 4000));
  return Promise.race([listo, espera]);
}

/** Si este equipo ya tiene una suscripción activa. */
export async function suscritoEnEsteEquipo(): Promise<boolean> {
  const reg = await registro();
  return Boolean(await reg?.pushManager.getSubscription().catch(() => null));
}

/**
 * Pide permiso, se suscribe y registra la suscripción en el servidor con el token de la
 * sesión. Devuelve null si quedó activo o el mensaje para mostrar.
 */
export async function activarPush(token: string | null): Promise<string | null> {
  const s = soportePush();
  if (s.ios && !s.instalada) return "En iPhone y iPad primero instala la app: Compartir → «Agregar a pantalla de inicio», y ábrela desde el ícono (iOS 16.4 o posterior).";
  if (!s.soportado) return "Este navegador no admite notificaciones push.";
  if (!VAPID_PUBLICA) return "Las notificaciones push no están configuradas en este despliegue (falta la clave VAPID).";
  if (!token) return "Inicia sesión de nuevo para activar los avisos.";
  const reg = await registro();
  if (!reg) return "La app aún no terminó de instalarse en este equipo (service worker). Recarga la página e intenta de nuevo.";
  const permiso = await Notification.requestPermission();
  if (permiso !== "granted") return permiso === "denied" ? "Bloqueaste las notificaciones de ControlOne. Habilítalas en los ajustes del navegador o del celular." : "No se dio el permiso de notificaciones.";
  try {
    const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: claveABytes(VAPID_PUBLICA) }));
    const r = await fetch("/api/push/suscripcion", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(sub.toJSON()),
    });
    if (!r.ok) return ((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? "No se pudo registrar este equipo para los avisos.";
    return null;
  } catch {
    return "No se pudo activar las notificaciones en este equipo.";
  }
}

/** Quita la suscripción de este equipo (en el navegador y en el servidor). */
export async function desactivarPush(token: string | null): Promise<string | null> {
  const reg = await registro();
  const sub = await reg?.pushManager.getSubscription().catch(() => null);
  if (!sub) return null;
  if (token) await fetch(`/api/push/suscripcion?endpoint=${encodeURIComponent(sub.endpoint)}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }).catch(() => null);
  await sub.unsubscribe().catch(() => false);
  return null;
}
