/**
 * Versión del despliegue: el commit en Vercel o, en local, la fecha de la compilación.
 * La usa RegistroPWA para registrar /sw.js?v=<versión>: cada despliegue instala el
 * service worker nuevo (y su caché) en segundo plano.
 */
const VERSION_APP = (process.env.VERCEL_GIT_COMMIT_SHA || Date.now().toString(36)).slice(0, 12);

/**
 * Cabeceras de seguridad de todas las rutas (auditoría M1):
 *   - HSTS (solo HTTPS, 2 años), sin «sniffing» de tipos, Referrer-Policy estricta.
 *   - Nadie puede meter la app en un iframe (X-Frame-Options + frame-ancestors): evita clickjacking.
 *   - Permissions-Policy: cámara solo para la propia app (fotos del reporte y del EPP); sin
 *     micrófono, ubicación ni pagos.
 *   - CSP: scripts y estilos de la propia app (Next necesita 'unsafe-inline' sin nonces; en
 *     desarrollo también 'unsafe-eval'), imágenes data:/blob: (fotos y firmas en base64),
 *     conexiones solo a la app y a Supabase (https y wss), service worker propio (/sw.js).
 */
const ORIGEN_SUPABASE = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || "").origin;
  } catch {
    return "";
  }
})();
const DESARROLLO = process.env.NODE_ENV !== "production";
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${DESARROLLO ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.supabase.co",
  "font-src 'self' data:",
  `connect-src 'self' https://*.supabase.co wss://*.supabase.co${ORIGEN_SUPABASE ? ` ${ORIGEN_SUPABASE} ${ORIGEN_SUPABASE.replace(/^http/, "ws")}` : ""}`,
  "media-src 'self' data: blob:",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");
const CABECERAS_SEGURIDAD = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Content-Security-Policy", value: CSP },
];

/** @type {import("next").NextConfig} */
const nextConfig = {
  images: { unoptimized: true },
  poweredByHeader: false,
  // Rutas absolutas desde la raíz (despliegue en Vercel)
  env: { NEXT_PUBLIC_BASE_PATH: "", NEXT_PUBLIC_VERSION_APP: VERSION_APP },
  async headers() {
    return [
      { source: "/:ruta*", headers: CABECERAS_SEGURIDAD },
      // El service worker siempre se revalida (si no, el navegador tardaría en ver las versiones nuevas)
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      // La API nunca se guarda en ningún caché (navegador, CDN ni service worker)
      { source: "/api/:ruta*", headers: [{ key: "Cache-Control", value: "no-store, max-age=0" }] },
    ];
  },
};

export default nextConfig;
