/**
 * Prueba de punta a punta de la demo en un navegador real.
 *
 *   node tests/e2e/demo.cjs                       # contra http://localhost:3100
 *   BASE=https://formato-digital-nine.vercel.app node tests/e2e/demo.cjs
 *
 * Necesita Chrome/Chromium: CHROME=/ruta/al/chrome (por defecto busca el de Playwright).
 * Recorre: técnico crea y envía un reporte, validación del permiso, acceso
 * restringido, coordinador aprueba, cliente firma; pedidos de Magno (fotos,
 * firma por enlace, envío, cuenta de cobro); trabajo de campo (firma del cliente
 * en sitio, retirar para corregir —anula la firma del cliente—, cámara o galería,
 * clientes nuevos al directorio y los que solo se parecen se preguntan); corregir en revisión
 * mientras nadie lo haya revisado (sigue en revisión; ya aprobado no se modifica); requerimiento del técnico que la
 * administración convierte en cotización una sola vez (también el suyo propio); clientes por tipo de persona
 * (jurídica o natural) sin separadores sueltos; acta de entrega de Fortox (formato propio del cliente, claves enmascaradas); que ninguna pantalla se desborde en 8 anchos y los controles del shell.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const puppeteer = require("puppeteer-core");

const BASE = (process.env.BASE || "http://localhost:3100").replace(/\/$/, "");
const SOLO = process.env.SOLO; // "flujo" | "responsive" | "controles" | "magno" | "proyectos" | "crud" | "equipos" | "navegacion" | "comercial" | "impresion" | "campo" | "revision" | "variantes" | "listas" | "epp" | "paginacion" | "logos" | "asistente" | "requerimiento" | "relaciones" | "clientes" | "acta" | "exportar" | "calendario"
const CLAVE = "sotec-demo-v13";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function chrome() {
  if (process.env.CHROME) return process.env.CHROME;
  const raiz = path.join(os.homedir(), ".cache/ms-playwright");
  const dirs = fs.existsSync(raiz) ? fs.readdirSync(raiz).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse() : [];
  for (const d of dirs) {
    const p = path.join(raiz, d, "chrome-linux64/chrome");
    if (fs.existsSync(p)) return p;
  }
  throw new Error("No encontré Chrome. Define CHROME=/ruta/al/chrome");
}

let fallos = 0;
function ok(cond, msg) {
  console.log(`${cond ? "✓" : "✗"} ${msg}`);
  if (!cond) fallos++;
}

async function nuevaPagina(b, errores) {
  const p = await b.newPage();
  // El generador avisa al salir con cambios sin guardar: en las pruebas se acepta, como haría el usuario
  p.on("dialog", (d) => d.accept().catch(() => {}));
  p.on("pageerror", (e) => errores.push(e.message));
  p.on("console", (m) => m.type() === "error" && errores.push(m.text().slice(0, 200)));
  return p;
}

/** Clic en el primer elemento (fuera de la barra superior) que contiene el texto. */
async function clic(p, texto, sel = "button") {
  await sleep(60);
  const hecho = await p.evaluate(
    (t, s) => {
      const el = [...document.querySelectorAll(s)].find((e) => !e.closest("header") && e.textContent.trim().includes(t));
      if (el) el.click();
      return !!el;
    },
    texto,
    sel,
  );
  if (process.env.DEPURAR) console.log(`  · clic «${texto}»`);
  if (!hecho) throw new Error(`No encontré «${texto}»`);
  await sleep(350);
}

async function firmar(p) {
  const c = await p.$("canvas");
  const bb = await c.boundingBox();
  await p.mouse.move(bb.x + 30, bb.y + 90);
  await p.mouse.down();
  for (let i = 0; i < 20; i++) await p.mouse.move(bb.x + 30 + i * 15, bb.y + 90 + Math.sin(i) * 25);
  await p.mouse.up();
  await clic(p, "Guardar firma");
}

async function comoUsuario(p, uid) {
  await p.evaluate(
    (k, u) => {
      const s = JSON.parse(localStorage.getItem(k));
      s.usuarioId = u;
      localStorage.setItem(k, JSON.stringify(s));
    },
    CLAVE,
    uid,
  );
}

async function flujo(b, errores) {
  console.log("\n— Flujo por roles");
  const p = await nuevaPagina(b, errores);
  await p.setViewport({ width: 1440, height: 900 });
  await p.goto(`${BASE}/acceso?modo=demo`, { waitUntil: "networkidle0" });
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: "networkidle0" });

  await clic(p, "Técnico de campo");
  await p.waitForFunction(() => location.pathname.includes("/app/nuevo/reporte"));
  await sleep(800);
  await clic(p, "Ladrillera Arcillas del Caribe");
  await clic(p, "PRY-001-26");
  await formatoSugerido(p);
  await clic(p, "Correctivo");
  await clic(p, String(new Date().getFullYear()));
  await clic(p, "08:00");
  await clic(p, "10:00");
  await clic(p, "Ing. Daniel Ortega");
  await clic(p, "Reparación fibra óptica");
  await clic(p, "Continuar sin equipos");
  await clic(p, "Redactar borrador");
  await clic(p, "Enviar", "form button");
  await clic(p, "Programar mantenimiento");
  await clic(p, "Continuar sin fotos");
  await clic(p, "Continuar sin anexar");
  await clic(p, "Andrés Camacho Ruiz");
  await clic(p, "Firmar ahora");
  await firmar(p);
  await clic(p, "Continuar");
  await clic(p, "El cliente firma después");
  await clic(p, "Enviar a revisión");
  await p.waitForFunction(() => location.pathname.includes("/app/documentos/ver"));
  await sleep(500);
  const urlReporte = p.url();
  ok((await p.evaluate(() => document.body.innerText)).includes("En revisión"), "el técnico envía el reporte a revisión");

  await p.goto(`${BASE}/app/nuevo/permiso`, { waitUntil: "networkidle0" });
  await sleep(600);
  await clic(p, "Constructora Horizonte Azul");
  await sinProyecto(p);
  await clic(p, "Hotel Brisas del Mar");
  await clic(p, "07:30");
  await clic(p, "Trabajo en alturas");
  await clic(p, "Trabajo en alturas en");
  for (let i = 0; i < 4; i++) await clic(p, "Continuar con");
  await clic(p, "Todas en SÍ");
  await clic(p, "Confirmar verificación");
  await p.type('input[placeholder="Nombre completo"]', "Kevin Mendoza Ortiz");
  await p.type('input[placeholder="Cédula"]', "1000000003");
  await p.type('input[placeholder="ARL / EPS"]', "ARL Andina / EPS Vital");
  await clic(p, "Agregar");
  await clic(p, "Continuar");
  await clic(p, "Firmar ahora");
  await firmar(p);
  await clic(p, "Continuar");
  await clic(p, "Enviar a revisión");
  const pendientes = await p.evaluate(() => [...document.querySelectorAll("li")].map((l) => l.textContent));
  ok(pendientes.includes("Ejecutor 1: firma") && p.url().includes("/nuevo/permiso"), "el permiso sin firma del ejecutor no se deja enviar");

  await p.goto(`${BASE}/app/usuarios`, { waitUntil: "networkidle0" });
  await sleep(400);
  ok((await p.evaluate(() => document.body.innerText)).includes("Acceso restringido"), "el técnico no entra a Usuarios");

  await comoUsuario(p, "u-sup");
  await p.goto(urlReporte, { waitUntil: "networkidle0" });
  await sleep(600);
  await clic(p, "Aprobar");
  ok((await p.evaluate(() => document.querySelector("h1").innerText)).includes("Aprobado"), "el coordinador SST aprueba");

  await comoUsuario(p, "u-cli");
  await p.goto(urlReporte, { waitUntil: "networkidle0" });
  await sleep(600);
  await clic(p, "Firmar como cliente");
  await firmar(p);
  ok((await p.evaluate(() => document.querySelector("h1").innerText)).includes("Cerrado"), "el cliente firma y el reporte queda cerrado");
  await p.close();
}

async function responsive(b, errores) {
  console.log("\n— Responsive (8 anchos)");
  const RUTAS = ["/", "/acceso", "/app", "/app/cobros", "/app/cobros/nueva", "/app/cobros/ver?id=cc-1", "/app/nuevo/gasto", "/app/documentos/ver?id=d-lg-0", "/app/nuevo/reporte", "/app/nuevo/permiso", "/app/documentos", "/app/documentos/ver?id=d-pt-clay",
    "/app/documentos/ver?id=d-rt-clay", "/app/revision", "/app/clientes", "/app/usuarios", "/app/config", "/app/auditoria",
    "/app/proyectos", "/app/proyectos/ver?id=p-1", "/app/proyectos/editar", "/app/nuevo/cotizacion", "/app/nuevo/reporte?proyecto=p-2", "/app/documentos/ver?id=d-cot-0", "/app/cobros/nueva?proyecto=p-1",
    "/app/calendario", "/app/equipos", "/app/mapa", "/app/nuevo/acta", "/app/nuevo/epp", "/app/nuevo/requerimiento", "/app/documentos/ver?id=d-rq-0", "/offline",
    "/app/documentos?tipo=reporte", "/app/documentos?tipo=cotizacion", "/app/documentos?tipo=requerimiento"];
  const ANCHOS = [320, 375, 414, 768, 1024, 1280, 1440, 1920];
  const p = await nuevaPagina(b, errores);
  await p.goto(`${BASE}/acceso?modo=demo`, { waitUntil: "networkidle0" });
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: "networkidle0" });
  await clic(p, "Administrador");
  await sleep(1200);
  const problemas = [];
  const recortes = [];
  await p.close();
  // Una pestaña por ancho: con ~200 navegaciones, una sola pestaña acumula memoria y Chrome la cierra
  for (const w of ANCHOS) {
    const t = await nuevaPagina(b, errores);
    await t.setViewport({ width: w, height: 900, isMobile: w < 768 });
    for (const r of RUTAS) {
      await t.goto(BASE + r, { waitUntil: "networkidle0", timeout: 60000 });
      await sleep(300);
      const sw = await t.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (sw > 0) problemas.push(`${w}px ${r} (+${sw}px)`);
      // Botones y enlaces del contenido que un contenedor con overflow oculto deja fuera (sin forma de llegar a ellos)
      const ocultos = await t.evaluate(() => {
        const fuera = [];
        for (const e of document.querySelectorAll("main a[href], main button")) {
          const b = e.getBoundingClientRect();
          if (!b.width || !b.height || getComputedStyle(e).visibility === "hidden") continue;
          for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
            const ox = getComputedStyle(a).overflowX;
            if (ox === "auto" || ox === "scroll") break;
            if (ox === "hidden" || ox === "clip") {
              const c = a.getBoundingClientRect();
              if (b.right > c.right + 1 || b.left < c.left - 1) fuera.push((e.getAttribute("aria-label") || e.textContent).trim().slice(0, 30));
              break;
            }
          }
        }
        return fuera;
      });
      if (ocultos.length) recortes.push(`${w}px ${r}: ${ocultos.slice(0, 3).join(" | ")}${ocultos.length > 3 ? ` (+${ocultos.length - 3})` : ""}`);
    }
    await t.close();
  }
  ok(problemas.length === 0, problemas.length ? `desbordes: ${problemas.join(", ")}` : `sin desbordes en ${RUTAS.length} pantallas × 8 anchos`);
  ok(recortes.length === 0, recortes.length ? `botones recortados: ${recortes.slice(0, 8).join(" · ")}` : `ningún botón ni enlace queda recortado en ${RUTAS.length} pantallas × 8 anchos`);
}

async function controles(b, errores) {
  console.log("\n— Controles del shell");
  const p = await nuevaPagina(b, errores);
  await p.setViewport({ width: 1440, height: 900 });
  await p.goto(`${BASE}/acceso?modo=demo`, { waitUntil: "networkidle0" });
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: "networkidle0" });
  await clic(p, "Administrador");
  await p.waitForFunction(() => location.pathname.includes("/app"));
  await sleep(900);
  await p.goto(`${BASE}/app/config`, { waitUntil: "networkidle0" });
  await sleep(500);
  ok((await p.evaluate(() => document.body.innerText)).includes("Módulos de la plataforma"), "el administrador ve los módulos en Configuración");
  await p.click('header button[aria-haspopup="menu"]');
  await sleep(300);
  await p.evaluate(() => [...document.querySelectorAll("[role=menuitem]")].find((x) => x.textContent.includes("Coordinador SST")).click());
  await sleep(900);
  ok((await p.evaluate(() => document.querySelector('header button[aria-haspopup="menu"]').innerText)).includes("Coordinador SST"), "el menú de perfil cambia de rol");
  await p.waitForFunction(() => location.pathname.replace(/\/$/, "") === "/app", { timeout: 15000 });
  await sleep(500);
  await p.type("header input", "fibra");
  await p.keyboard.press("Enter");
  await p.waitForFunction(() => location.search === "?q=fibra", { timeout: 15000 }).catch(() => {});
  await sleep(800);
  ok((await p.evaluate(() => location.search === "?q=fibra" && document.querySelectorAll("tbody tr").length === 1)), "el buscador superior filtra documentos");
  await p.goto(`${BASE}/app/config`, { waitUntil: "networkidle0" });
  await sleep(500);
  ok((await p.evaluate(() => document.body.innerText)).includes("Acceso restringido"), "el coordinador SST no entra a Configuración");
  // Barra lateral colapsable: riel de íconos, se abre al pasar el mouse y se puede fijar
  await p.evaluate(() => localStorage.removeItem("fd-sidebar"));
  await p.goto(`${BASE}/app`, { waitUntil: "networkidle0" });
  await sleep(700);
  const ancho = () => p.evaluate(() => Math.round(document.querySelector("aside").getBoundingClientRect().width));
  await p.mouse.move(900, 400);
  await sleep(400);
  ok((await ancho()) === 72, "la barra lateral arranca como riel de 72 px");
  await p.mouse.move(30, 320);
  await sleep(400);
  ok((await ancho()) === 264, "al pasar el mouse la barra lateral se abre");
  await p.click('aside button[aria-label="Fijar la barra lateral abierta"]');
  await p.mouse.move(900, 400);
  await sleep(400);
  ok((await ancho()) === 264 && (await p.evaluate(() => localStorage.getItem("fd-sidebar"))) === "fija", "fijada se queda abierta y se recuerda");
  await p.click('aside button[aria-label="Contraer la barra lateral"]');
  await p.mouse.move(900, 400);
  await sleep(400);

  // Modo oscuro: claro → oscuro → sistema; los documentos siguen en claro
  await p.evaluate(() => localStorage.setItem("fd-tema", "claro"));
  await p.goto(`${BASE}/app/documentos/ver?id=d-rt-clay`, { waitUntil: "networkidle0" });
  await sleep(700);
  await p.click('header button[aria-label*="Cambiar tema"]');
  await sleep(300);
  const tema = await p.evaluate(() => ({
    oscuro: !!document.querySelector(".dark"),
    guardado: localStorage.getItem("fd-tema"),
    fondoDoc: getComputedStyle(document.querySelector(".doc-print")).backgroundColor,
    fondoTarjeta: getComputedStyle(document.querySelector("aside.print\\:hidden.h-fit") || document.body).backgroundColor,
  }));
  ok(tema.oscuro && tema.guardado === "oscuro", "el botón de tema activa el modo oscuro y lo recuerda");
  ok(tema.fondoDoc === "rgb(255, 255, 255)", "en modo oscuro el formato se mantiene blanco como el papel");
  await p.reload({ waitUntil: "networkidle0" });
  await sleep(600);
  ok(await p.evaluate(() => !!document.querySelector(".dark")), "el modo oscuro persiste al recargar");
  await p.click('header button[aria-label*="Cambiar tema"]');
  await p.click('header button[aria-label*="Cambiar tema"]');
  await sleep(300);
  ok((await p.evaluate(() => localStorage.getItem("fd-tema"))) === "claro", "el ciclo vuelve a claro (oscuro → sistema → claro)");

  // Regreso a la landing desde cualquier módulo
  await p.goto(`${BASE}/app/revision`, { waitUntil: "networkidle0" });
  await sleep(500);
  await p.evaluate(() => [...document.querySelectorAll("aside a")].find((a) => a.textContent.includes("Volver al sitio")).click());
  await p.waitForFunction(() => location.pathname.replace(/\/$/, "") === "", { timeout: 15000 }).catch(() => {});
  ok(await p.evaluate(() => location.pathname.replace(/\/$/, "") === ""), "«Volver al sitio» lleva de un módulo a la landing");

  // Portal del cliente: ve el reporte aprobado por firmar y puede cambiar de empresa
  await p.goto(`${BASE}/app`, { waitUntil: "networkidle0" });
  await comoUsuario(p, "u-cli");
  await p.reload({ waitUntil: "networkidle0" });
  await sleep(700);
  ok(await p.evaluate(() => [...document.querySelectorAll("main a")].some((a) => a.textContent.includes("RT-011-26") && a.textContent.includes("Firmar"))), "el cliente ve el reporte RT-011-26 pendiente de su firma");
  await p.goto(`${BASE}/app/documentos/ver?id=d-rt-9`, { waitUntil: "networkidle0" });
  await sleep(600);
  ok(await p.evaluate(() => document.body.innerText.includes("Firmar como cliente")), "el cliente abre el reporte aprobado y puede firmarlo");
  await p.click('header button[aria-haspopup="menu"]');
  await sleep(300);
  await p.select("header select", "c-tango");
  await sleep(900);
  const portal = await p.evaluate(
    (k) => ({
      docs: [...document.querySelectorAll("main a")].map((a) => a.textContent).join(" "),
      cargo: JSON.parse(localStorage.getItem(k)).usuarios.find((u) => u.id === "u-cli").cargo,
    }),
    CLAVE,
  );
  ok(!portal.docs.includes("RT-011-26") && portal.cargo.includes("Horizonte Azul"), "el portal cambia a otra empresa y deja de ver los documentos de la anterior");
  await comoUsuario(p, "u-tec1");

  await p.setViewport({ width: 390, height: 844, isMobile: true });
  await p.goto(`${BASE}/app`, { waitUntil: "networkidle0" });
  await sleep(800);
  await p.evaluate(() => [...document.querySelectorAll("nav button")].find((x) => x.textContent.includes("Nuevo")).click());
  await sleep(400);
  await p.evaluate(() => [...document.querySelectorAll("a")].find((x) => x.textContent.includes("Permiso de trabajo") && x.href.includes("nuevo")).click());
  await p.waitForFunction(() => location.pathname.includes("/app/nuevo/permiso"), { timeout: 15000 });
  ok(true, "la hoja «Nuevo» del celular abre el permiso");
  await p.close();
}

async function magno(b, errores) {
  console.log("\n— Pedidos de Magno: fotos, firma por enlace, envío y cuenta de cobro");
  const p = await nuevaPagina(b, errores);
  await p.setViewport({ width: 1440, height: 900 });
  await p.goto(`${BASE}/acceso?modo=demo`, { waitUntil: "networkidle0" });
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: "networkidle0" });

  // 1. Fotos en el reporte: hoja anexa «Registro fotográfico»
  await clic(p, "Técnico de campo");
  await p.waitForFunction(() => location.pathname.includes("/app/nuevo/reporte"));
  await sleep(800);
  await clic(p, "Ladrillera Arcillas del Caribe");
  await sinProyecto(p);
  await clic(p, "Preventivo");
  await clic(p, String(new Date().getFullYear()));
  await clic(p, "08:00");
  await clic(p, "10:00");
  await clic(p, "Ing. Daniel Ortega");
  await clic(p, "Mantenimiento preventivo CCTV");
  await clic(p, "Continuar sin equipos");
  await clic(p, "Redactar borrador");
  await clic(p, "Enviar", "form button");
  await clic(p, "Omitir");
  const input = await p.$('form ~ * input[type=file], div input[type=file][capture]');
  await input.uploadFile(path.join(__dirname, "fixtures/foto.jpg"));
  await p.waitForFunction(() => [...document.querySelectorAll("button")].some((x) => x.textContent.includes("Continuar con 1")), { timeout: 15000 });
  await clic(p, "Continuar con 1");
  const anexo = await p.evaluate(() => {
    const h = [...document.querySelectorAll(".doc-print")].find((a) => a.textContent.includes("REGISTRO FOTOGRÁFICO"));
    return h ? h.querySelectorAll("figure img").length : -1;
  });
  ok(anexo === 1, "la foto aparece en la hoja anexa «Registro fotográfico»");
  ok((await p.evaluate(() => document.querySelectorAll(".doc-zona > .doc-print").length)) === 2, "el reporte imprime 2 hojas: formato + anexo");

  // 2. Firma por enlace: el coordinador pide la firma de un reporte aprobado y el cliente firma sin cuenta
  await comoUsuario(p, "u-sup");
  await p.goto(`${BASE}/app/documentos/ver?id=d-rt-2`, { waitUntil: "networkidle0" });
  await sleep(600);
  await clic(p, "Pedir firma al cliente");
  const enlace = await p.evaluate(() => [...document.querySelectorAll("p.font-mono")].map((x) => x.textContent).find((t) => t.includes("/firmar")));
  ok(Boolean(enlace), "se genera el enlace de firma");
  const correo = await p.evaluate(() => [...document.querySelectorAll('[role=dialog] input')].map((i) => i.value));
  ok(correo.includes("obra@horizonteazul.example"), "el envío trae el correo del cliente prellenado");
  await clic(p, "Cerrar", "button[aria-label]").catch(() => {});
  await p.goto(enlace, { waitUntil: "networkidle0" });
  await sleep(800);
  await p.type('input[placeholder="Nombre de quien firma"]', "Arq. Laura Méndez");
  await clic(p, "Dibujar firma");
  await firmar(p);
  await clic(p, "Firmar y enviar");
  ok((await p.evaluate(() => document.body.innerText)).includes("Gracias"), "el cliente firma desde el enlace sin iniciar sesión");
  await p.goto(enlace, { waitUntil: "networkidle0" });
  await sleep(500);
  ok((await p.evaluate(() => document.body.innerText)).includes("no está disponible"), "el enlace no se puede usar dos veces");
  await p.goto(`${BASE}/app/documentos/ver?id=d-rt-2`, { waitUntil: "networkidle0" });
  await sleep(600);
  ok((await p.evaluate(() => document.querySelector("h1").innerText)).includes("Cerrado"), "con la firma del cliente el reporte queda cerrado");

  // 3. Cuenta de cobro desde el reporte cerrado
  await comoUsuario(p, "u-adm");
  await p.goto(`${BASE}/app/documentos/ver?id=d-rt-2`, { waitUntil: "networkidle0" });
  await sleep(600);
  await clic(p, "Crear cuenta de cobro");
  await p.waitForFunction(() => location.pathname.includes("/app/cobros/nueva"));
  await sleep(600);
  await p.type('input[aria-label="Valor unitario"]', "950000");
  await clic(p, "Emitir");
  await p.waitForFunction(() => location.pathname.includes("/app/cobros/ver"), { timeout: 15000 });
  await sleep(600);
  const texto = await p.evaluate(() => document.body.innerText);
  ok(texto.includes("Emitida") && texto.replace(/\s+/g, " ").includes("$ 1.130.500"), "la cuenta se emite con IVA (950.000 + 19 % = 1.130.500)");
  ok(texto.includes("UN MILLÓN CIENTO TREINTA MIL QUINIENTOS PESOS M/CTE"), "valor en letras correcto");
  await p.goto(`${BASE}/app/documentos/ver?id=d-rt-2`, { waitUntil: "networkidle0" });
  await sleep(500);
  ok((await p.evaluate(() => document.body.innerText)).includes("ya se cobró en la cuenta de cobro"), "el reporte queda enlazado a su cuenta de cobro");

  // 4. Legalización de gastos FO-GSST-25 con la foto de la factura
  await comoUsuario(p, "u-tec1");
  await p.goto(`${BASE}/app/nuevo/gasto`, { waitUntil: "networkidle0" });
  await sleep(800);
  await clic(p, "Ladrillera Arcillas del Caribe");
  await sinProyecto(p);
  await clic(p, "Ladrillera Arcillas del Caribe · Área de hornos");
  await clic(p, String(new Date().getFullYear()));
  await clic(p, "Omitir");
  await clic(p, "Transporte");
  await p.type('input[placeholder="Descripción o motivo"]', "Taxi a la obra");
  await p.type('input[aria-label="Valor del gasto"]', "45000");
  await clic(p, "Agregar gasto"); // sin recibo ni foto: se acepta en el asistente, la validación lo frena al enviar
  await p.type('input[placeholder="Descripción o motivo"]', "Almuerzo de la comisión");
  await p.type('input[placeholder="N° recibo / factura"]', "FE-123");
  await p.type('input[aria-label="Valor del gasto"]', "28000");
  const foto = await p.$('input[aria-label="Elegir de la galería o archivos: factura o recibo del gasto"]');
  await foto.uploadFile(path.join(__dirname, "fixtures/foto.jpg"));
  await p.waitForFunction(() => document.body.innerText.includes("Factura adjunta"), { timeout: 15000 });
  await clic(p, "Agregar gasto");
  await clic(p, "Continuar con 2");
  await clic(p, "Omitir");
  await clic(p, "Firmar ahora");
  await firmar(p);
  await clic(p, "Continuar");
  await clic(p, "Enviar a revisión");
  const pend = await p.evaluate(() => [...document.querySelectorAll("li")].map((l) => l.textContent));
  ok(pend.includes("Gasto 1: número de recibo o foto de la factura"), "un gasto sin recibo ni foto de factura no se deja enviar");
  // Adjuntar la factura del gasto 1 desde el formato y enviar
  const fotoFila = await p.$('input[aria-label="Elegir de la galería o archivos: factura del gasto 1"]');
  await fotoFila.uploadFile(path.join(__dirname, "fixtures/foto.jpg"));
  await sleep(1500);
  ok((await p.evaluate(() => [...document.querySelectorAll(".doc-zona > .doc-print")].length)) === 2, "con facturas, la legalización trae la hoja «Soportes»");
  ok((await p.evaluate(() => document.body.innerText.replace(/\s+/g, " "))).includes("$ 73.000 COP"), "valor total legalizado: $ 73.000");
  await clic(p, "Enviar a revisión");
  await p.waitForFunction(() => location.pathname.includes("/app/documentos/ver"), { timeout: 15000 });
  await sleep(500);
  const urlGasto = p.url();
  ok((await p.evaluate(() => document.querySelector("h1").innerText)).includes("LG-"), "la legalización se envía con su código LG");

  await comoUsuario(p, "u-sup");
  await p.goto(urlGasto, { waitUntil: "networkidle0" });
  await sleep(600);
  await clic(p, "Dar Vo.Bo. y firmar");
  await firmar(p);
  ok((await p.evaluate(() => document.querySelector("h1").innerText)).includes("Aprobado"), "el coordinador da el Vo.Bo. con su firma");
  await clic(p, "Marcar como reembolsado");
  ok((await p.evaluate(() => document.querySelector("h1").innerText)).includes("Cerrado"), "se marca como reembolsado");

  await comoUsuario(p, "u-cli");
  await p.goto(urlGasto, { waitUntil: "networkidle0" });
  await sleep(500);
  ok((await p.evaluate(() => document.body.innerText)).includes("no disponible"), "el cliente no ve las legalizaciones de gastos");

  // 5. El cliente ve su cuenta emitida en su portal
  await comoUsuario(p, "u-cli");
  await p.goto(`${BASE}/app/cobros`, { waitUntil: "networkidle0" });
  await sleep(600);
  ok((await p.evaluate(() => document.querySelectorAll("tbody tr").length)) >= 1, "el cliente ve sus cuentas de cobro emitidas");
  await p.goto(`${BASE}/app/cobros/nueva`, { waitUntil: "networkidle0" });
  await sleep(400);
  ok((await p.evaluate(() => document.body.innerText)).includes("Acceso restringido"), "el cliente no puede crear cuentas de cobro");
  await p.close();
}

async function proyectos(b, errores) {
  console.log("\n— Proyectos: cliente y proyecto en cada formato, cotización y portal del cliente");
  const p = await nuevaPagina(b, errores);
  await p.setViewport({ width: 1440, height: 900 });
  await p.goto(`${BASE}/acceso?modo=demo`, { waitUntil: "networkidle0" });
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: "networkidle0" });
  await clic(p, "Administrador");
  await p.waitForFunction(() => location.pathname.includes("/app"));
  await sleep(900);
  const texto = () => p.evaluate(() => document.body.innerText.replace(/\s+/g, " "));

  // 1. La gerencia crea un proyecto para la ladrillera
  await p.goto(`${BASE}/app/proyectos/editar`, { waitUntil: "networkidle0" });
  await sleep(600);
  await p.type('input[placeholder="CCTV hornos y patio de secado"]', "Monitoreo remoto bodega de producto");
  await p.select("form select", "c-clay");
  await clic(p, "Guardar proyecto");
  await p.waitForFunction(() => location.pathname.includes("/app/proyectos/ver"), { timeout: 15000 });
  await sleep(600);
  const idProyecto = new URL(p.url()).searchParams.get("id");
  ok((await texto()).includes("PRY-006-26") && (await texto()).includes("Monitoreo remoto bodega de producto"), "se crea el proyecto PRY-006-26 con su consecutivo");

  // 2. Desde el proyecto, el técnico abre el reporte con cliente y proyecto ya diligenciados
  await comoUsuario(p, "u-tec1");
  await p.goto(`${BASE}/app/nuevo/reporte?proyecto=${idProyecto}`, { waitUntil: "networkidle0" });
  await sleep(900);
  const prellenado = await p.evaluate(() => {
    const hoja = document.querySelector(".doc-print").innerText;
    return { hoja, sel: [...document.querySelectorAll('section[aria-label="Cliente y proyecto"] select')].map((s) => s.value) };
  });
  ok(prellenado.sel[0] === "c-clay" && prellenado.hoja.includes("PRY-006-26") && prellenado.hoja.includes("sistemas@arcillasdelcaribe.example") && prellenado.hoja.includes("Zona Industrial"), "con ?proyecto= el formato trae cliente, contacto, correo, dirección y proyecto");
  await clic(p, "Ladrillera Arcillas del Caribe");
  await clic(p, "PRY-006-26");
  await formatoSugerido(p);
  await clic(p, "Correctivo");
  await clic(p, String(new Date().getFullYear()));
  await clic(p, "08:00");
  await clic(p, "10:00");
  await clic(p, "Ing. Daniel Ortega");
  await clic(p, "Reparación fibra óptica");
  await clic(p, "Continuar sin equipos");
  await clic(p, "Redactar borrador");
  await clic(p, "Enviar", "form button");
  await clic(p, "Programar mantenimiento");
  await clic(p, "Continuar sin fotos");
  await clic(p, "Continuar sin anexar");
  await clic(p, "Andrés Camacho Ruiz");
  await clic(p, "Firmar ahora");
  await firmar(p);
  await clic(p, "Continuar");
  await clic(p, "El cliente firma después");
  await clic(p, "Enviar a revisión");
  await p.waitForFunction(() => location.pathname.includes("/app/documentos/ver"), { timeout: 15000 });
  await sleep(600);
  const urlReporte = p.url();
  const codigoReporte = await p.evaluate(() => document.querySelector("h1 .font-mono").textContent);
  ok((await texto()).includes("Proyecto PRY-006-26"), "el reporte enviado queda en el proyecto");
  ok((await texto()).includes("Volver al proyecto PRY-006-26"), "el detalle abierto desde el proyecto ofrece «Volver al proyecto»");
  await p.goBack({ waitUntil: "networkidle0" });
  await sleep(600);
  ok(await p.evaluate((id) => location.pathname.includes("/app/proyectos/ver") && location.search.includes(id), idProyecto), `«atrás» después de guardar vuelve al proyecto, no al formulario vacío (${p.url()})`);

  // 3. El formulario también elige cliente y proyecto (sin el asistente) y llena los campos de obra
  await p.goto(`${BASE}/app/nuevo/gasto`, { waitUntil: "networkidle0" });
  await sleep(800);
  await p.select('section[aria-label="Cliente y proyecto"] select', "c-tango");
  await sleep(200);
  await p.select('section[aria-label="Cliente y proyecto"] label:nth-of-type(2) select', "p-2");
  await sleep(300);
  const hojaGasto = await p.evaluate(() => document.querySelector(".doc-print").innerText);
  ok(hojaGasto.includes("PRY-002-26 · Control de acceso torre B") && hojaGasto.includes("Constructora Horizonte Azul · Control de acceso torre B"), "en el formulario, el proyecto llena centro de costos y cliente/obra del gasto");
  await p.goto(`${BASE}/app/nuevo/permiso?proyecto=p-2`, { waitUntil: "networkidle0" });
  await sleep(800);
  const hojaPermiso = await p.evaluate(() => document.querySelector(".doc-print").innerText.toLowerCase());
  ok(hojaPermiso.includes("constructora horizonte azul") && hojaPermiso.includes("pry-002-26") && hojaPermiso.includes("torre b"), "el permiso trae cliente, puesto/proyecto y sitio de trabajo del proyecto");

  // 4. La coordinadora aprueba y lo ve en la página del proyecto
  await comoUsuario(p, "u-sup");
  await p.goto(urlReporte, { waitUntil: "networkidle0" });
  await sleep(600);
  await clic(p, "Aprobar");
  await p.goto(`${BASE}/app/proyectos/ver?id=${idProyecto}`, { waitUntil: "networkidle0" });
  await sleep(600);
  ok((await texto()).includes(codigoReporte), "el documento aparece en la página del proyecto");
  await p.evaluate((c) => [...document.querySelectorAll("main a")].find((a) => a.textContent.includes(c)).click(), codigoReporte);
  await p.waitForFunction(() => location.pathname.includes("/app/documentos/ver"), { timeout: 15000 });
  await sleep(500);
  await clic(p, "Volver al proyecto", "a");
  await p.waitForFunction(() => location.pathname.includes("/app/proyectos/ver"), { timeout: 15000 });
  ok(p.url().includes(`id=${idProyecto}`), "un documento abierto desde el proyecto vuelve al proyecto con «Volver»");

  // 5. Cotización en un proyecto: la crea la gerencia y la aprueba y envía en un paso (lo comercial es solo de la administración)
  await comoUsuario(p, "u-adm");
  await p.goto(`${BASE}/app/nuevo/cotizacion?proyecto=p-1`, { waitUntil: "networkidle0" });
  await sleep(900);
  await clic(p, "Ladrillera Arcillas del Caribe");
  await clic(p, "PRY-001-26");
  await formatoSugerido(p);
  await clic(p, "Instalación de cámaras IP");
  await clic(p, "Instalación de cámara IP");
  await clic(p, "Continuar con 1");
  await clic(p, "Omitir");
  await clic(p, String(new Date(Date.now() + 15 * 864e5).getFullYear())); // vencimiento sugerido: hoy + 15 días (en diciembre cae en el año siguiente)
  await clic(p, "Contado contra entrega");
  await clic(p, "Inmediato");
  await clic(p, "12 meses");
  await clic(p, "Omitir");
  await clic(p, "Continuar sin anexar");
  await clic(p, "Ver resumen");
  await clic(p, "Aprobar y enviar al cliente");
  await p.waitForFunction(() => location.pathname.includes("/app/documentos/ver"), { timeout: 15000 });
  await sleep(600);
  const urlCot = p.url();
  ok((await p.evaluate(() => document.querySelector("h1").innerText)).includes("COT-004-26") && (await texto()).includes("Proyecto PRY-001-26"), "la cotización COT-004-26 queda en el proyecto");
  ok((await p.evaluate(() => document.querySelector("h1").innerText)).includes("Aprobada"), "la gerencia la aprueba y la envía al cliente en un paso (sin revisor aparte)");

  // 6. Portal del cliente: sus proyectos, solo lo visible para él, y acepta la cotización
  await comoUsuario(p, "u-cli");
  await p.goto(`${BASE}/app/proyectos`, { waitUntil: "networkidle0" });
  await sleep(600);
  const portal = await texto();
  ok(portal.includes("PRY-006-26") && portal.includes("PRY-001-26") && !portal.includes("PRY-002-26"), "el cliente ve solo los proyectos de su empresa");
  await p.goto(`${BASE}/app/proyectos/ver?id=p-1`, { waitUntil: "networkidle0" });
  await sleep(600);
  const detalle = await texto();
  ok(detalle.includes("COT-004-26") && !detalle.includes("LG-001-26") && !detalle.includes("Gastos legalizados") && !detalle.includes("RT-009-26"), "dentro del proyecto el cliente ve cotizaciones y lo aprobado, nunca gastos ni lo que está en revisión");
  await p.goto(`${BASE}/app/proyectos/ver?id=p-2`, { waitUntil: "networkidle0" });
  await sleep(500);
  ok((await texto()).includes("no disponible"), "el cliente no abre proyectos de otra empresa");
  await p.goto(urlCot, { waitUntil: "networkidle0" });
  await sleep(600);
  await clic(p, "Aceptar y firmar");
  await firmar(p);
  ok((await p.evaluate(() => document.querySelector("h1").innerText)).includes("Aceptada"), "el cliente acepta la cotización con su firma y queda «Aceptada»");

  // 7. Cuenta de cobro desde el proyecto: trae su cliente
  await comoUsuario(p, "u-adm");
  await p.goto(`${BASE}/app/proyectos/ver?id=${idProyecto}`, { waitUntil: "networkidle0" });
  await sleep(600);
  await clic(p, "Cuenta de cobro", "a");
  await p.waitForFunction(() => location.pathname.includes("/app/cobros/nueva"), { timeout: 15000 });
  await sleep(600);
  const cuenta = await p.evaluate(() => ({ sel: [...document.querySelectorAll("select")].map((s) => s.value), hoja: document.querySelector(".doc-print").innerText }));
  ok(cuenta.sel.includes("c-clay") && cuenta.hoja.includes("LADRILLERA ARCILLAS DEL CARIBE") && cuenta.hoja.includes("PRY-006-26") && cuenta.hoja.includes(codigoReporte) === false, "la cuenta de cobro del proyecto trae su cliente y su proyecto");
  ok(await p.evaluate((c) => document.body.innerText.includes(c), codigoReporte), "la cuenta ofrece los reportes aprobados del proyecto");
  // Cuenta: borrador → editar → emitir → anular (con confirmación)
  await p.evaluate(() => document.querySelector("main input[type=checkbox]").click());
  await sleep(200);
  await p.type('input[aria-label="Valor unitario"]', "500000");
  await clic(p, "Guardar borrador");
  await p.waitForFunction(() => location.pathname.includes("/app/cobros/ver"), { timeout: 15000 });
  await sleep(600);
  ok((await texto()).includes("Borrador") && (await texto()).includes("Volver al proyecto PRY-006-26"), "la cuenta se guarda en borrador y vuelve al proyecto");
  await clic(p, "Editar");
  await p.waitForFunction(() => location.pathname.includes("/app/cobros/nueva"), { timeout: 15000 });
  await sleep(600);
  await p.evaluate(() => {
    const i = document.querySelector('input[placeholder="Mantenimiento CCTV octubre"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(i, "");
    i.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await p.type('input[placeholder="Mantenimiento CCTV octubre"]', "Monitoreo remoto · primer pago");
  await clic(p, "Guardar borrador");
  await p.waitForFunction(() => location.pathname.includes("/app/cobros/ver"), { timeout: 15000 });
  await sleep(600);
  ok((await texto()).includes("Monitoreo remoto · primer pago"), "la cuenta en borrador se edita");
  await clic(p, "Emitir");
  await clic(p, "Anular");
  ok((await p.evaluate(() => document.querySelector("h1").innerText)).includes("Anulada"), "la cuenta emitida se anula (con confirmación)");
  await p.goto(`${BASE}/app/proyectos/ver?id=${idProyecto}`, { waitUntil: "networkidle0" });
  await sleep(600);
  ok((await texto()).includes("Monitoreo remoto · primer pago") || (await texto()).includes("1 cuenta de cobro") || (await texto()).includes("Cuentas de cobro 1"), "la cuenta aparece en el proyecto");

  // Proyecto: editar, pausar/reactivar, eliminar solo vacío; el técnico solo consulta
  await clic(p, "Editar", "a");
  await p.waitForFunction(() => location.pathname.includes("/app/proyectos/editar"), { timeout: 15000 });
  await sleep(500);
  await p.type('input[placeholder="CCTV hornos y patio de secado"]', " (fase 1)");
  await clic(p, "Guardar proyecto");
  await p.waitForFunction(() => location.pathname.includes("/app/proyectos/ver"), { timeout: 15000 });
  await sleep(500);
  ok((await texto()).includes("Monitoreo remoto bodega de producto (fase 1)"), "el proyecto se edita");
  await clic(p, "Pausar");
  ok((await texto()).includes("En pausa"), "el proyecto se pausa");
  await clic(p, "Reactivar");
  await clic(p, "Eliminar");
  ok((await texto()).includes("no se puede eliminar") && (await texto()).includes("Cerrar el proyecto"), "un proyecto con documentos no se elimina: se ofrece cerrarlo");
  await p.goto(`${BASE}/app/proyectos/editar`, { waitUntil: "networkidle0" });
  await sleep(500);
  await p.type('input[placeholder="CCTV hornos y patio de secado"]', "Proyecto de prueba vacío");
  await p.select("form select", "c-conj");
  await clic(p, "Guardar proyecto");
  await p.waitForFunction(() => location.pathname.includes("/app/proyectos/ver"), { timeout: 15000 });
  await sleep(500);
  await clic(p, "Eliminar");
  await p.waitForFunction(() => location.pathname.replace(/\/$/, "") === "/app/proyectos", { timeout: 15000 });
  await sleep(500);
  ok(!(await texto()).includes("Proyecto de prueba vacío"), "un proyecto vacío se elimina (con confirmación)");
  await comoUsuario(p, "u-tec1");
  await p.goto(`${BASE}/app/proyectos/ver?id=p-1`, { waitUntil: "networkidle0" });
  await sleep(500);
  const tec = await p.evaluate(() => ({ editar: [...document.querySelectorAll("main a, main button")].some((x) => /^(Editar|Pausar|Eliminar)$/.test(x.textContent.trim())), nuevo: !![...document.querySelectorAll("main a")].find((a) => a.textContent.includes("Reporte técnico")) }));
  ok(!tec.editar && tec.nuevo, "el técnico consulta el proyecto y crea documentos en él, pero no lo edita");
  await p.goto(`${BASE}/app/proyectos/editar`, { waitUntil: "networkidle0" });
  await sleep(400);
  ok((await texto()).includes("Acceso restringido"), "el técnico no entra al formulario de proyectos");
  await p.close();
}

async function crud(b, errores) {
  console.log("\n— CRUD: clientes y cotizaciones (duplicar y eliminar borrador)");
  const p = await nuevaPagina(b, errores);
  await p.setViewport({ width: 1440, height: 900 });
  await p.goto(`${BASE}/acceso?modo=demo`, { waitUntil: "networkidle0" });
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: "networkidle0" });
  await clic(p, "Administrador");
  await p.waitForFunction(() => location.pathname.includes("/app"));
  await sleep(900);
  const texto = () => p.evaluate(() => document.body.innerText.replace(/\s+/g, " "));

  // Clientes: crear, editar, desactivar (sale de los selectores, conserva historial), eliminar
  await p.goto(`${BASE}/app/clientes`, { waitUntil: "networkidle0" });
  await sleep(500);
  await clic(p, "Nuevo cliente");
  const campos = await p.$$("main form input");
  await campos[0].type("Clínica Puerto Azul");
  await campos[1].type("900.900.900-9");
  await clic(p, "Guardar", "form button[type=submit]");
  ok((await texto()).includes("Clínica Puerto Azul"), "se crea un cliente");
  await clic(p, "Clínica Puerto Azul", "main button[aria-label]");
  const contacto = (await p.$$("main form input"))[3];
  await contacto.type("Dra. Marta Pineda");
  await clic(p, "Guardar", "form button[type=submit]");
  ok((await texto()).includes("Dra. Marta Pineda"), "se edita el cliente");
  await clic(p, "Ladrillera Arcillas del Caribe", "main button[aria-label]");
  await clic(p, "Eliminar", "form button");
  ok((await texto()).includes("desactívalo"), "un cliente con historial no se elimina: se ofrece desactivarlo");
  await clic(p, "Desactivar", "form button");
  ok((await texto()).includes("Inactivo"), "el cliente queda inactivo");
  await p.goto(`${BASE}/app/nuevo/reporte`, { waitUntil: "networkidle0" });
  await sleep(700);
  const enSelector = await p.evaluate(() => [...document.querySelectorAll('section[aria-label="Cliente y proyecto"] option')].some((o) => o.textContent.includes("Ladrillera")) || [...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "Ladrillera Arcillas del Caribe"));
  ok(!enSelector, "un cliente inactivo no aparece al diligenciar formatos");
  await p.goto(`${BASE}/app/documentos/ver?id=d-rt-clay`, { waitUntil: "networkidle0" });
  await sleep(500);
  ok((await texto()).includes("Ladrillera Arcillas del Caribe"), "sus documentos conservan el cliente en el historial");
  await p.goto(`${BASE}/app/clientes`, { waitUntil: "networkidle0" });
  await sleep(500);
  await clic(p, "Ladrillera Arcillas del Caribe", "main button[aria-label]");
  await clic(p, "Reactivar", "form button");
  await clic(p, "Clínica Puerto Azul", "main button[aria-label]");
  await clic(p, "Eliminar", "form button");
  ok(!(await texto()).includes("Clínica Puerto Azul") && !(await texto()).includes("Inactivo"), "un cliente sin historial se elimina y el otro vuelve a estar activo");

  // Cotización: duplicar y eliminar el borrador del autor (la administración: lo comercial es suyo)
  await comoUsuario(p, "u-adm");
  await p.goto(`${BASE}/app/documentos/ver?id=d-cot-0`, { waitUntil: "networkidle0" });
  await sleep(600);
  await clic(p, "Duplicar");
  await p.waitForFunction(() => location.pathname.includes("/app/nuevo/cotizacion"), { timeout: 15000 });
  await sleep(800);
  const dup = new URL(p.url()).searchParams.get("id");
  await p.goto(`${BASE}/app/documentos/ver?id=${dup}`, { waitUntil: "networkidle0" });
  await sleep(600);
  const codDup = await p.evaluate(() => document.querySelector("h1 .font-mono").textContent);
  ok(codDup.startsWith("COT-") && (await texto()).includes("Borrador"), "la cotización se duplica como borrador nuevo");
  await p.click('button[aria-label="Eliminar"]');
  await p.waitForFunction(() => location.pathname.includes("/app/documentos") && !location.pathname.includes("/ver"), { timeout: 15000 });
  await sleep(500);
  ok(!(await texto()).includes(codDup), "el autor elimina su borrador (con confirmación)");
  await p.close();
}


async function equipos(b, errores) {
  console.log("\n— Equipos: inventario por cliente y sistema, historial de reportes y CRUD por rol");
  const p = await nuevaPagina(b, errores);
  await p.setViewport({ width: 1440, height: 900 });
  await p.goto(`${BASE}/acceso?modo=demo`, { waitUntil: "networkidle0" });
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: "networkidle0" });
  await clic(p, "Técnico de campo");
  await p.waitForFunction(() => location.pathname.includes("/app"));
  await sleep(900);
  const texto = () => p.evaluate(() => document.body.innerText.replace(/\s+/g, " "));
  const estado = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), CLAVE);
  const NUEVO = "Cámara 11 – Horno 3";

  // 1. El técnico crea un reporte: marca 2 equipos existentes y crea 1 nuevo en el paso de equipos
  await p.goto(`${BASE}/app/nuevo/reporte`, { waitUntil: "networkidle0" });
  await sleep(900);
  await clic(p, "Ladrillera Arcillas del Caribe");
  await clic(p, "PRY-001-26");
  await formatoSugerido(p);
  await clic(p, "Preventivo");
  await clic(p, String(new Date().getFullYear()));
  await clic(p, "08:00");
  await clic(p, "10:00");
  await clic(p, "Ing. Daniel Ortega");
  await clic(p, "Mantenimiento preventivo CCTV");
  ok((await texto()).includes("¿Qué equipos atendiste?"), "después del asunto, el asistente pregunta los equipos atendidos");
  await clic(p, "NVR principal 16 canales", "label");
  await clic(p, "Cámara 1 – Portería", "label");
  await clic(p, "Nuevo equipo");
  await clic(p, "Cámara domo");
  const nombreNuevo = async () => {
    const inp = await p.$('input[placeholder="Ej: Cámara 7 – Portería"]');
    await inp.click({ clickCount: 3 });
    await inp.type(NUEVO);
  };
  await nombreNuevo();
  // Doble clic: el equipo se crea una sola vez
  await p.evaluate(() => {
    const b = [...document.querySelectorAll("button")].find((x) => x.textContent.includes("Crear y marcar"));
    b.click();
    b.click();
  });
  await sleep(400);
  await nombreNuevo();
  await clic(p, "Crear y marcar");
  ok((await texto()).includes("ya estaba en el inventario"), "crear el mismo equipo otra vez avisa que ya existía");
  let s = await estado();
  ok(s.equipos.filter((e) => e.nombre === NUEVO).length === 1, "el equipo creado dos veces (y con doble clic) no se duplica");
  const idNuevo = s.equipos.find((e) => e.nombre === NUEVO).id;
  const hoja = await p.evaluate(() => document.querySelector(".doc-print").innerText);
  ok(hoja.includes("Equipos atendidos (3)") && hoja.includes(NUEVO) && hoja.includes("NVR principal 16 canales"), "el formato muestra «Equipos atendidos (3)» con los nombres");
  await clic(p, "Continuar con 3");
  await clic(p, "Redactar borrador");
  await clic(p, "Enviar", "form button");
  await clic(p, "Programar mantenimiento");
  await clic(p, "Continuar sin fotos");
  await clic(p, "Continuar sin anexar");
  await clic(p, "Andrés Camacho Ruiz");
  await clic(p, "Firmar ahora");
  await firmar(p);
  await clic(p, "Continuar");
  await clic(p, "El cliente firma después");
  await clic(p, "Enviar a revisión");
  await p.waitForFunction(() => location.pathname.includes("/app/documentos/ver"), { timeout: 15000 });
  await sleep(600);
  const urlReporte = p.url();
  const codigo = await p.evaluate(() => document.querySelector("h1 .font-mono")?.textContent ?? "");
  ok((await texto()).includes("Equipos atendidos · 3"), `el reporte ${codigo} queda con sus 3 equipos atendidos`);
  s = await estado();
  ok(s.documentos.find((d) => d.codigo === codigo)?.equiposIds?.length === 3, "el documento guarda la relación con los equipos (equiposIds)");

  // Impresión: el reporte con equipos sigue cabiendo en una hoja
  await p.emulateMediaType("print");
  const altoHoja = await p.evaluate(() => document.querySelector(".doc-print").getBoundingClientRect().height);
  await p.emulateMediaType(null);
  const pdf = await p.pdf({ format: "letter", printBackground: true });
  const paginas = Number((Buffer.from(pdf).toString("latin1").match(/\/Count (\d+)/) || [])[1] || 0);
  ok(paginas === 1, `el reporte con equipos atendidos imprime en una sola hoja carta (${paginas} página(s), alto ${Math.round(altoHoja)} px)`);

  // 2. La coordinadora lo aprueba
  await comoUsuario(p, "u-sup");
  await p.goto(urlReporte, { waitUntil: "networkidle0" });
  await sleep(600);
  await clic(p, "Aprobar");
  ok((await texto()).includes("Aprobado"), "la coordinadora aprueba el reporte");

  // 3. Navegación: cliente → sistema → equipo → reporte → volver
  await p.goto(`${BASE}/app/equipos`, { waitUntil: "networkidle0" });
  await sleep(600);
  ok((await texto()).includes("1. Elige el cliente"), "el equipo interno empieza eligiendo el cliente");
  const activo = await p.evaluate(() => [...document.querySelectorAll("aside a")].find((a) => a.getAttribute("href") === "/app/equipos")?.className.includes("font-medium"));
  ok(activo && (await p.evaluate(() => document.querySelector("header").innerText.includes("Equipos"))), "«Equipos» queda activo en la barra lateral y en el título");
  await clic(p, "Ladrillera Arcillas del Caribe");
  await p.waitForFunction(() => location.search.includes("cliente=c-clay"));
  await clic(p, "Sistema CCTV");
  await p.waitForFunction(() => location.search.includes("sistema=cctv"));
  await sleep(300);
  ok(!(await texto()).includes("Panel de alarma bodega") && (await texto()).includes(NUEVO), "el sistema CCTV filtra el inventario (sin los equipos de alarma)");
  await clic(p, NUEVO, "a");
  await p.waitForFunction(() => location.pathname.includes("/app/equipos/ver"));
  await sleep(500);
  ok((await texto()).includes(codigo) && (await texto()).includes("Historial de reportes · 1"), "la ficha del equipo nuevo muestra el reporte en su historial");
  ok(await p.evaluate(() => document.querySelector("header").innerText.includes("Ficha del equipo")), "el título de la barra superior es «Ficha del equipo»");
  await clic(p, codigo, "a");
  await p.waitForFunction(() => location.pathname.includes("/app/documentos/ver"));
  await sleep(500);
  ok((await texto()).includes(`Volver al equipo ${NUEVO}`), "el reporte abierto desde el historial ofrece «Volver al equipo»");
  await clic(p, `Volver al equipo ${NUEVO}`, "a");
  await p.waitForFunction(() => location.pathname.includes("/app/equipos/ver"));
  await sleep(400);
  ok((await texto()).includes("Historial de reportes"), "«Volver al equipo» regresa a la ficha");
  await p.goBack({ waitUntil: "networkidle0" });
  await sleep(400);
  ok(p.url().includes("/app/documentos/ver"), "el botón «atrás» del navegador vuelve al reporte");
  await p.goBack({ waitUntil: "networkidle0" });
  await sleep(400);
  ok(p.url().includes("/app/equipos/ver") && p.url().includes("sistema=cctv"), "otro «atrás» vuelve a la ficha (sin trampas en el historial)");
  await clic(p, "Volver a Equipos", "a");
  await p.waitForFunction(() => location.pathname === "/app/equipos");
  ok(p.url().includes("cliente=c-clay") && p.url().includes("sistema=cctv"), "«Volver a Equipos» regresa al mismo cliente y sistema");

  // 4. CRUD del técnico: crear desde Equipos, editar, fuera de servicio, retirar (sin eliminar)
  await comoUsuario(p, "u-tec1");
  await p.goto(`${BASE}/app/equipos?cliente=c-conj`, { waitUntil: "networkidle0" });
  await sleep(500);
  await clic(p, "Nuevo equipo", "a");
  await p.waitForFunction(() => location.search.includes("nuevo=1"));
  await sleep(400);
  ok(await p.evaluate(() => document.querySelector("form select").value === "c-conj"), "«Nuevo equipo» abre el formulario con el cliente que se estaba viendo");
  await p.select("form label:nth-of-type(3) select", "alarmas");
  await p.select('select[aria-label="Tipo de equipo"]', "Teclado");
  await p.type('input[placeholder="Ej: Cámara 7 – Portería"]', "Teclado portería vehicular");
  await clic(p, "Registrar equipo", "button[type=submit]");
  await p.waitForFunction(() => location.search.includes("ok=creado"), { timeout: 10000 });
  await sleep(400);
  ok((await texto()).includes("Equipo registrado") && (await texto()).includes("Teclado portería vehicular"), "el técnico registra un equipo desde Equipos");
  await clic(p, "Editar ficha");
  await p.type('input[placeholder="Ej: Dahua"]', "Paradox");
  await clic(p, "Guardar cambios", "button[type=submit]");
  ok((await texto()).includes("Cambios guardados") && (await texto()).includes("Paradox"), "el técnico edita la ficha (marca)");
  await clic(p, "Fuera de servicio");
  ok((await texto()).includes("Estado: Fuera de servicio"), "el técnico marca el equipo fuera de servicio (estado con texto)");
  ok(!(await texto()).includes("Eliminar"), "el técnico no ve «Eliminar» (solo retira)");
  await clic(p, "Retirar");
  ok((await texto()).includes("Reactivar") && (await texto()).includes("Retirado"), "retirar pide confirmación y deja el equipo retirado (reactivable)");
  const urlTeclado = p.url().replace(/&ok=creado/, "");
  // Doble creación desde la ficha: mismo nombre, mismo cliente y sistema → error, no duplica
  await p.goto(`${BASE}/app/equipos/ver?nuevo=1&cliente=c-conj&sistema=alarmas`, { waitUntil: "networkidle0" });
  await sleep(400);
  await p.select('select[aria-label="Tipo de equipo"]', "Teclado");
  await p.type('input[placeholder="Ej: Cámara 7 – Portería"]', "teclado  portería vehicular");
  await clic(p, "Registrar equipo", "button[type=submit]");
  s = await estado();
  ok((await texto()).includes("Ya existe") && s.equipos.filter((e) => /teclado portería vehicular/i.test(e.nombre)).length === 1, "registrar un nombre repetido (mayúsculas y espacios) se rechaza sin duplicar");

  // 5. Administración: eliminar solo sin historial (con confirmación); con reportes se ofrece retirar
  await comoUsuario(p, "u-adm");
  await p.goto(`${BASE}/app/equipos/ver?id=eq-clay-nvr`, { waitUntil: "networkidle0" });
  await sleep(400);
  ok((await texto()).includes("no se elimina: se retira") && !(await p.evaluate(() => [...document.querySelectorAll("button")].some((x) => x.textContent.trim() === "Eliminar"))), "un equipo con reportes no se puede eliminar: se ofrece retirarlo");
  const histAdm = await p.evaluate(() => document.querySelector("#titulo-historial").innerText);
  await p.goto(urlTeclado, { waitUntil: "networkidle0" });
  await sleep(400);
  await clic(p, "Eliminar");
  await p.waitForFunction(() => location.pathname === "/app/equipos", { timeout: 10000 });
  s = await estado();
  ok(!s.equipos.some((e) => /teclado portería vehicular/i.test(e.nombre)), "la administración elimina (con confirmación) un equipo sin reportes");

  // 6. Cliente: ve sus equipos y su historial (solo reportes visibles), sin editar
  await comoUsuario(p, "u-cli");
  await p.goto(`${BASE}/app/equipos`, { waitUntil: "networkidle0" });
  await sleep(600);
  const tCli = await texto();
  ok(tCli.includes("NVR principal 16 canales") && !tCli.includes("Energizador cerca perimetral") && !tCli.includes("Nuevo equipo"), "el cliente ve solo los equipos de su empresa y no puede crear");
  await p.goto(`${BASE}/app/equipos/ver?id=eq-clay-nvr`, { waitUntil: "networkidle0" });
  await sleep(400);
  const histCli = await p.evaluate(() => document.querySelector("#titulo-historial").innerText);
  const nCli = Number(histCli.replace(/\D+/g, " ").trim().split(" ").pop());
  const nAdm = Number(histAdm.replace(/\D+/g, " ").trim().split(" ").pop());
  ok(nCli > 0 && nCli < nAdm && (await texto()).includes(codigo), `el cliente ve el historial del equipo solo con reportes aprobados o cerrados (${nCli} de ${nAdm})`);
  ok(!(await texto()).includes("Editar ficha") && !(await texto()).includes("Retirar"), "el cliente ve la ficha en solo lectura");
  await p.goto(`${BASE}/app/equipos/ver?id=eq-conj-ene`, { waitUntil: "networkidle0" });
  await sleep(300);
  ok((await texto()).includes("Equipo no disponible"), "el cliente no abre equipos de otra empresa");
  await p.goto(`${BASE}/app/equipos/ver?nuevo=1`, { waitUntil: "networkidle0" });
  await sleep(300);
  ok((await texto()).includes("no registra equipos"), "el cliente no puede abrir el formulario de nuevo equipo");

  // 7. Estado vacío que enseña y móvil sin contenido tapado por la barra inferior
  await comoUsuario(p, "u-adm");
  await p.goto(`${BASE}/app/clientes`, { waitUntil: "networkidle0" });
  await p.goto(`${BASE}/app/equipos?cliente=c-clay&sistema=computo`, { waitUntil: "networkidle0" });
  await p.evaluate((k) => {
    const st = JSON.parse(localStorage.getItem(k));
    st.clientes.push({ id: "c-vacio", nombre: "Hotel Mirador del Puerto", direccion: "", contacto: "", cargo: "", correo: "", telefono: "", sitio: "" });
    localStorage.setItem(k, JSON.stringify(st));
  }, CLAVE);
  await p.goto(`${BASE}/app/equipos?cliente=c-vacio`, { waitUntil: "networkidle0" });
  await sleep(500);
  ok((await texto()).includes("Los equipos se crean solos") && (await texto()).includes("Registrar un equipo"), "el estado vacío explica cómo se crean los equipos y ofrece registrar uno");
  for (const w of [320, 390]) {
    await p.setViewport({ width: w, height: 760 });
    for (const ruta of ["/app/equipos?cliente=c-clay", "/app/equipos/ver?id=eq-clay-nvr"]) {
      await p.goto(`${BASE}${ruta}`, { waitUntil: "networkidle0" });
      await sleep(400);
      const r = await p.evaluate(() => {
        window.scrollTo(0, document.documentElement.scrollHeight);
        const nav = [...document.querySelectorAll("nav")].find((n) => getComputedStyle(n).position === "fixed" && n.getBoundingClientRect().bottom >= innerHeight - 1);
        const ultimo = [...document.querySelectorAll("main section, main ul > li, main p")].filter((e) => e.offsetParent).pop();
        return {
          sw: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          tapado: nav && ultimo ? ultimo.getBoundingClientRect().bottom > nav.getBoundingClientRect().top + 1 : false,
        };
      });
      ok(r.sw <= 0 && !r.tapado, `${ruta} a ${w}px: sin desborde horizontal y nada tapado por la barra inferior`);
    }
  }
  await p.close();
}

async function navegacion(b, errores) {
  console.log("\n— Navegación: «Volver» según el origen, atrás/adelante sin duplicados y la ida y vuelta landing ↔ app");
  const p = await nuevaPagina(b, errores);
  await p.setViewport({ width: 1440, height: 900 });
  const ruta = () => p.url().replace(BASE, "");
  const texto = () => p.evaluate(() => document.body.innerText.replace(/\s+/g, " "));
  const volver = () => p.evaluate(() => [...document.querySelectorAll("main a")].find((a) => a.textContent.includes("Volver"))?.textContent.trim() ?? "");
  const titulo = () => p.evaluate(() => document.querySelector("header p.truncate")?.textContent ?? "");
  const atras = async () => {
    await p.goBack({ waitUntil: "networkidle0" });
    await sleep(500);
    return ruta();
  };
  const esperar = (fn, arg) => p.waitForFunction(fn, { timeout: 15000 }, arg);

  // 1. Landing → acceso → app → «Volver al sitio» → atrás regresa a la app; /acceso ofrece continuar la sesión
  await p.goto(`${BASE}/`, { waitUntil: "networkidle0" });
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: "networkidle0" });
  await p.evaluate(() => [...document.querySelectorAll("a")].find((a) => a.getAttribute("href") === "/acceso?modo=demo").click());
  await esperar(() => location.pathname.startsWith("/acceso"));
  await sleep(500);
  ok(!(await texto()).includes("Continuar como"), "sin sesión, /acceso solo ofrece elegir perfil");
  await clic(p, "Administrador");
  await esperar(() => location.pathname.startsWith("/app"));
  await sleep(800);
  await p.evaluate(() => [...document.querySelectorAll("aside a")].find((a) => a.textContent.includes("Volver al sitio")).click());
  await esperar(() => location.pathname === "/");
  await sleep(500);
  ok(ruta() === "/", "«Volver al sitio» lleva a la landing");
  ok((await atras()) === "/app", "desde la landing, «atrás» regresa a la app con la sesión");
  await p.goto(`${BASE}/acceso?modo=demo`, { waitUntil: "networkidle0" });
  await sleep(400);
  await clic(p, "Continuar como Gerencia", "a");
  await esperar(() => location.pathname === "/app");
  ok(ruta() === "/app", "con sesión, /acceso ofrece «Continuar como …» y vuelve al tablero");

  // 2. Editar un documento desde su detalle: «Volver al documento», guardar regresa al detalle y «atrás» a la lista (sin duplicados)
  await comoUsuario(p, "u-tec1");
  await p.goto(`${BASE}/app/documentos`, { waitUntil: "networkidle0" });
  await sleep(500);
  await clic(p, "RT-007-26", "a");
  await esperar(() => location.search.includes("id=d-rt-5"));
  await sleep(500);
  await clic(p, "Editar");
  await esperar(() => location.pathname.includes("/app/nuevo/reporte"));
  await sleep(700);
  const activo = await p.evaluate(() => [...document.querySelectorAll("aside nav a")].filter((a) => a.querySelector("span.absolute")).map((a) => a.textContent.trim()));
  ok((await volver()) === "Volver al documento RT-007-26" && (await titulo()) === "Continuar reporte técnico" && activo.join() === "Documentos", "el editor ofrece «Volver al documento», título «Continuar …» y Documentos activo");
  await clic(p, "Guardar borrador");
  await esperar(() => location.pathname.includes("/app/documentos/ver"));
  await sleep(600);
  ok((await texto()).includes("Borrador guardado"), "guardar regresa al detalle con el aviso");
  ok((await atras()) === "/app/documentos", "«atrás» tras guardar va a la lista, no a otra copia del detalle");
  await clic(p, "RT-007-26", "a");
  await esperar(() => location.search.includes("id=d-rt-5"));
  await sleep(400);
  await clic(p, "Editar");
  await esperar(() => location.pathname.includes("/app/nuevo/reporte"));
  await sleep(600);
  await clic(p, "Volver al documento", "a");
  await esperar(() => location.pathname.includes("/app/documentos/ver"));
  await sleep(400);
  ok((await atras()) === "/app/documentos", "cancelar con «Volver» tampoco deja el editor en el historial");

  // 3. Proyectos: editar y guardar, crear y cancelar
  await comoUsuario(p, "u-adm");
  await p.goto(`${BASE}/app/proyectos`, { waitUntil: "networkidle0" });
  await sleep(500);
  await clic(p, "PRY-002-26", "a");
  await esperar(() => location.search.includes("id=p-2"));
  await sleep(500);
  await clic(p, "Editar", "a");
  await esperar(() => location.pathname.includes("/editar"));
  await sleep(500);
  ok((await titulo()) === "Editar proyecto" && (await volver()) === "Volver al proyecto PRY-002-26", "editar proyecto: título y «Volver al proyecto»");
  await clic(p, "Guardar proyecto");
  await esperar(() => location.pathname.includes("/proyectos/ver"));
  ok((await atras()) === "/app/proyectos", "guardar el proyecto no duplica el detalle en el historial");
  await clic(p, "Nuevo proyecto", "a");
  await esperar(() => location.pathname.includes("/editar"));
  await sleep(500);
  ok((await titulo()) === "Nuevo proyecto", "el título dice «Nuevo proyecto»");
  await clic(p, "Cancelar", "a");
  await esperar(() => location.pathname === "/app/proyectos");
  await sleep(300);
  ok((await atras()) !== "/app/proyectos/editar", "cancelar un proyecto nuevo no deja el formulario en el historial");

  // 4. «Volver» respeta el origen: revisión, cuenta de cobro, documento → equipo, documento → cuenta, tablero
  await p.goto(`${BASE}/app/revision`, { waitUntil: "networkidle0" });
  await sleep(400);
  await clic(p, "RT-008-26", "a");
  await esperar(() => location.pathname.includes("/documentos/ver"));
  await sleep(400);
  ok((await volver()) === "Volver a Revisión", "un documento abierto desde Revisión vuelve a Revisión");
  await clic(p, "Aprobar");
  await sleep(400);
  await atras();
  ok(ruta() === "/app/revision" && !(await texto()).split("Aprobados pendientes")[0].includes("RT-008-26"), "«atrás» tras aprobar regresa a la bandeja, ya sin el documento");
  await p.goForward({ waitUntil: "networkidle0" });
  await sleep(400);
  ok((await p.evaluate(() => document.querySelector("h1").innerText)).includes("Aprobado"), "«adelante» muestra el documento aprobado, sin acciones de revisión");
  await p.goto(`${BASE}/app/cobros/ver?id=cc-1`, { waitUntil: "networkidle0" });
  await sleep(400);
  await clic(p, "RT-002-26", "a");
  await esperar(() => location.pathname.includes("/documentos/ver"));
  await sleep(400);
  ok((await volver()) === "Volver a la cuenta CC-001-26", "un soporte abierto desde la cuenta vuelve a la cuenta");
  await p.goto(`${BASE}/app/documentos/ver?id=d-rt-clay`, { waitUntil: "networkidle0" });
  await sleep(400);
  await clic(p, "Cámara 4", "a");
  await esperar(() => location.pathname.includes("/equipos/ver"));
  await sleep(400);
  ok((await volver()) === "Volver al documento RT-001-26", "un equipo abierto desde el documento vuelve al documento");
  await p.goto(`${BASE}/app/documentos/ver?id=d-rt-2`, { waitUntil: "networkidle0" });
  await sleep(400);
  await clic(p, "Crear cuenta de cobro");
  await esperar(() => location.pathname.includes("/cobros/nueva"));
  await sleep(500);
  await clic(p, "Volver al documento RT-004-26", "a");
  await esperar(() => location.pathname.includes("/documentos/ver"));
  await sleep(300);
  ok((await atras()) !== "/app/cobros/nueva", "la cuenta abierta desde el reporte vuelve al reporte sin dejar el formulario atrás");
  await p.goto(`${BASE}/app`, { waitUntil: "networkidle0" });
  await sleep(500);
  await clic(p, "RT-", "main a");
  await esperar(() => location.pathname.includes("/documentos/ver"));
  await sleep(300);
  ok((await volver()) === "Volver al Tablero", "un documento abierto desde el tablero vuelve al tablero");

  // 5. Equipo nuevo: título y cancelar sin dejar el formulario; URL de una cuenta emitida en el editor
  await p.goto(`${BASE}/app/equipos?cliente=c-clay`, { waitUntil: "networkidle0" });
  await sleep(400);
  await clic(p, "Nuevo equipo", "a");
  await esperar(() => location.search.includes("nuevo=1"));
  await sleep(500);
  ok((await titulo()) === "Nuevo equipo", "el título dice «Nuevo equipo»");
  await clic(p, "Cancelar");
  await esperar(() => location.pathname === "/app/equipos");
  await sleep(300);
  ok(!(await atras()).includes("nuevo=1"), "cancelar un equipo nuevo no deja el formulario en el historial");
  await p.goto(`${BASE}/app/cobros/nueva?id=cc-1`, { waitUntil: "networkidle0" });
  await sleep(400);
  ok((await texto()).includes("Esta cuenta de cobro no se puede editar") && (await texto()).includes("Ver la cuenta CC-001-26"), "una cuenta ya emitida no abre un formulario en blanco por URL");

  // 6. Modales y doble clic: rechazo con Esc y toque fuera; duplicar una sola vez
  await comoUsuario(p, "u-sup");
  await p.goto(`${BASE}/app/documentos/ver?id=d-rt-7`, { waitUntil: "networkidle0" });
  await sleep(400);
  await clic(p, "Rechazar");
  await p.keyboard.press("Escape");
  await sleep(200);
  const trasEsc = !(await p.$('[role="dialog"]'));
  await clic(p, "Rechazar");
  await p.mouse.click(8, 450);
  await sleep(200);
  ok(trasEsc && !(await p.$('[role="dialog"]')), "el motivo de rechazo se cierra con Esc y con un toque fuera");
  const antes = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)).documentos.length, CLAVE);
  await p.evaluate(() => {
    const el = [...document.querySelectorAll("main button")].find((x) => x.textContent.trim() === "Duplicar");
    el.click();
    el.click();
  });
  await esperar(() => location.pathname.includes("/app/nuevo/reporte"));
  await sleep(600);
  ok((await p.evaluate((k) => JSON.parse(localStorage.getItem(k)).documentos.length, CLAVE)) === antes + 1, "doble clic en «Duplicar» crea una sola copia");

  // 7. Celular: la hoja «Nuevo» trae todo lo que el perfil crea y se cierra con Esc y tocando fuera
  await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  // Primero se sale del generador (su guardado pisaría el cambio de perfil hecho a mano)
  await p.goto(`${BASE}/app/documentos`, { waitUntil: "networkidle0" });
  await sleep(500);
  await comoUsuario(p, "u-adm");
  await p.reload({ waitUntil: "networkidle0" });
  await sleep(500);
  const abrirNuevo = () => p.evaluate(() => [...document.querySelectorAll("nav button")].find((x) => x.textContent.includes("Nuevo")).click());
  const hoja = () => p.evaluate(() => [...document.querySelectorAll('[aria-label="Nuevo documento"] a')].map((a) => a.textContent.trim()));
  await abrirNuevo();
  await sleep(300);
  const adm = await hoja();
  ok(["Reporte técnico", "Permiso de trabajo", "Legalización de gastos", "Cotización", "Proyecto", "Cuenta de cobro", "Equipo"].every((t) => adm.some((x) => x.startsWith(t))), "la hoja «Nuevo» del administrador incluye formatos, proyecto, cuenta de cobro y equipo");
  await p.keyboard.press("Escape");
  await sleep(200);
  const cerrada = !(await p.$('[aria-label="Nuevo documento"]'));
  await comoUsuario(p, "u-tec1");
  await p.reload({ waitUntil: "networkidle0" });
  await sleep(500);
  await abrirNuevo();
  await sleep(300);
  const tec = await hoja();
  await p.touchscreen.tap(195, 60);
  await sleep(300);
  ok(cerrada && !(await p.$('[aria-label="Nuevo documento"]')), "la hoja «Nuevo» se cierra con Esc y tocando fuera");
  ok(tec.some((x) => x.startsWith("Equipo")) && !tec.some((x) => x.startsWith("Proyecto") || x.startsWith("Cuenta de cobro") || x.startsWith("Cotización")), "la hoja del técnico no ofrece proyecto, cotización ni cuenta de cobro");
  await p.close();
}

/** Responde el paso actual del asistente: la sugerencia con ese texto o, si no hay, lo escribe. */
/** Si el asistente pregunta el formato (reporte: SOTEC, Fortox, Sevin), deja el sugerido (va primero). */
async function formatoSugerido(p) {
  await sleep(250);
  // Las opciones del paso son botones del chat (fuera de la hoja); el selector del formulario no lo es
  const hecho = await p.evaluate(() => {
    const b = [...document.querySelectorAll("main button")].find((x) => !x.closest(".doc-print") && x.textContent.trim().startsWith("Servicios "));
    b?.click();
    return Boolean(b);
  });
  if (hecho) await sleep(350);
}

/**
 * Logos en la demo: todo documento (vista previa, detalle, /imprimir, /firmar) lleva la marca
 * de la app (ControlOne), nunca el logo de SOTEC ni el de Fortox o Sevin, también en un
 * reporte con variante de formato FORTOX o SEVIN (se agregan copias en localStorage).
 */
async function logos(b, errores) {
  console.log("\n— Logos de la demo: marca ControlOne en la app, los documentos, /imprimir y /firmar (sin SOTEC)");
  const p = await nuevaPagina(b, errores);
  await p.evaluateOnNewDocument(() => {
    window.print = () => {};
  });
  await p.setViewport({ width: 1440, height: 900 });
  await p.goto(`${BASE}/acceso?modo=demo`, { waitUntil: "networkidle0" });
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: "networkidle0" });
  await clic(p, "Administrador");
  await p.waitForFunction(() => location.pathname.startsWith("/app"));
  await sleep(600);
  /** Ninguna imagen de la página con el logo de SOTEC (la demo solo lleva la marca ControlOne). */
  const imgsSotec = () => p.evaluate(() => [...document.querySelectorAll("img")].map((i) => i.getAttribute("src") || "").filter((x) => x.includes("sotec-logo")));
  // Barra lateral y barra superior de la app (escritorio)
  const shell = await p.evaluate(() => ({
    marca: !!document.querySelector("aside [data-marca=controlone]"),
    texto: document.querySelector("aside [data-marca=controlone]")?.textContent.trim() || "",
    // Marca de la barra superior («ControlOne · SG-SST»); el nombre del usuario de la semilla puede decir SOTEC
    superior: [...document.querySelectorAll("header p")].find((x) => x.textContent.includes("SG-SST"))?.textContent || "",
  }));
  ok(shell.marca && shell.texto === "ControlOne", `barra lateral de la demo: marca ControlOne limpia, sin «by SOTEC» («${shell.texto}»)`);
  ok(shell.superior.startsWith("ControlOne") && !shell.superior.includes("SOTEC"), `barra superior de la demo con la marca ControlOne («${shell.superior}»)`);
  ok(!(await imgsSotec()).length, `app de la demo sin el logo de SOTEC (${(await imgsSotec()).join(", ") || "ninguno"})`);
  // Celular: el menú lateral también lleva la marca de la app
  await p.setViewport({ width: 390, height: 844 });
  await sleep(300);
  await p.click('button[aria-label="Abrir menú"]');
  await sleep(400);
  const movil = await p.evaluate(() => !!document.querySelector("aside [data-marca=controlone]"));
  ok(movil && !(await imgsSotec()).length, "menú del celular en la demo: marca ControlOne y sin el logo de SOTEC");
  await p.setViewport({ width: 1440, height: 900 });
  await sleep(300);
  /** Logos dentro de las hojas: la marca de la app y ninguno de empresa. */
  const revisar = () =>
    p.evaluate(() => {
      const srcs = [...document.querySelectorAll(".doc-print img")].map((i) => i.getAttribute("src") || "");
      // El logo de la demo va limpio: sin «by SOTEC» debajo (el crédito va en el pie)
      const conBy = [...document.querySelectorAll(".doc-print [data-logo-formato]")].some((l) => /by SOTEC/i.test(l.textContent || ""));
      const pagina = [...document.querySelectorAll("img")].map((i) => i.getAttribute("src") || "").filter((x) => x.includes("sotec-logo"));
      return { hojas: document.querySelectorAll(".doc-print").length, app: srcs.some((x) => x.includes("controlone-logo")) && !conBy, empresa: [...srcs.filter((x) => /sotec-logo|fortox-logo|sevin-logo|laclay-logo/.test(x)), ...pagina.map((x) => `página: ${x}`)] };
    });
  const esperar = () => p.waitForSelector("[data-impresion-lista]", { timeout: 20000 });
  // Copias de un reporte con variante FORTOX y SEVIN
  const ids = await p.evaluate((k) => {
    const s = JSON.parse(localStorage.getItem(k));
    const r = s.documentos.find((d) => d.tipo === "reporte");
    for (const v of ["fortox", "sevin"]) s.documentos.push({ ...r, id: `d-logo-${v}`, variante: v });
    const e = s.documentos.find((d) => d.tipo === "epp");
    if (e) s.documentos.push({ ...e, id: "d-logo-laclay", variante: "laclay" });
    localStorage.setItem(k, JSON.stringify(s));
    const de = (t) => s.documentos.find((d) => d.tipo === t)?.id;
    return { reporte: r.id, permiso: de("permiso"), gasto: de("gasto"), cotizacion: de("cotizacion"), epp: de("epp"), requerimiento: de("requerimiento"), cuenta: s.cuentas[0]?.id };
  }, CLAVE);
  for (const [nombre, id] of Object.entries({ reporte: ids.reporte, "reporte FORTOX": "d-logo-fortox", "reporte SEVIN": "d-logo-sevin", "entrega de EPP LA CLAY": ids.epp && "d-logo-laclay", permiso: ids.permiso, gasto: ids.gasto, cotización: ids.cotizacion, "entrega de EPP": ids.epp, requerimiento: ids.requerimiento })) {
    if (!id) {
      console.log(`  (sin ${nombre} en la semilla: se revisa en el generador)`);
      continue;
    }
    await p.goto(`${BASE}/imprimir?doc=${id}&volver=/app/documentos`, { waitUntil: "networkidle0" });
    await esperar();
    const r = await revisar();
    ok(r.hojas > 0 && r.app && !r.empresa.length, `/imprimir ${nombre}: marca de la app y sin logos de empresa (${r.empresa.join(", ") || "ninguno"})`);
  }
  if (ids.cuenta) {
    await p.goto(`${BASE}/imprimir?cuenta=${ids.cuenta}&volver=/app/cobros`, { waitUntil: "networkidle0" });
    await esperar();
    const r = await revisar();
    ok(r.hojas > 0 && r.app && !r.empresa.length, `/imprimir cuenta de cobro: marca de la app y sin logos de empresa (${r.empresa.join(", ") || "ninguno"})`);
  }
  // Detalle y vista previa del generador (también EPP, aunque no haya en la semilla)
  for (const v of ["fortox", "sevin"]) {
    await p.goto(`${BASE}/app/documentos/ver?id=d-logo-${v}`, { waitUntil: "networkidle0" });
    await sleep(600);
    const r = await revisar();
    ok(r.hojas > 0 && r.app && !r.empresa.length, `detalle del reporte ${v.toUpperCase()}: marca de la app (${r.empresa.join(", ") || "sin logos de empresa"})`);
  }
  for (const t of ["reporte", "permiso", "gasto", "cotizacion", "epp", "requerimiento", "acta"]) {
    await p.goto(`${BASE}/app/nuevo/${t}`, { waitUntil: "networkidle0" });
    await sleep(700);
    const r = await revisar();
    ok(r.hojas > 0 && r.app && !r.empresa.length, `vista previa de ${t} en el generador: marca de la app (${r.empresa.join(", ") || "sin logos de empresa"})`);
  }
  // /firmar: el encabezado de la página de firma también va con la marca de la app
  await p.goto(`${BASE}/firmar?t=enlace-inexistente`, { waitUntil: "networkidle0" });
  await sleep(500);
  const firmar = await p.evaluate(() => [...document.querySelectorAll("header img")].map((i) => i.getAttribute("src") || ""));
  ok(firmar.some((x) => x.includes("controlone-logo")) && !firmar.some((x) => x.includes("sotec-logo")), `/firmar: el encabezado lleva la marca de la app (${firmar.join(", ")})`);
  const firmarTodo = await p.evaluate(() => ({ sotec: [...document.querySelectorAll("img")].some((i) => (i.getAttribute("src") || "").includes("sotec-logo")), by: /by SOTEC/i.test(document.querySelector("header [data-logo-formato]")?.textContent || "") }));
  ok(!firmarTodo.sotec && !firmarTodo.by, "/firmar: ninguna imagen con el logo de SOTEC y el logo sin «by SOTEC»");
  await p.close();
}

/** «Sin proyecto» en el asistente y, si lo pregunta, el formato sugerido. */
async function sinProyecto(p) {
  await clic(p, "Sin proyecto");
  await formatoSugerido(p);
}

async function responder(p, texto) {
  await sleep(60);
  const hecho = await p.evaluate((t) => {
    const b = [...document.querySelectorAll("main form button[type=button]")].find((x) => x.textContent.trim() === t);
    if (b) b.click();
    return !!b;
  }, texto);
  if (!hecho) {
    await p.type("main form input:not([type=file])", texto);
    await p.keyboard.press("Enter");
  }
  await sleep(350);
}

/** Edita un campo de la plantilla en línea (clic en el texto, reemplaza y Enter). */
async function editarCampo(p, etiqueta, valor) {
  await p.evaluate((l) => document.querySelector(`.doc-print [role=button][aria-label="${l}"]`).click(), etiqueta);
  await sleep(150);
  await p.evaluate((l) => {
    const i = document.querySelector(`.doc-print input[aria-label="${l}"]`);
    i.focus();
    i.select();
  }, etiqueta);
  await p.keyboard.type(valor);
  await p.keyboard.press("Enter");
  await sleep(300);
}

/**
 * Pedidos de Magno en campo (técnico desde el celular): firma del cliente en sitio,
 * retirar un envío para corregirlo, cámara o galería y clientes nuevos al directorio.
 */
async function campo(b, errores) {
  console.log("\n— Campo: firma del cliente en sitio, retirar para corregir, galería y clientes nuevos");
  const p = await nuevaPagina(b, errores);
  await p.setViewport({ width: 1440, height: 900 });
  await p.goto(`${BASE}/acceso?modo=demo`, { waitUntil: "networkidle0" });
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: "networkidle0" });
  await clic(p, "Técnico de campo");
  await p.waitForFunction(() => location.pathname.includes("/app/nuevo/reporte"));
  await sleep(800);
  const texto = () => p.evaluate(() => document.body.innerText.replace(/\s+/g, " "));
  const h1 = () => p.evaluate(() => document.querySelector("h1").innerText);
  const estado = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), CLAVE);
  const ir = async (ruta, ms = 600) => {
    await p.goto(BASE + ruta, { waitUntil: "networkidle0" });
    await sleep(ms);
  };
  const codigoActual = () => p.evaluate(() => document.querySelector("h1 .font-mono")?.textContent ?? "");
  const idActual = () => new URL(p.url()).searchParams.get("id");

  /** Diligencia un reporte en el asistente hasta la firma del cliente y lo envía (o lo guarda). */
  async function reporte({ cliente, contacto = "Ing. Daniel Ortega", firmaCliente = false, enviar = true, alFotos }) {
    await ir("/app/nuevo/reporte", 800);
    await responder(p, cliente);
    await sinProyecto(p);
    await clic(p, "Correctivo");
    await clic(p, String(new Date().getFullYear()));
    await clic(p, "08:00");
    await clic(p, "10:00");
    await responder(p, contacto);
    await clic(p, "Reparación fibra óptica");
    await clic(p, "Continuar sin equipos");
    await clic(p, "Redactar borrador");
    await clic(p, "Enviar", "form button");
    await clic(p, "Programar mantenimiento");
    if (alFotos) await alFotos();
    else await clic(p, "Continuar sin fotos");
    await clic(p, "Continuar sin anexar");
    await clic(p, "Andrés Camacho Ruiz");
    await clic(p, "Firmar ahora");
    await firmar(p);
    await clic(p, "Continuar");
    let nombreFirma = null;
    if (firmaCliente) {
      await clic(p, "El cliente firma ahora");
      ok((await p.evaluate(() => document.querySelector("[role=dialog]")?.innerText ?? "")).includes("recibido a satisfacción"), "el pad dice «Firma del cliente · recibido a satisfacción»");
      await firmar(p);
      nombreFirma = await p.evaluate(() => document.querySelector('input[aria-label="Nombre de quien firma"]')?.value ?? "");
      await clic(p, "Continuar");
    } else {
      await clic(p, "El cliente firma después");
    }
    await clic(p, enviar ? "Enviar a revisión" : "Guardar borrador");
    await p.waitForFunction(() => location.pathname.includes("/app/documentos/ver"), { timeout: 15000 });
    await sleep(600);
    return nombreFirma;
  }

  // 1. Cámara o galería: dos botones; la galería sin «capture» (en el celular ofrece la fototeca)
  const ilegible = path.join(os.tmpdir(), "fd-foto-ilegible.heic");
  fs.writeFileSync(ilegible, "esto no es una imagen");
  let botones = null;
  const nombreFirma = await reporte({
    cliente: "Ladrillera Arcillas del Caribe",
    firmaCliente: true,
    alFotos: async () => {
      botones = await p.evaluate(() => {
        const ins = [...document.querySelectorAll("input[type=file]")].filter((i) => i.closest("label")?.textContent.includes("Galería") || i.closest("label")?.textContent.includes("Tomar foto"));
        const cam = ins.find((i) => i.closest("label").textContent.includes("Tomar foto"));
        const gal = ins.find((i) => i.closest("label").textContent.includes("Galería"));
        return { cam: cam?.getAttribute("capture"), galCapture: gal?.hasAttribute("capture"), galMultiple: gal?.multiple, galAccept: gal?.accept, galLabel: gal?.getAttribute("aria-label") };
      });
      const galeria = await p.$('input[aria-label="Elegir de la galería o archivos: fotos del registro fotográfico"]');
      await galeria.uploadFile(ilegible);
      await p.waitForFunction(() => document.body.innerText.includes("No se pudo leer la imagen"), { timeout: 15000 }).catch(() => {});
      ok((await texto()).includes("No se pudo leer la imagen") && (await texto()).includes("HEIC"), "una imagen que no se puede leer (HEIC) muestra un aviso claro en vez de fallar en silencio");
      await galeria.uploadFile(path.join(__dirname, "fixtures/foto.jpg"));
      await p.waitForFunction(() => [...document.querySelectorAll("button")].some((x) => x.textContent.includes("Continuar con 1")), { timeout: 15000 });
      await clic(p, "Continuar con 1");
    },
  });
  ok(botones && botones.cam === "environment" && botones.galCapture === false && botones.galMultiple === true && botones.galAccept === "image/*", `«Tomar foto» abre la cámara y «Galería / archivos» no tiene capture (${JSON.stringify(botones)})`);
  ok(nombreFirma === "Ing. Daniel Ortega", `quien firma se prellena con la persona contactada (${nombreFirma})`);
  const urlFirmado = p.url();
  const codFirmado = await codigoActual();
  let hoja = await p.evaluate(() => document.querySelector(".doc-print").innerText);
  ok((await h1()).includes("En revisión") && hoja.includes("recibido a satisfacción") && hoja.includes("Ing. Daniel Ortega · Ing. sistemas"), `${codFirmado} sale en revisión con la firma del cliente y quien recibe bajo la firma`);

  // 2. La coordinadora lo ve en la bandeja (con la firma en sitio) y al aprobarlo queda cerrado
  await comoUsuario(p, "u-sup");
  await ir("/app/revision");
  ok((await texto()).includes(codFirmado) && (await texto()).includes("Con firma del cliente en sitio"), "la bandeja marca el reporte que trae la firma del cliente en sitio");
  await p.goto(urlFirmado, { waitUntil: "networkidle0" });
  await sleep(600);
  ok((await texto()).includes("al aprobarlo queda cerrado"), "el detalle avisa al revisor que se cierra al aprobar");
  await clic(p, "Aprobar");
  let t = await texto();
  ok((await h1()).includes("Cerrado") && t.includes("Aprobó") && t.includes("Cerrado con la firma del cliente en sitio"), "aprobar un reporte con firma del cliente lo deja cerrado (historial: Aprobó + Cerrado con la firma…)");
  let s = await estado();
  const dFirmado = s.documentos.find((d) => d.codigo === codFirmado);
  ok(s.notificaciones.some((n) => n.para === "u-cli" && n.docId === dFirmado.id && n.texto.includes("firmado en sitio")), "el portal del cliente recibe el reporte firmado en sitio");
  ok(!(await texto()).includes("Pedir firma al cliente"), "un reporte cerrado no ofrece pedir firma por enlace");

  // 3. Sin la firma del cliente: aprobado queda «Aprobado» (portal o enlace como siempre)
  await comoUsuario(p, "u-tec1");
  await reporte({ cliente: "Ladrillera Arcillas del Caribe" });
  const urlSin = p.url();
  const codSin = await codigoActual();
  await comoUsuario(p, "u-sup");
  await p.goto(urlSin, { waitUntil: "networkidle0" });
  await sleep(600);
  await clic(p, "Aprobar");
  ok((await h1()).includes("Aprobado") && (await texto()).includes("Pedir firma al cliente"), `${codSin} sin firma del cliente queda aprobado y se puede pedir la firma por enlace`);
  // Ya aprobado, el técnico no lo retira (solo el rechazo con motivo del revisor lo devuelve)
  await comoUsuario(p, "u-tec1");
  await p.goto(urlSin, { waitUntil: "networkidle0" });
  await sleep(600);
  t = await texto();
  ok(!t.includes("Retirar para corregir") && !t.includes("Editar") && t.includes("Tomar firma del cliente en sitio"), "aprobado: el técnico no lo retira ni lo edita, pero sí puede tomar la firma en sitio");
  await clic(p, "Tomar firma del cliente en sitio");
  await clic(p, "Firmar", "[role=dialog] button");
  await firmar(p);
  t = await texto();
  ok((await h1()).includes("Cerrado") && t.includes("Firma del cliente en sitio"), "la firma en sitio sobre un aprobado lo cierra");

  // 4. Enviado sin la firma: el técnico la toma desde el detalle mientras está en revisión
  await reporte({ cliente: "Ladrillera Arcillas del Caribe" });
  const urlTarde = p.url();
  await clic(p, "Tomar firma del cliente en sitio");
  await p.evaluate(() => {
    const i = document.querySelector("[role=dialog] input");
    i.focus();
  });
  await p.keyboard.down("Control");
  await p.keyboard.press("a");
  await p.keyboard.up("Control");
  await p.keyboard.type("Ing. Carolina Vélez");
  await clic(p, "Firmar", "[role=dialog] button");
  await firmar(p);
  t = await texto();
  ok((await h1()).includes("En revisión") && t.includes("Firma del cliente en sitio") && t.includes("Ing. Carolina Vélez") && !t.includes("Tomar firma del cliente en sitio"), "en revisión, el técnico toma la firma en sitio desde el detalle (historial «Firma del cliente en sitio»)");
  await comoUsuario(p, "u-sup");
  await p.goto(urlTarde, { waitUntil: "networkidle0" });
  await sleep(600);
  await clic(p, "Aprobar");
  ok((await h1()).includes("Cerrado"), "al aprobarlo queda cerrado con esa firma");

  // 5. Retirar para corregir: vuelve a borrador, se edita y se reenvía; el revisor recibe el aviso
  await comoUsuario(p, "u-tec1");
  await reporte({ cliente: "Ladrillera Arcillas del Caribe" });
  const urlRet = p.url();
  const idRet = idActual();
  const codRet = await codigoActual();
  // Doble clic: un solo retiro
  await p.evaluate(() => {
    const b = [...document.querySelectorAll("button")].find((x) => x.textContent.includes("Retirar para corregir"));
    b.click();
    b.click();
  });
  await sleep(600);
  s = await estado();
  let dRet = s.documentos.find((d) => d.id === idRet);
  ok((await h1()).includes("Borrador") && dRet.historial.filter((h) => h.accion === "Retiró el envío para corregir").length === 1, `«Retirar para corregir» devuelve ${codRet} a borrador una sola vez (doble clic)`);
  ok(s.notificaciones.some((n) => n.para === "supervisor" && n.docId === idRet && n.texto.includes("retiró")) && !s.notificaciones.some((n) => n.para === "supervisor" && n.docId === idRet && !n.leida && n.texto.endsWith("a revisión")), "el revisor recibe «retiró … para corregirlo» y desaparece el aviso pendiente de revisión");
  await clic(p, "Editar");
  await p.waitForFunction(() => location.pathname.includes("/app/nuevo/reporte"), { timeout: 15000 });
  await sleep(800);
  await editarCampo(p, "asunto", "Reparación fibra óptica tramo hornos");
  await clic(p, "Enviar a revisión");
  await p.waitForFunction(() => location.pathname.includes("/app/documentos/ver"), { timeout: 15000 });
  await sleep(600);
  s = await estado();
  dRet = s.documentos.find((d) => d.id === idRet);
  ok((await h1()).includes("En revisión") && dRet.datos.asunto === "Reparación fibra óptica tramo hornos", "corregido y reenviado: vuelve a revisión con el cambio");

  // 6. La bandeja del revisor se actualiza sola cuando el autor retira desde otro equipo
  await comoUsuario(p, "u-sup");
  await ir("/app/revision");
  ok((await texto()).includes(codRet), "la bandeja muestra el reporte reenviado");
  const p2 = await nuevaPagina(b, errores);
  await p2.goto(`${BASE}/acceso?modo=demo`, { waitUntil: "networkidle0" });
  // Otra pestaña/equipo deja el reporte retirado (el técnico lo retiró desde su celular)
  await p2.evaluate(
    (k, id) => {
      const st = JSON.parse(localStorage.getItem(k));
      st.documentos = st.documentos.map((d) => (d.id === id ? { ...d, estado: "borrador", historial: [...d.historial, { fecha: "2026-10-27T10:00:00", usuarioId: "u-tec1", accion: "Retiró el envío para corregir" }] } : d));
      st.usuarioId = "u-sup";
      localStorage.setItem(k, JSON.stringify(st));
    },
    CLAVE,
    idRet,
  );
  await sleep(800);
  ok(!(await texto()).includes(codRet), "sin recargar, el reporte retirado sale de la bandeja del revisor");
  // El revisor que lo tenía abierto ve el motivo (gana el retiro) y ya no puede aprobarlo
  await p.goto(urlRet, { waitUntil: "networkidle0" });
  await sleep(600);
  t = await texto();
  ok(t.includes("retiró el envío para corregirlo") && !t.includes("Aprobar"), "el revisor ve que el autor lo retiró y no tiene «Aprobar»");
  await p2.close();

  // 7. Cliente nuevo escrito por el técnico: queda en el directorio y autollena el próximo reporte
  await comoUsuario(p, "u-tec1");
  const antes = (await estado()).clientes.length;
  await reporte({ cliente: "Ferretería El Tornillo", contacto: "Marta Gómez", enviar: false });
  t = await texto();
  ok(t.includes("Guardé «Ferretería El Tornillo» en el directorio de clientes"), "al guardar, avisa «Guardé «Ferretería El Tornillo» en el directorio de clientes»");
  s = await estado();
  const nuevo = s.clientes.find((c) => c.nombre === "Ferretería El Tornillo");
  const dNuevo = s.documentos.find((d) => d.id === idActual());
  ok(s.clientes.length === antes + 1 && nuevo && nuevo.contacto === "Marta Gómez" && dNuevo.clienteId === nuevo.id, "el técnico crea el cliente con lo escrito (contacto) y el reporte queda enlazado");
  // Otra vez con otras mayúsculas, tildes y espacios: no se duplica, autollena y completa lo vacío
  await ir("/app/nuevo/reporte", 800);
  await responder(p, "  ferreteria  el TORNILLO ");
  hoja = await p.evaluate(() => document.querySelector(".doc-print").innerText);
  ok(hoja.includes("Ferretería El Tornillo") && hoja.includes("Marta Gómez"), "escribirlo con otras mayúsculas o sin tildes autollena el cliente del directorio");
  await sinProyecto(p);
  await editarCampo(p, "correo", "compras@eltornillo.example");
  await clic(p, "Guardar borrador");
  await p.waitForFunction(() => location.pathname.includes("/app/documentos/ver"), { timeout: 15000 });
  await sleep(600);
  s = await estado();
  const tornillos = s.clientes.filter((c) => c.nombre.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").includes("ferreteria el tornillo"));
  ok(tornillos.length === 1 && tornillos[0].correo === "compras@eltornillo.example" && tornillos[0].contacto === "Marta Gómez", "sin duplicar: se completó el correo que faltaba y se conservó el contacto");
  ok((await texto()).includes("Completé en el directorio los datos que le faltaban"), "avisa qué datos completó en el directorio");
  // Lo que ya tiene el cliente no se sobrescribe desde un formato
  await ir("/app/nuevo/reporte", 800);
  await responder(p, "Ferretería El Tornillo");
  await sinProyecto(p);
  await editarCampo(p, "correo", "otro@correo.example");
  await clic(p, "Guardar borrador");
  await p.waitForFunction(() => location.pathname.includes("/app/documentos/ver"), { timeout: 15000 });
  await sleep(600);
  s = await estado();
  ok(s.clientes.find((c) => c.nombre === "Ferretería El Tornillo").correo === "compras@eltornillo.example", "un correo distinto en el formato no sobrescribe el del directorio");

  // 8. Un cliente desactivado no se recrea: se ofrece usarlo (las pruebas aceptan el diálogo)
  await p.evaluate((k) => {
    const st = JSON.parse(localStorage.getItem(k));
    st.clientes = st.clientes.map((c) => (c.id === "c-puerto" ? { ...c, activo: false } : c));
    localStorage.setItem(k, JSON.stringify(st));
  }, CLAVE);
  const nClientes = (await estado()).clientes.length;
  await ir("/app/nuevo/reporte", 900);
  await responder(p, "centro logistico bahia");
  ok((await texto()).includes("está desactivado en el directorio"), "escribir un cliente desactivado avisa que existe (no se crea otro)");
  await sinProyecto(p);
  await clic(p, "Guardar borrador");
  await p.waitForFunction(() => location.pathname.includes("/app/documentos/ver"), { timeout: 15000 });
  await sleep(600);
  s = await estado();
  ok(s.clientes.length === nClientes && s.documentos.find((d) => d.id === idActual()).clienteId === "c-puerto", "al aceptar, el documento usa el cliente desactivado sin duplicarlo");

  // 9. El técnico no edita ni elimina clientes; la administración sí los ve en el directorio
  await ir("/app/clientes", 500);
  ok((await texto()).includes("Acceso restringido"), "el técnico no entra al directorio a editar o eliminar clientes");
  await comoUsuario(p, "u-sup");
  await ir("/app/clientes", 500);
  ok((await texto()).includes("Ferretería El Tornillo") && (await texto()).includes("compras@eltornillo.example"), "el cliente creado por el técnico aparece en el directorio de la organización");

  // 10. Retirar o rechazar anula la firma del cliente en sitio (el contenido va a cambiar)
  await comoUsuario(p, "u-tec1");
  await reporte({ cliente: "Ladrillera Arcillas del Caribe", firmaCliente: true });
  const idAnula = idActual();
  const urlAnula = p.url();
  const avisos = [];
  const alDialogo = (d) => avisos.push(d.message());
  p.on("dialog", alDialogo);
  await clic(p, "Retirar para corregir");
  s = await estado();
  let dA = s.documentos.find((d) => d.id === idAnula);
  ok(avisos.some((m) => m.includes("se anula")) && dA.estado === "borrador" && dA.datos.firmaCliente === "" && dA.datos.nombreRecibe === "" && dA.historial.some((h) => h.accion === "Se anuló la firma del cliente (el contenido cambió)"), "retirar avisa y anula la firma del cliente en sitio (y quién recibe)");
  await clic(p, "Enviar a revisión");
  await clic(p, "Tomar firma del cliente en sitio");
  await clic(p, "Firmar", "[role=dialog] button");
  await firmar(p);
  ok((await texto()).includes("cuando se apruebe"), "lo corregido y reenviado se vuelve a firmar en sitio");
  await comoUsuario(p, "u-sup");
  await p.goto(urlAnula, { waitUntil: "networkidle0" });
  await sleep(600);
  await clic(p, "Rechazar");
  ok((await p.evaluate(() => document.querySelector("[role=dialog]").innerText)).includes("se anula"), "el rechazo avisa que se anula la firma del cliente");
  await clic(p, "Falta detallar las recomendaciones", "[role=dialog] button");
  await p.evaluate(() => [...document.querySelectorAll("[role=dialog] button")].find((x) => x.textContent.trim() === "Rechazar").click());
  await sleep(400);
  dA = (await estado()).documentos.find((d) => d.id === idAnula);
  ok(dA.estado === "rechazado" && dA.datos.firmaCliente === "", "rechazar anula la firma del cliente en sitio");
  p.off("dialog", alDialogo);

  // 11. Un nombre que solo se parece se pregunta; si no es el mismo, queda escrito a mano y no se duplica
  await comoUsuario(p, "u-tec1");
  const nAntes = (await estado()).clientes.length;
  await ir("/app/nuevo/reporte", 800);
  await p.evaluate(() => (window.confirm = (m) => ((window.__preguntas = [...(window.__preguntas ?? []), m]), false)));
  await responder(p, "Ferreteria el Tornillo S.A.S.");
  const preguntas = await p.evaluate(() => window.__preguntas ?? []);
  ok(preguntas.some((m) => m.includes("se parece a «Ferretería El Tornillo»")), "«Ferreteria el Tornillo S.A.S.» pregunta si es «Ferretería El Tornillo»");
  ok((await texto()).includes("queda escrito a mano"), "si no es el mismo, el asistente avisa que queda escrito a mano");
  await sinProyecto(p);
  await clic(p, "Guardar borrador");
  await p.waitForFunction(() => location.pathname.includes("/app/documentos/ver"), { timeout: 15000 });
  await sleep(600);
  s = await estado();
  ok(s.clientes.length === nAntes && !s.documentos.find((d) => d.id === idActual()).clienteId, "no se enlaza al cliente parecido ni se crea un duplicado (y no se vuelve a preguntar al guardar)");

  // 12. Cambiar a mano el cliente elegido en el formato quita los datos que ese cliente había llenado
  await ir("/app/nuevo/reporte", 800);
  await clic(p, "Ladrillera Arcillas del Caribe");
  await clic(p, "PRY-001-26");
  await formatoSugerido(p);
  await editarCampo(p, "cliente", "Distribuidora La Ceiba");
  const hojaN = await p.evaluate(() => document.querySelector(".doc-print").innerText);
  ok(!hojaN.includes("sistemas@arcillasdelcaribe.example") && !hojaN.includes("Ing. Daniel Ortega") && !hojaN.includes("Zona Industrial") && !hojaN.includes("PRY-001-26"), "renombrar el cliente quita correo, contacto, dirección y proyecto del anterior");
  ok((await texto()).includes("Quité los datos de «Ladrillera Arcillas del Caribe»"), "avisa qué se quitó del cliente anterior");
  await clic(p, "Guardar borrador");
  await p.waitForFunction(() => location.pathname.includes("/app/documentos/ver"), { timeout: 15000 });
  await sleep(600);
  const ceiba = (await estado()).clientes.find((c) => c.nombre === "Distribuidora La Ceiba");
  ok(ceiba && !ceiba.correo && !ceiba.contacto && !ceiba.direccion, "el cliente nuevo no hereda los datos del anterior");
  await p.close();
}

/**
 * Pedido de Magno: «en el pie de página que salga el NIT y mi celular, centrado en la página».
 * La administración escribe NIT, celular y correo en Configuración; cada formato SOTEC (cotización,
 * requerimiento, reporte, permiso, gasto, EPP) los muestra centrados en la hoja, en la vista previa
 * y en /imprimir, sin cambiar sus páginas; FORTOX, SEVIN y LA CLAY conservan su pie. En la demo,
 * todo pie lleva además «© <año> ControlOne by SOTEC».
 */
async function pie(b, errores) {
  console.log("\n— Pie de página: NIT y celular centrados");
  const p = await nuevaPagina(b, errores);
  await p.evaluateOnNewDocument(() => {
    window.print = () => {};
  });
  await p.setViewport({ width: 1280, height: 900 });
  await p.goto(`${BASE}/acceso?modo=demo`, { waitUntil: "networkidle0" });
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: "networkidle0" });
  await clic(p, "Administrador");
  await p.waitForFunction(() => location.pathname.startsWith("/app"));
  await sleep(600);

  // 1. Configuración: NIT, celular y correo (con el prefijo escrito a mano: no se duplica)
  const escribir = (etiqueta, valor) =>
    p.evaluate(
      (t, v) => {
        const l = [...document.querySelectorAll("main label")].find((x) => x.querySelector("span")?.textContent.trim() === t);
        const i = l?.querySelector("input");
        if (!i) return false;
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(i, v);
        i.dispatchEvent(new Event("input", { bubbles: true }));
        return true;
      },
      etiqueta,
      valor,
    );
  await p.goto(`${BASE}/app/config`, { waitUntil: "networkidle0" });
  await sleep(500);
  ok(await p.evaluate(() => document.querySelector("main").innerText.includes("Salen en el pie de página de los formatos")), "Configuración: «Teléfono / celular» y «Correo» con la ayuda «Salen en el pie de página de los formatos»");
  const puestos = [await escribir("NIT", "NIT 900.123.456-7"), await escribir("Teléfono / celular", "Cel. 301 234 5678"), await escribir("Correo", "contacto@empresa-ficticia.example")];
  ok(puestos.every(Boolean), "Configuración: campos NIT, Teléfono / celular y Correo");
  await clic(p, "Guardar");
  const cfg = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)).config, CLAVE);
  ok(cfg.nit === "NIT 900.123.456-7" && cfg.telefono === "Cel. 301 234 5678" && cfg.correo === "contacto@empresa-ficticia.example", "se guardan en la configuración de la empresa");
  const LINEA = "NIT 900.123.456-7 · Cel. 301 234 5678";

  // Documentos ficticios solo para esta prueba: el reporte en FORTOX y SEVIN, y entregas de EPP (SOTEC y LA CLAY)
  await p.evaluate((k) => {
    const s = JSON.parse(localStorage.getItem(k));
    const rt = s.documentos.find((d) => d.id === "d-rt-0");
    const items = Array.from({ length: 8 }, (_, i) => ({ id: `pe-${i}`, elemento: `Casco de seguridad ${i + 1}`, cantidad: 1, talla: "M", motivo: "Ingreso", fecha: "2026-11-01" }));
    const epp = { ...rt, id: "pie-epp", tipo: "epp", codigo: "EPP-901-26", datos: { fecha: "2026-11-01", trabajador: "Trabajador Ficticio", cedula: "1000000", cargo: "Técnico", obra: "Obra ficticia", items, observaciones: "", firmaRecibe: "", entregaNombre: "Entrega Ficticia", entregaCargo: "SST", firmaEntrega: "" } };
    s.documentos.push({ ...rt, id: "pie-fortox", variante: "fortox" }, { ...rt, id: "pie-sevin", variante: "sevin" }, epp, { ...epp, id: "pie-laclay", variante: "laclay" });
    localStorage.setItem(k, JSON.stringify(s));
  }, CLAVE);

  /** Pie de cada hoja: texto de la línea de contacto, el crédito y la distancia entre su centro y el de la hoja. */
  const medir = () =>
    p.evaluate(() =>
      [...document.querySelectorAll(".doc-print")].map((h) => {
        const hr = h.getBoundingClientRect();
        const centro = (e) => {
          if (!e) return null;
          const r = e.getBoundingClientRect();
          return Math.abs(r.left + r.width / 2 - (hr.left + hr.width / 2));
        };
        const linea = h.querySelector("[data-pie-linea] span");
        const credito = h.querySelector("[data-pie-credito] span");
        return { linea: linea?.textContent ?? "", credito: credito?.textContent ?? "", dLinea: centro(linea), dCredito: centro(credito), texto: h.innerText };
      }),
    );
  const paginas = async () => {
    const pdf = await p.pdf({ format: "letter", printBackground: true });
    return Number((Buffer.from(pdf).toString("latin1").match(/\/Count (\d+)/) || [])[1] || 0);
  };
  const anio = new Date().getFullYear();
  const CREDITO = `© ${anio} ControlOne by SOTEC`;

  // 2. Formatos SOTEC: vista previa (detalle) e /imprimir (pantalla y papel), con sus páginas de siempre
  const sotec = [
    ["d-cot-1", "cotización", 1, true],
    ["d-rq-0", "requerimiento", 1, true],
    ["d-rt-0", "reporte técnico", 1, false],
    ["d-pt-0", "permiso de trabajo", 1, false],
    ["d-lg-0", "legalización de gastos", 2, false],
    ["pie-epp", "entrega de EPP", 1, false],
  ];
  for (const [id, nombre, hojas, conCorreo] of sotec) {
    await p.goto(`${BASE}/app/documentos/ver?id=${id}`, { waitUntil: "networkidle0" });
    await sleep(500);
    const vista = await medir();
    const bien = (m) => m.length > 0 && m.every((x) => x.linea.startsWith(LINEA) && !/NIT NIT|Cel\. Cel\./.test(x.texto) && x.credito === CREDITO && x.dLinea !== null && x.dLinea <= 3 && x.dCredito <= 3);
    ok(bien(vista) && (!conCorreo || vista[0].linea === `${LINEA} · contacto@empresa-ficticia.example · controlone.example`), `${nombre}: vista previa con «${vista[0]?.linea}» centrado en la hoja (desfase ${vista.map((x) => x.dLinea?.toFixed(1)).join("/")} px) y «${CREDITO}»`);
    await p.goto(`${BASE}/imprimir?doc=${id}&auto=0`, { waitUntil: "networkidle0" });
    await p.waitForSelector("[data-impresion-lista]", { timeout: 20000 });
    await sleep(300);
    const imp = await medir();
    await p.emulateMediaType("print");
    const papel = await medir();
    // Sin emulación: p.pdf() usa los estilos de impresión
    await p.emulateMediaType(null);
    ok(bien(imp) && bien(papel), `${nombre}: /imprimir en pantalla y en papel, centrado (desfase en papel ${papel.map((x) => x.dLinea?.toFixed(1)).join("/")} px)`);
    const n = await paginas();
    ok(n === hojas, `${nombre}: imprime en ${hojas} página(s) carta, como antes (${n})`);
  }

  // 3. La cotización en el generador (vista previa del borrador) también trae el pie
  await p.goto(`${BASE}/app/nuevo/cotizacion`, { waitUntil: "networkidle0" });
  await sleep(800);
  await p.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.textContent.trim() === "Formato")?.click());
  await sleep(300);
  const gen = await medir();
  ok(gen.length > 0 && gen[0].linea.startsWith(LINEA) && gen[0].dLinea <= 3 && gen[0].credito === CREDITO, `generador: la vista previa de la cotización trae «${LINEA}» centrado y el crédito`);

  // 4. FORTOX, SEVIN y LA CLAY: su pie sin cambios (sin NIT ni celular de SOTEC); en la demo, el crédito discreto
  const propias = [
    ["pie-fortox", "FORTOX", (t) => t.includes("FORMA: VG-MS-15") && t.includes("PBX")],
    ["pie-sevin", "SEVIN", (t) => t.includes("OR-FO-03")],
    ["pie-laclay", "LA CLAY", (t) => t.includes("NOMBRE COMPLETO") && t.includes("NUMERO DE IDENTIFICACIÓN")],
  ];
  for (const [id, nombre, suPie] of propias) {
    await p.goto(`${BASE}/imprimir?doc=${id}&auto=0`, { waitUntil: "networkidle0" });
    await p.waitForSelector("[data-impresion-lista]", { timeout: 20000 });
    await sleep(300);
    const m = await medir();
    ok(m.length > 0 && suPie(m[0].texto) && m.every((x) => !x.linea && !x.texto.includes("900.123.456-7") && !x.texto.includes("301 234 5678")), `${nombre}: conserva su pie, sin el NIT ni el celular de la configuración`);
    ok(m.every((x) => x.credito === CREDITO), `${nombre}: en la demo lleva «${CREDITO}» al pie`);
    const n = await paginas();
    ok(n === 1, `${nombre}: sigue en una página carta (${n})`);
  }

  // 5. Sin celular configurado no sale «Cel.»
  await p.evaluate((k) => {
    const s = JSON.parse(localStorage.getItem(k));
    s.config.telefono = "";
    localStorage.setItem(k, JSON.stringify(s));
  }, CLAVE);
  await p.goto(`${BASE}/imprimir?doc=d-pt-0&auto=0`, { waitUntil: "networkidle0" });
  await p.waitForSelector("[data-impresion-lista]", { timeout: 20000 });
  await sleep(300);
  const sinCel = await medir();
  ok(sinCel[0]?.linea === "NIT 900.123.456-7" && !sinCel[0].texto.includes("Cel."), `sin celular configurado el pie queda «${sinCel[0]?.linea}» (sin «Cel.»)`);
  await p.close();
}

async function impresion(b, errores) {
  console.log("\n— Impresión y PDF (/imprimir)");
  const p = await nuevaPagina(b, errores);
  // window.print abriría el diálogo: se cuenta en vez de abrirlo
  await p.evaluateOnNewDocument(() => {
    window.__impresiones = 0;
    window.print = () => window.__impresiones++;
  });
  await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await p.goto(`${BASE}/acceso?modo=demo`, { waitUntil: "networkidle0" });
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: "networkidle0" });
  await clic(p, "Administrador");
  await p.waitForFunction(() => location.pathname.startsWith("/app"));
  await sleep(600);
  const hoja = () => p.evaluate(() => [...document.querySelectorAll(".doc-print")].map((h) => h.innerText.replace(/\s+/g, " ")).join(" | "));
  const lista = () => p.waitForSelector("[data-impresion-lista]", { timeout: 20000 });
  const enFlujo = async () => {
    await p.emulateMediaType("print");
    const r = await p.evaluate(() => {
      const malos = [];
      for (const h of document.querySelectorAll(".doc-print"))
        for (let e = h; e; e = e.parentElement) {
          const cs = getComputedStyle(e);
          if (["absolute", "fixed"].includes(cs.position) || cs.overflowX !== "visible" || cs.overflowY !== "visible") malos.push(`${e.tagName}.${e.className}`.slice(0, 80));
        }
      const z = document.querySelector(".doc-zona");
      return { malos, zona: z && getComputedStyle(z).position };
    });
    await p.emulateMediaType("screen");
    return r;
  };

  // 1. Cotización guardada: el botón PDF abre /imprimir con el consecutivo como nombre del archivo
  await p.goto(`${BASE}/app/documentos/ver?id=d-cot-1`, { waitUntil: "networkidle0" });
  await sleep(500);
  const codigo = await p.evaluate(() => document.querySelector("h1 .font-mono").textContent.trim());
  const enDetalle = await hoja();
  await clic(p, "PDF");
  await p.waitForFunction(() => location.pathname.startsWith("/imprimir"));
  await lista();
  await sleep(300);
  ok((await p.title()).startsWith(`FO-COM-01 · ${codigo} · Cotización`), `el título (nombre del PDF) lleva la nomenclatura y el consecutivo ${codigo} (${await p.title()})`);
  const enImpresion = await hoja();
  ok(enImpresion === enDetalle && enImpresion.includes("Ladrillera Arcillas del Caribe") && /Total \$ [\d.]+/.test(enImpresion) && enImpresion.includes("Aceptación del cliente"), "la hoja trae el cliente, los totales y la aceptación, igual que el detalle");
  ok((await p.evaluate(() => window.__impresiones)) === 1, "imprime automáticamente una sola vez");
  ok((await p.evaluate(() => !document.querySelector("aside, nav") && [...document.querySelectorAll("button")].some((x) => x.textContent.includes("Imprimir / Guardar PDF")))), "sin el shell del aplicativo y con «Imprimir / Guardar PDF»");
  const f = await enFlujo();
  ok(f.zona === "static" && f.malos.length === 0, `en papel, ningún contenedor de la hoja es absoluto ni recorta${f.malos.length ? `: ${f.malos.join(", ")}` : ""}`);
  await clic(p, "Volver");
  await p.waitForFunction(() => location.pathname.startsWith("/app/documentos/ver"));
  ok(new URL(p.url()).searchParams.get("id") === "d-cot-1", "«Volver» regresa al detalle");

  // 2. Borrador sin guardar desde el generador: se imprime lo diligenciado
  await p.goto(`${BASE}/app/nuevo/cotizacion`, { waitUntil: "networkidle0" });
  await sleep(800);
  await p.evaluate(() => {
    const s = document.querySelector('section[aria-label="Cliente y proyecto"] select');
    const o = [...s.options].find((x) => x.textContent.includes("Ladrillera Arcillas del Caribe"));
    s.value = o.value;
    s.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await sleep(300);
  await p.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.textContent.trim() === "Formato")?.click());
  await sleep(300);
  await clic(p, "Imprimir / PDF");
  await p.waitForFunction(() => location.pathname.startsWith("/imprimir"));
  await lista();
  await sleep(300);
  const borrador = await hoja();
  ok(new URL(p.url()).searchParams.has("borrador") && borrador.includes("Ladrillera Arcillas del Caribe"), "un borrador sin guardar imprime lo que se diligenció");
  ok((await p.evaluate(() => document.body.innerText)).includes("Borrador sin guardar"), "avisa que el borrador no está guardado");
  ok(/^FO-COM-01 · COT-borrador-\d{4}-\d{2}-\d{2}/.test(await p.title()), "el PDF del borrador se llama FO-COM-01 · COT-borrador-<fecha>");
  const fb = await enFlujo();
  ok(fb.zona === "static" && fb.malos.length === 0, "el borrador también queda en el flujo en papel");
  await clic(p, "Volver");
  await p.waitForFunction(() => location.pathname.startsWith("/app/nuevo/cotizacion"));
  await sleep(800);
  ok((await p.evaluate(() => document.querySelector('section[aria-label="Cliente y proyecto"] select').selectedOptions[0].textContent)).includes("Ladrillera"), "al volver, el generador conserva lo diligenciado");

  // 3. Cuenta de cobro
  await p.goto(`${BASE}/app/cobros/ver?id=cc-1`, { waitUntil: "networkidle0" });
  await sleep(500);
  const cc = await p.evaluate(() => document.querySelector("h1 .font-mono").textContent.trim());
  await clic(p, "PDF");
  await p.waitForFunction(() => location.pathname.startsWith("/imprimir"));
  await lista();
  ok((await p.title()).startsWith(`${cc} · Cuenta de cobro`) && (await hoja()).includes("TOTAL A PAGAR"), `la cuenta de cobro imprime con el título ${cc}`);
  await p.close();
}

async function comercial(b, errores) {
  console.log("\n— Comercial solo para la administración: cotizaciones y cuentas de cobro (técnico y SST no las ven)");
  const p = await nuevaPagina(b, errores);
  await p.setViewport({ width: 1440, height: 900 });
  await p.goto(`${BASE}/acceso?modo=demo`, { waitUntil: "networkidle0" });
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: "networkidle0" });
  await clic(p, "Técnico de campo");
  await p.waitForFunction(() => location.pathname.includes("/app"));
  await sleep(900);
  const texto = () => p.evaluate(() => document.body.innerText.replace(/\s+/g, " "));
  const principal = () => p.evaluate(() => document.querySelector("main").innerText.replace(/\s+/g, " "));
  const ir = async (r, ms = 500) => {
    await p.goto(`${BASE}${r}`, { waitUntil: "networkidle0" });
    await sleep(ms);
  };
  const dirFotos = process.env.CAPTURAS || "";
  const foto = async (n) => {
    if (dirFotos) await p.screenshot({ path: path.join(dirFotos, `${n}.png`), fullPage: true });
  };

  // Avisos comerciales dirigidos a su rol (p. ej. de otra pestaña): el técnico y SST no los ven
  await p.evaluate((k) => {
    const st = JSON.parse(localStorage.getItem(k));
    const n = (id, para, texto, extra) => ({ id, para, texto, fecha: "2026-10-21T08:00:00", leida: false, ...extra });
    st.notificaciones.unshift(
      n("n-prueba-1", "supervisor", "Prueba: cotización COT-002-26 por revisar", { docId: "d-cot-1" }),
      n("n-prueba-2", "tecnico", "Prueba: cotización COT-003-26", { docId: "d-cot-2" }),
      n("n-prueba-3", "supervisor", "Prueba: cuenta de cobro CC-002-26", { cuentaId: "cc-2" }),
    );
    localStorage.setItem(k, JSON.stringify(st));
  }, CLAVE);

  // 1. El técnico y el Coordinador SST: nada comercial en menús, tablero, listados, proyectos, avisos ni por URL
  for (const [uid, quien] of [["u-tec1", "el técnico"], ["u-sup", "SST"]]) {
    await comoUsuario(p, uid);
    await ir("/app", 800);
    const menu = await p.evaluate(() => [...document.querySelectorAll("aside a")].map((a) => a.getAttribute("href")));
    ok(!menu.some((h) => h.includes("/app/nuevo/cotizacion") || h.startsWith("/app/cobros")) && menu.includes("/app/nuevo/gasto"), `${quien}: sin «Nueva cotización» ni «Cuentas de cobro» en el menú (sí legaliza gastos)`);
    const tablero = await principal();
    ok(!/Cartera por cobrar|Cobrado|Cotizaci/.test(tablero) && !(await p.evaluate(() => [...document.querySelectorAll("main a")].some((a) => a.getAttribute("href") === "/app/nuevo/cotizacion"))), `${quien}: el tablero no muestra cotizaciones, cartera ni cobrado`);
    await foto(`${uid}-tablero`);
    await p.click('header button[aria-label="Notificaciones"]');
    await sleep(300);
    ok(!/cotizaci|cuenta de cobro/i.test(await p.evaluate(() => document.querySelector("header").innerText)), `${quien}: ningún aviso de cotizaciones o cuentas de cobro`);
    await p.keyboard.press("Escape");
    for (const r of ["/app/nuevo/cotizacion", "/app/nuevo/cotizacion?id=d-cot-2", "/app/nuevo/cotizacion?proyecto=p-1", "/app/cobros", "/app/cobros/nueva", "/app/cobros/ver?id=cc-2", "/app/cobros/nueva?proyecto=p-1&cliente=c-clay"]) {
      await ir(r, 400);
      ok((await principal()).includes("Acceso restringido"), `${quien}: ${r} muestra «Acceso restringido»`);
      if (r === "/app/nuevo/cotizacion") await foto(`${uid}-url-cotizacion`);
    }
    for (const id of ["d-cot-0", "d-cot-1", "d-cot-2"]) {
      await ir(`/app/documentos/ver?id=${id}`, 400);
      ok((await principal()).includes("no disponible"), `${quien}: la cotización ${id} por URL no está disponible`);
    }
    await ir("/app/documentos");
    const docs = await principal();
    ok(!docs.includes("COT-") && !docs.includes("Cotizaciones") && docs.includes("RT-"), `${quien}: Documentos sin cotizaciones (sí reportes)`);
    await ir("/app/documentos?q=COT-0");
    ok((await p.evaluate(() => document.querySelectorAll("tbody tr").length)) === 0, `${quien}: buscar «COT-0» no encuentra nada`);
    await ir("/app/proyectos");
    const lista = await principal();
    ok(!/Cotizado|Cobrado|cotizaci|cuentas? de cobro/i.test(lista), `${quien}: la lista de proyectos no muestra cotizado, cobrado ni cotizaciones`);
    await ir("/app/proyectos/ver?id=p-1");
    const pestanas = await p.evaluate(() => [...document.querySelectorAll("[role=tab]")].map((t) => t.textContent));
    const det = await principal();
    ok(!pestanas.some((t) => /Cotizaciones|Cuentas de cobro/.test(t)) && pestanas.some((t) => t.startsWith("Reportes")), `${quien}: el proyecto no tiene pestañas de cotizaciones ni cuentas de cobro`);
    ok(!/Cotizado|Cobrado|Facturado|COT-|CC-0/.test(det) && !(await p.evaluate(() => [...document.querySelectorAll("main a")].some((a) => /nuevo\/cotizacion|cobros\/nueva/.test(a.getAttribute("href") || "")))), `${quien}: el proyecto no muestra totales comerciales ni «Nueva cotización» / «Cuenta de cobro»`);
    await foto(`${uid}-proyecto`);
    // Un reporte ya cobrado (RT de cc-2) y uno aprobado sin cobrar: sin banner ni botón de cobro
    for (const id of ["d-rt-3", "d-rt-2"]) {
      await ir(`/app/documentos/ver?id=${id}`, 400);
      const t = await principal();
      if (!t.includes("no disponible")) ok(!t.includes("ya se cobró") && !t.includes("Crear cuenta de cobro"), `${quien}: el reporte ${id} no muestra «ya se cobró» ni «Crear cuenta de cobro»`);
    }
    if (uid === "u-sup") {
      await ir("/app/revision");
      ok(!(await principal()).includes("COT-"), "SST: la bandeja de revisión no trae cotizaciones");
    }
    // Celular: la hoja «Nuevo» no ofrece cotización ni cuenta de cobro
    await p.setViewport({ width: 390, height: 844, isMobile: true });
    await ir("/app");
    await p.evaluate(() => [...document.querySelectorAll("nav button")].find((x) => x.textContent.includes("Nuevo")).click());
    await sleep(300);
    const hoja = await p.evaluate(() => [...document.querySelectorAll('[aria-label="Nuevo documento"] a')].map((a) => a.textContent.trim()));
    ok(hoja.some((x) => x.startsWith("Legalización de gastos")) && !hoja.some((x) => x.startsWith("Cotización") || x.startsWith("Cuenta de cobro")), `${quien}: la hoja «Nuevo» del celular no ofrece cotización ni cuenta de cobro`);
    await foto(`${uid}-nuevo-celular`);
    await p.keyboard.press("Escape");
    await p.setViewport({ width: 1440, height: 900 });
  }

  // 2. La administración: crea la cotización y la aprueba y envía en un solo paso (sin revisor aparte)
  // Cambio de rol por el menú de perfil, como el usuario: escribir el almacenamiento con la app abierta
  // compite con el guardado de la propia app y en producción a veces gana la app
  await ir("/app", 600);
  await p.click('header button[aria-haspopup="menu"]');
  await sleep(300);
  await p.evaluate(() => [...document.querySelectorAll("[role=menuitem]")].find((x) => x.textContent.includes("Administrador")).click());
  await p.waitForFunction(() => document.querySelector('header button[aria-haspopup="menu"]')?.innerText.includes("Administrador"), { timeout: 15000 });
  await ir("/app", 800);
  const menuAdm = await p.evaluate(() => [...document.querySelectorAll("aside a")].map((a) => a.getAttribute("href")));
  ok(menuAdm.includes("/app/nuevo/cotizacion") && menuAdm.includes("/app/cobros"), "la administración ve «Nueva cotización» y «Cuentas de cobro»");
  ok(/Cartera por cobrar/.test(await principal()), "la administración ve la cartera y lo cobrado en el tablero");
  await foto("u-adm-tablero");
  await ir("/app/nuevo/cotizacion?proyecto=p-1", 900);
  await clic(p, "Ladrillera Arcillas del Caribe");
  await clic(p, "PRY-001-26");
  await formatoSugerido(p);
  await clic(p, "Instalación de cámaras IP");
  await clic(p, "Instalación de cámara IP");
  await clic(p, "Continuar con 1");
  await clic(p, "Omitir");
  await clic(p, String(new Date(Date.now() + 15 * 864e5).getFullYear())); // vencimiento sugerido: hoy + 15 días (en diciembre cae en el año siguiente)
  await clic(p, "Contado contra entrega");
  await clic(p, "Inmediato");
  await clic(p, "12 meses");
  await clic(p, "Omitir");
  await clic(p, "Continuar sin anexar");
  await clic(p, "Ver resumen");
  ok(!(await p.evaluate(() => [...document.querySelectorAll("button")].some((x) => x.textContent.includes("Enviar a revisión")))), "la cotización no se «envía a revisión»");
  await clic(p, "Aprobar y enviar al cliente");
  await p.waitForFunction(() => location.pathname.includes("/app/documentos/ver"), { timeout: 15000 });
  await sleep(600);
  const urlCot = p.url();
  const h1 = await p.evaluate(() => document.querySelector("h1").innerText);
  ok(h1.includes("COT-004-26") && h1.includes("Aprobada") && (await texto()).includes("Aprobó y envió al cliente"), "la administración aprueba y envía la cotización COT-004-26 en un paso");
  await foto("u-adm-cotizacion");
  await ir("/app/proyectos/ver?id=p-1");
  const pestAdm = await p.evaluate(() => [...document.querySelectorAll("[role=tab]")].map((t) => t.textContent));
  ok(pestAdm.some((t) => t.startsWith("Cotizaciones")) && pestAdm.some((t) => t.startsWith("Cuentas de cobro")) && (await principal()).includes("Cotizado"), "la administración ve en el proyecto cotizaciones, cuentas de cobro y lo cotizado");
  await foto("u-adm-proyecto");
  // SST no la ve aunque tenga el enlace
  await comoUsuario(p, "u-sup");
  await p.goto(urlCot, { waitUntil: "networkidle0" });
  await sleep(400);
  ok((await principal()).includes("no disponible"), "SST no abre la cotización nueva por su enlace");

  // 3. El cliente: le llega a su portal, la acepta y la firma
  await comoUsuario(p, "u-cli");
  await ir("/app", 600);
  await p.click('header button[aria-label="Notificaciones"]');
  await sleep(300);
  ok((await p.evaluate(() => document.querySelector("header").innerText)).includes("COT-004-26"), "el cliente recibe el aviso de la cotización COT-004-26");
  await p.keyboard.press("Escape");
  await p.goto(urlCot, { waitUntil: "networkidle0" });
  await sleep(600);
  await clic(p, "Aceptar y firmar");
  await firmar(p);
  ok((await p.evaluate(() => document.querySelector("h1").innerText)).includes("Aceptada"), "el cliente acepta la cotización con su firma");
  await ir("/app/documentos");
  const docsCli = await principal();
  ok(docsCli.includes("COT-004-26") && docsCli.includes("COT-002-26") && !docsCli.includes("COT-003-26"), "el cliente ve sus cotizaciones aprobadas o aceptadas (no los borradores)");

  // 4. La administración crea y emite una cuenta de cobro desde un reporte; el cliente la ve
  await comoUsuario(p, "u-adm");
  await ir("/app/documentos/ver?id=d-rt-2", 500);
  await clic(p, "Crear cuenta de cobro");
  await p.waitForFunction(() => location.pathname.includes("/app/cobros/nueva"));
  await sleep(600);
  await p.type('input[aria-label="Valor unitario"]', "950000");
  await clic(p, "Emitir");
  await p.waitForFunction(() => location.pathname.includes("/app/cobros/ver"), { timeout: 15000 });
  await sleep(600);
  const cc = await p.evaluate(() => document.querySelector("h1 .font-mono, h1").textContent.match(/CC-\d+-\d+/)?.[0] ?? "");
  ok(cc.startsWith("CC-") && (await texto()).includes("Emitida"), `la administración emite la cuenta de cobro ${cc}`);
  await ir("/app/documentos/ver?id=d-rt-2", 400);
  ok((await principal()).includes("ya se cobró en la cuenta de cobro"), "la administración ve el reporte enlazado a su cuenta");
  // SST ve el reporte, pero no el enlace a la cuenta
  await comoUsuario(p, "u-sup");
  await ir("/app/documentos/ver?id=d-rt-2", 400);
  const rSst = await principal();
  ok(rSst.includes("RT-004-26") && !rSst.includes("ya se cobró") && !rSst.includes(cc), "SST ve el reporte cobrado sin «ya se cobró en CC-…»");
  // El cliente del reporte (Horizonte Azul) ve su cuenta emitida
  await comoUsuario(p, "u-cli");
  await ir("/app", 500);
  await p.click('header button[aria-haspopup="menu"]');
  await sleep(300);
  await p.select("header select", "c-tango");
  await sleep(900);
  await ir("/app/cobros", 500);
  ok((await principal()).includes(cc), `el cliente ve su cuenta emitida ${cc}`);
  await p.close();
}

/**
 * Variantes de formato (pedido de Magno): el reporte de un proyecto «Servicios Fortox» sale
 * en el formato de FORTOX (vista previa, guardado, detalle e /imprimir); uno de SOTEC sale
 * como SOTEC; cambiar el proyecto cambia la vista previa; cambiar después el tipo del proyecto
 * no cambia lo guardado; el cliente con «Formato por defecto» lo usa sin proyecto.
 * Capturas en VARIANTES_CAPTURAS (carpeta) si se define.
 */
async function variantes(b, errores) {
  console.log("\n— Variantes de formato (Servicios Vigía)");
  const p = await nuevaPagina(b, errores);
  await p.evaluateOnNewDocument(() => {
    window.__impresiones = 0;
    window.print = () => window.__impresiones++;
  });
  await p.setViewport({ width: 1440, height: 900 });
  await p.goto(`${BASE}/acceso?modo=demo`, { waitUntil: "networkidle0" });
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: "networkidle0" });
  const capturas = process.env.VARIANTES_CAPTURAS;
  const foto = async (nombre) => capturas && p.screenshot({ path: path.join(capturas, `${nombre}.png`), fullPage: false });
  const hoja = () => p.evaluate(() => [...document.querySelectorAll(".doc-print")].map((h) => h.innerText.replace(/\s+/g, " ")).join(" | "));
  const chip = () => p.evaluate(() => document.querySelector("[data-chip-variante]")?.textContent.trim() ?? "");
  const vista = () =>
    p.evaluate(() => {
      const h = document.querySelector(".doc-print .hdr");
      return { logo: Boolean(document.querySelector(".doc-print[data-hoja=fortox]")), fondo: h ? getComputedStyle(h).backgroundColor : "" };
    });
  const elegirEnFormulario = (indice, texto) =>
    p.evaluate(
      (i, t) => {
        const s = document.querySelectorAll('section[aria-label="Cliente y proyecto"] select')[i];
        const o = [...s.options].find((x) => x.textContent.includes(t));
        s.value = o.value;
        s.dispatchEvent(new Event("change", { bubbles: true }));
      },
      indice,
      texto,
    );
  const verde = "rgb(146, 208, 80)";

  // 1. El técnico elige en el asistente el cliente y el proyecto «Servicios Fortox»
  await clic(p, "Técnico de campo");
  await p.waitForFunction(() => location.pathname.includes("/app/nuevo/reporte"));
  await sleep(800);
  ok((await chip()) === "Formato: Servicios SOTEC", "el generador arranca con «Formato: Servicios SOTEC»");
  await clic(p, "Centro Comercial Mirador de la Bahía");
  await clic(p, "PRY-012-25");
  await sleep(300);
  let h = await hoja();
  let v = await vista();
  ok((await chip()).startsWith("Formato: Servicios Vigía"), "al elegir el proyecto Servicios Vigía el chip dice «Formato: Servicios Vigía»");
  ok(v.logo && h.includes("REPORTE DE MANTENIMIENTO DE SEGURIDAD ELECTRÓNICA") && h.includes("Nit. 900.555.010-1") && h.includes("I. INFORMACIÓN GENERAL") && !h.includes("FO-GSST-22"), "la vista previa sale en la hoja de FORTOX (logo, título, NIT, secciones)");
  ok(v.fondo && v.fondo !== verde, "las franjas del formato cambian de color (no el verde de SOTEC)");
  ok(h.includes("FORMA: VG-MS-15") && h.includes("Coordinador de Tecnologia") && !h.includes("propiedad de SOTEC"), "el pie es el de FORTOX (FORMA 7PA/F1-15) con el visto bueno de Fortox");
  // Casilla de tipo de mantenimiento y campos propios de Fortox
  await p.evaluate(() => [...document.querySelectorAll(".doc-print[data-hoja=fortox] button")].find((b) => b.textContent.trim().startsWith("Correctivo")).click());
  await sleep(200);
  ok(await p.evaluate(() => [...document.querySelectorAll(".doc-print[data-hoja=fortox] button[aria-pressed=true]")].map((b) => b.textContent.trim()).join() === "CorrectivoX"), "la casilla «Correctivo» queda marcada con X");
  ok((await p.evaluate(() => document.body.innerText)).includes("Formato: Servicios Vigía. El reporte técnico sale con el encabezado de VIGÍA"), "el asistente avisa el cambio de formato");
  await foto("generador-fortox-escritorio");

  // 2. Cambiar el proyecto en el formulario cambia la vista previa (y volver a elegirlo, también)
  await elegirEnFormulario(1, "Sin proyecto");
  await sleep(300);
  h = await hoja();
  ok((await chip()) === "Formato: Servicios SOTEC" && h.includes("FO-GSST-22") && !(await vista()).logo, "sin proyecto (cliente sin formato propio) vuelve al formato de SOTEC");
  await elegirEnFormulario(1, "PRY-012-25");
  await sleep(300);
  ok((await chip()).startsWith("Formato: Servicios Vigía") && (await vista()).logo, "al elegir de nuevo el proyecto en «Proyecto u obra» vuelve el formato de FORTOX");

  // 2b. Selector «Formato» del formulario: lo elegido manda (el técnico no crea proyectos)
  await elegirEnFormulario(1, "Sin proyecto");
  await sleep(300);
  await p.select('select[aria-label="Formato del documento"]', "fortox");
  await sleep(300);
  ok((await chip()).startsWith("Formato: Servicios Vigía") && (await vista()).logo, "sin proyecto, el selector «Formato» cambia a FORTOX");
  await p.select('select[aria-label="Formato del documento"]', "sevin");
  await sleep(300);
  ok((await chip()).startsWith("Formato: Servicios Órbita") && !(await vista()).logo, "el selector «Formato» cambia a SEVIN");
  await p.select('select[aria-label="Formato del documento"]', "sotec");
  await sleep(300);
  ok((await chip()) === "Formato: Servicios SOTEC", "el selector «Formato» vuelve a SOTEC");
  await elegirEnFormulario(1, "PRY-012-25");
  await sleep(300);
  ok((await chip()).startsWith("Formato: Servicios Vigía"), "al elegir de nuevo el proyecto, manda su tipo (FORTOX)");

  // 3. Guardar: el detalle y el PDF salen en FORTOX y el documento guarda su variante
  await clic(p, "Guardar borrador");
  await p.waitForFunction(() => location.pathname.includes("/app/documentos/ver"));
  await sleep(600);
  const idFortox = new URL(p.url()).searchParams.get("id");
  const guardado = await p.evaluate((k, id) => JSON.parse(localStorage.getItem(k)).documentos.find((d) => d.id === id), CLAVE, idFortox);
  ok(guardado && guardado.variante === "fortox" && /^RT-\d{3}-\d{2}$/.test(guardado.codigo), `el documento guarda la variante «fortox» y sigue la serie RT (${guardado && guardado.codigo})`);
  h = await hoja();
  ok((await vista()).logo && h.includes("FORMA: VG-MS-15") && (await chip()).startsWith("Formato: Servicios Vigía"), "el detalle muestra el formato de FORTOX y su chip");
  await foto("detalle-fortox-escritorio");
  await p.goto(`${BASE}/imprimir?doc=${idFortox}&volver=/app/documentos`, { waitUntil: "networkidle0" });
  await p.waitForSelector("[data-impresion-lista]", { timeout: 20000 });
  await sleep(300);
  h = await hoja();
  ok(/^\S+ · /.test(await p.title()) && (await p.title()).includes(` · ${guardado.codigo} · Reporte técnico`), `el PDF se llama con la nomenclatura y el consecutivo (${await p.title()})`);
  ok((await vista()).logo && h.includes("REPORTE DE MANTENIMIENTO DE SEGURIDAD ELECTRÓNICA") && h.includes("FORMA: VG-MS-15"), "/imprimir sale con el formato de FORTOX");
  await foto("imprimir-fortox");
  ok(await p.evaluate(() => ![...document.querySelectorAll(".doc-print, .doc-print *")].some((e) => getComputedStyle(e).backgroundImage.includes("gradient"))), "la hoja de FORTOX no usa degradados (el «cuadro negro» al imprimir)");
  if (capturas) {
    await p.emulateMediaType("print");
    await p.pdf({ path: path.join(capturas, "imprimir-fortox.pdf"), format: "letter", printBackground: true });
    await p.emulateMediaType(null);
  }

  // 4. Un proyecto de SOTEC sale como SOTEC
  await p.goto(`${BASE}/app/documentos`, { waitUntil: "networkidle0" });
  await p.evaluate(() => localStorage.removeItem("fd-generador-reporte-u-tec1"));
  await p.goto(`${BASE}/app/nuevo/reporte`, { waitUntil: "networkidle0" });
  await sleep(800);
  await clic(p, "Ladrillera Arcillas del Caribe");
  await clic(p, "PRY-001-26");
  await sleep(300);
  h = await hoja();
  v = await vista();
  ok((await chip()) === "Formato: Servicios SOTEC" && h.includes("FO-GSST-22") && !v.logo && v.fondo === verde, "un proyecto de SOTEC sale con el formato de SOTEC");
  // Cambiar a un proyecto Fortox desde el formulario (cambia el cliente también)
  await elegirEnFormulario(0, "Centro Comercial Mirador");
  await sleep(200);
  await elegirEnFormulario(1, "PRY-012-25");
  await sleep(300);
  ok((await chip()).startsWith("Formato: Servicios Vigía") && (await vista()).logo, "cambiar a un proyecto Servicios Vigía cambia la vista previa");
  await p.evaluate(() => localStorage.removeItem("fd-generador-reporte-u-tec1"));

  // 5. La administración cambia el tipo del proyecto: lo ya guardado no cambia
  await comoUsuario(p, "u-adm");
  await p.goto(`${BASE}/app/proyectos/editar?id=p-12`, { waitUntil: "networkidle0" });
  await sleep(600);
  ok(await p.evaluate(() => document.querySelector('select[aria-label="Tipo de proyecto"]').value === "Servicios Vigía"), "el formulario del proyecto muestra su tipo «Servicios Vigía»");
  await p.select('select[aria-label="Tipo de proyecto"]', "Servicios SOTEC");
  await clic(p, "Guardar proyecto");
  await p.waitForFunction(() => location.pathname.includes("/app/proyectos/ver"));
  await sleep(400);
  await p.goto(`${BASE}/app/documentos/ver?id=${idFortox}`, { waitUntil: "networkidle0" });
  await sleep(500);
  ok((await vista()).logo && (await hoja()).includes("FORMA: VG-MS-15"), "cambiar el tipo del proyecto no cambia el formato de un reporte ya guardado");
  // Se deja como estaba
  await p.goto(`${BASE}/app/proyectos/editar?id=p-12`, { waitUntil: "networkidle0" });
  await sleep(500);
  await p.select('select[aria-label="Tipo de proyecto"]', "Servicios Vigía");
  await clic(p, "Guardar proyecto");
  await p.waitForFunction(() => location.pathname.includes("/app/proyectos/ver"));

  // 6. Configuración: la lista de tipos se puede ampliar y sale en el formulario del proyecto
  await p.goto(`${BASE}/app/config`, { waitUntil: "networkidle0" });
  await sleep(500);
  await p.type('input[placeholder="Servicios para otra empresa"]', "Servicios Vigía nocturnos");
  await p.select('select[aria-label="Formato del nuevo tipo"]', "fortox");
  await clic(p, "Agregar tipo");
  await sleep(300);
  const tipos = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)).config.tiposProyecto, CLAVE);
  ok(Array.isArray(tipos) && tipos.some((t) => t.nombre === "Servicios Vigía nocturnos" && t.variante === "fortox"), "Configuración agrega un tipo de proyecto con su formato");
  await p.goto(`${BASE}/app/proyectos/editar`, { waitUntil: "networkidle0" });
  await sleep(500);
  ok(await p.evaluate(() => [...document.querySelector('select[aria-label="Tipo de proyecto"]').options].some((o) => o.value === "Servicios Vigía nocturnos")), "el tipo nuevo se puede elegir en el proyecto");

  // 7. Cliente con «Formato por defecto» FORTOX: sin proyecto, el reporte sale en FORTOX
  await p.goto(`${BASE}/app/clientes`, { waitUntil: "networkidle0" });
  await sleep(500);
  await clic(p, "Conjunto Residencial Los Robles");
  await p.select('select[aria-label="Formato por defecto"]', "fortox");
  await clic(p, "Guardar", "form button[type=submit]");
  await sleep(300);
  ok((await p.evaluate((k) => JSON.parse(localStorage.getItem(k)).clientes.find((c) => c.id === "c-conj").variante, CLAVE)) === "fortox", "el cliente guarda su formato por defecto");
  await comoUsuario(p, "u-tec1");
  await p.goto(`${BASE}/app/nuevo/reporte`, { waitUntil: "networkidle0" });
  await sleep(800);
  await clic(p, "Conjunto Residencial Los Robles");
  ok((await chip()).startsWith("Formato: Servicios Vigía") && (await vista()).logo, "al elegir el cliente con formato FORTOX (sin proyecto) sale el formato de FORTOX");
  await clic(p, "Sin proyecto");
  await sleep(300);
  const opcionesFormato = () => p.evaluate(() => [...document.querySelectorAll("main button")].filter((b) => !b.closest(".doc-print")).map((b) => b.textContent.trim()).filter((t) => t.startsWith("Servicios ")));
  ok(JSON.stringify(await opcionesFormato()) === JSON.stringify(["Servicios Vigía", "Servicios SOTEC", "Servicios Órbita"]), `el asistente pregunta el formato con botones, el sugerido primero (${await opcionesFormato()})`);
  ok((await p.evaluate(() => document.body.innerText)).includes("¿Con qué formato sale el reporte técnico?"), "el asistente pregunta «¿Con qué formato sale el reporte técnico?»");
  await clic(p, "Servicios Vigía");
  await sleep(300);
  ok((await chip()).startsWith("Formato: Servicios Vigía") && (await vista()).logo, "en el asistente, «Servicios Vigía» deja el formato de FORTOX");
  // Proyecto antiguo sin tipo: manda el formato del cliente
  await elegirEnFormulario(1, "PRY-004-26");
  await sleep(300);
  ok((await chip()).startsWith("Formato: Servicios Vigía"), "un proyecto antiguo sin tipo usa el formato del cliente");
  await p.evaluate(() => localStorage.removeItem("fd-generador-reporte-u-tec1"));

  // 7b. El caso de Magno: técnico, cliente escrito en el chat sin proyectos, «Sin proyecto · Servicios Fortox»,
  // guardar: el documento queda en FORTOX sin proyecto y así sale en /imprimir
  await p.evaluate(() => localStorage.removeItem("fd-generador-reporte-u-tec1"));
  await p.goto(`${BASE}/app/nuevo/reporte`, { waitUntil: "networkidle0" });
  await sleep(800);
  await responder(p, "Oficina Faro Andino Sur");
  await sleep(300);
  ok((await chip()) === "Formato: Servicios SOTEC", "cliente nuevo sin formato propio: arranca en SOTEC");
  await clic(p, "Sin proyecto");
  await sleep(300);
  await clic(p, "Servicios Vigía");
  await sleep(300);
  ok((await chip()).startsWith("Formato: Servicios Vigía") && (await vista()).logo, "el técnico cambia a FORTOX sin crear proyecto (cliente escrito en el chat)");
  await clic(p, "Guardar borrador");
  await p.waitForFunction(() => location.pathname.includes("/app/documentos/ver"));
  await sleep(600);
  const idSin = new URL(p.url()).searchParams.get("id");
  const sinProy = await p.evaluate((k, id) => JSON.parse(localStorage.getItem(k)).documentos.find((d) => d.id === id), CLAVE, idSin);
  ok(sinProy && sinProy.variante === "fortox" && !sinProy.proyectoId, "el reporte sin proyecto se guarda con el formato FORTOX");
  ok((await vista()).logo, "el detalle del reporte sin proyecto sale en FORTOX");
  await p.goto(`${BASE}/imprimir?doc=${idSin}&volver=/app/documentos`, { waitUntil: "networkidle0" });
  await p.waitForSelector("[data-impresion-lista]", { timeout: 20000 });
  ok((await vista()).logo, "/imprimir del reporte sin proyecto sale en FORTOX");
  // Al continuar el borrador, conserva el formato elegido
  await p.goto(`${BASE}/app/documentos/ver?id=${idSin}`, { waitUntil: "networkidle0" });
  await sleep(400);

  // 7c. Cliente «Sevin»: con solo escogerlo (o escribirlo) el reporte sale en el «Informe de servicios» GSE-FO-03
  await p.evaluate(() => localStorage.removeItem("fd-generador-reporte-u-tec1"));
  await p.goto(`${BASE}/app/nuevo/reporte`, { waitUntil: "networkidle0" });
  await sleep(800);
  await responder(p, "Órbita Ltda.");
  await sleep(300);
  const sevin = () => p.evaluate(() => Boolean(document.querySelector(".doc-print[data-hoja=sevin]")));
  h = await hoja();
  ok((await chip()).startsWith("Formato: Servicios Órbita") && (await sevin()), "al escribir el cliente «Sevin Ltda.» el reporte cambia al formato de SEVIN");
  ok(h.includes("INFORME DE SERVICIOS") && h.includes("Código: OR-FO-03") && h.includes("Versión: 03") && h.includes("Actividades realizadas") && h.includes("Sugerencias o acciones correctivas"), "la hoja de SEVIN trae su encabezado y secciones (GSE-FO-03 v03)");
  await p.evaluate(() => [...document.querySelectorAll(".doc-print[data-hoja=sevin] button")].find((b) => b.textContent.trim() === "Mantenimiento preventivo").click());
  await sleep(200);
  ok(await p.evaluate(() => [...document.querySelectorAll(".doc-print[data-hoja=sevin] button[aria-pressed=true]")].map((b) => b.textContent.trim()).join() === "Mantenimiento preventivoX"), "la casilla «Mantenimiento preventivo» queda marcada con X");
  await clic(p, "Sin proyecto");
  await sleep(300);
  ok((await opcionesFormato())[0] === "Servicios Órbita", "con el cliente Sevin, el asistente sugiere primero «Servicios Órbita»");
  await clic(p, "Servicios Órbita");
  await sleep(300);
  await clic(p, "Guardar borrador");
  await p.waitForFunction(() => location.pathname.includes("/app/documentos/ver"));
  await sleep(600);
  const idSevin = new URL(p.url()).searchParams.get("id");
  const docSevin = await p.evaluate((k, id) => JSON.parse(localStorage.getItem(k)).documentos.find((d) => d.id === id), CLAVE, idSevin);
  ok(docSevin && docSevin.variante === "sevin" && docSevin.datos.tipoReporte === "Mantenimiento preventivo", "el reporte se guarda con el formato SEVIN");
  await p.goto(`${BASE}/imprimir?doc=${idSevin}&volver=/app/documentos`, { waitUntil: "networkidle0" });
  await p.waitForSelector("[data-impresion-lista]", { timeout: 20000 });
  ok(await sevin(), "/imprimir sale con el formato de SEVIN");
  // Sin degradados repetidos en las hojas: al imprimir desde el celular salen como un cuadro negro
  ok(await p.evaluate(() => ![...document.querySelectorAll(".doc-print, .doc-print *")].some((e) => getComputedStyle(e).backgroundImage.includes("gradient"))), "ninguna hoja usa degradados (el «cuadro negro» al imprimir)");
  if (capturas) {
    await p.emulateMediaType("print");
    await p.pdf({ path: path.join(capturas, "imprimir-sevin.pdf"), format: "letter", printBackground: true });
    await p.emulateMediaType(null);
  }

  // 7d. Entrega de EPP de Ladrillera La Clay: con solo escribir el cliente sale en su «Matriz Entrega de EPP's»
  // (nombre del cliente; trabajador y cédula de prueba, ficticios)
  await p.evaluate(() => localStorage.removeItem("fd-generador-epp-u-tec1"));
  await p.goto(`${BASE}/app/nuevo/epp`, { waitUntil: "networkidle0" });
  await sleep(800);
  const laclay = () => p.evaluate(() => Boolean(document.querySelector(".doc-print[data-hoja=laclay]")));
  const logosHoja = () => p.evaluate(() => [...document.querySelectorAll(".doc-print img")].map((i) => i.getAttribute("src") || ""));
  ok(!(await laclay()) && (await chip()) === "Formato: Servicios SOTEC", "la entrega de EPP arranca en el formato de SOTEC");
  await responder(p, "Ladrillera Del Norte S.A.S.");
  await sleep(300);
  h = await hoja();
  ok((await chip()).startsWith("Formato: Ladrillera Del Norte") && (await laclay()), "al escribir el cliente «Ladrillera Del Norte S.A.S.» la entrega cambia a la matriz de LA CLAY");
  ok(
    h.includes("Matriz Entrega de EPP's") && h.includes("Sistema Integrado de Gestión") && h.includes("Fecha de Edición") && h.includes("1/02/2026") && /CÓDIGO.*DESCRIPCIÓN.*UND\..*NOMBRE.*CARGO.*PROCESO.*EMISIÓN.*SOLICITADO/i.test(h) && h.includes("NOMBRE COMPLETO:") && h.includes("NUMERO DE IDENTIFICACIÓN:") && !h.includes("COMPROMISO DEL TRABAJADOR"),
    "la matriz de LA CLAY trae su encabezado, columnas y pie de firma",
  );
  let logosLC = await logosHoja();
  ok(logosLC.some((x) => x.includes("controlone-logo")) && !logosLC.some((x) => x.includes("laclay-logo")), "en la demo, la matriz de LA CLAY lleva la marca de la app (no el logo de La Clay)");
  await clic(p, "Sin proyecto");
  await sleep(300);
  const opcionesEpp = await p.evaluate(() => [...document.querySelectorAll("main button")].filter((b) => !b.closest(".doc-print")).map((b) => b.textContent.trim()).filter((t) => t === "Ladrillera Del Norte" || t === "Servicios SOTEC"));
  ok(JSON.stringify(opcionesEpp) === JSON.stringify(["Ladrillera Del Norte", "Servicios SOTEC"]) && (await p.evaluate(() => document.body.innerText)).includes("¿Con qué formato sale la entrega de epp?"), `el asistente pregunta el formato de la entrega, La Clay primero (${opcionesEpp})`);
  await clic(p, "Ladrillera Del Norte");
  await clic(p, "Andrés Camacho Ruiz");
  await responder(p, "1000000009");
  await clic(p, "Ingeniero de campo");
  await clic(p, String(new Date().getFullYear()));
  await clic(p, "Casco de seguridad");
  await clic(p, "Guantes de vaqueta");
  await clic(p, "Continuar con 2");
  await clic(p, "Dotación");
  ok((await p.evaluate(() => document.body.innerText)).includes("¿Proceso o área del trabajador?"), "con LA CLAY el asistente pregunta el proceso (columna PROCESO)");
  await clic(p, "Producción");
  await clic(p, "Firmar ahora");
  await firmar(p);
  await sleep(300);
  h = await hoja();
  ok(!(await p.evaluate(() => document.body.innerText)).includes("Firma de quien entrega (si está presente)"), "la matriz no pide la firma de quien entrega (firma quien aprueba)");
  await clic(p, "Guardar borrador");
  await p.waitForFunction(() => location.pathname.includes("/app/documentos/ver"));
  await sleep(600);
  const idLC = new URL(p.url()).searchParams.get("id");
  const docLC = await p.evaluate((k, id) => JSON.parse(localStorage.getItem(k)).documentos.find((d) => d.id === id), CLAVE, idLC);
  ok(docLC && docLC.tipo === "epp" && docLC.variante === "laclay" && docLC.datos.proceso === "Producción" && /^EPP-\d{3}-\d{2}$/.test(docLC.codigo), `la entrega se guarda con el formato LA CLAY y la serie EPP (${docLC && docLC.codigo})`);
  ok((await laclay()) && (await chip()).startsWith("Formato: Ladrillera Del Norte"), "el detalle muestra la matriz de LA CLAY y su chip");
  await p.goto(`${BASE}/imprimir?doc=${idLC}&volver=/app/documentos`, { waitUntil: "networkidle0" });
  await p.waitForSelector("[data-impresion-lista]", { timeout: 20000 });
  await sleep(300);
  ok(await laclay(), "/imprimir sale con la matriz de LA CLAY");
  const filasLC = await p.evaluate(() => [...document.querySelectorAll(".doc-print[data-hoja=laclay] tbody tr")].map((tr) => [...tr.cells].map((c) => c.innerText.trim()).join("|")));
  ok(
    filasLC.some((f) => /^\|CASCO DE SEGURIDAD\|UNIDAD\|ANDRÉS CAMACHO RUIZ\|INGENIERO DE CAMPO\|PRODUCCIÓN\|\d{1,2}\/\d{2}\/\d{4}\|$/i.test(f)) && filasLC.some((f) => /^\|GUANTES DE VAQUETA\|PAR\|/i.test(f)),
    `cada elemento es una fila de la matriz: código, descripción, unidad, nombre, cargo, proceso, emisión y solicitado (${filasLC.filter((f) => f.replace(/\|/g, "")).slice(-2).join(" / ")})`,
  );
  ok(filasLC.length >= 30, `la matriz trae renglones vacíos hasta llenar la hoja (${filasLC.length} filas)`);
  logosLC = await logosHoja();
  ok(logosLC.some((x) => x.includes("controlone-logo")) && !logosLC.some((x) => x.includes("laclay-logo")), "/imprimir de LA CLAY en la demo: marca de la app");
  ok(await p.evaluate(() => ![...document.querySelectorAll(".doc-print, .doc-print *")].some((e) => getComputedStyle(e).backgroundImage.includes("gradient"))), "la matriz de LA CLAY no usa degradados (el «cuadro negro» al imprimir)");
  await p.setViewport({ width: 816, height: 1056 });
  await p.emulateMediaType("print");
  const altoLC = await p.evaluate(() => [...document.querySelectorAll(".doc-print")].map((x) => Math.round(x.getBoundingClientRect().height)));
  if (capturas) await p.pdf({ path: path.join(capturas, "imprimir-laclay.pdf"), format: "letter", printBackground: true });
  await p.emulateMediaType(null);
  await p.setViewport({ width: 1440, height: 900 });
  ok(altoLC.length === 1 && altoLC[0] <= 1056, `la matriz de LA CLAY sale en una hoja carta (${altoLC.join(", ")} px de 1056)`);
  // El reporte técnico del mismo cliente sigue en SOTEC (La Clay solo cambia la entrega de EPP)
  await p.evaluate(() => localStorage.removeItem("fd-generador-reporte-u-tec1"));
  await p.goto(`${BASE}/app/nuevo/reporte`, { waitUntil: "networkidle0" });
  await sleep(800);
  await responder(p, "Ladrillera Del Norte S.A.S.");
  await sleep(300);
  ok((await chip()) === "Formato: Servicios SOTEC" && !(await laclay()), "el reporte técnico de La Clay sigue en el formato de SOTEC");
  await p.evaluate(() => localStorage.removeItem("fd-generador-reporte-u-tec1"));
  await p.evaluate(() => localStorage.removeItem("fd-generador-epp-u-tec1"));

  // 8. Celular (390): el chip y el encabezado de FORTOX en la pestaña «Formato»
  await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await p.goto(`${BASE}/app/nuevo/reporte?proyecto=p-12`, { waitUntil: "networkidle0" });
  await sleep(900);
  ok((await chip()).startsWith("Formato: Servicios Vigía"), "con ?proyecto= de un proyecto Fortox, el formato ya es FORTOX (celular)");
  const desborde = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(desborde <= 1, `sin desborde horizontal en 390 px (${desborde})`);
  await foto("generador-fortox-390-asistente");
  await p.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.textContent.trim() === "Formato")?.click());
  await sleep(400);
  await foto("generador-fortox-390-formato");
  if (capturas) await (await p.$(".doc-print[data-hoja=fortox]"))?.screenshot({ path: path.join(capturas, "hoja-fortox-390.png") });
  await p.goto(`${BASE}/app/documentos/ver?id=${idFortox}`, { waitUntil: "networkidle0" });
  await sleep(600);
  await foto("detalle-fortox-390");
  await p.evaluate(() => localStorage.removeItem("fd-generador-reporte-u-tec1"));
  await p.close();
}

/**
 * «＋ Agregar otro» en los formularios (mismo almacén que el asistente), letra de 16 px en los
 * campos del celular (iPhone no acerca la pantalla) y nombres de cliente pegados con su NIT.
 * CAPTURAS_LISTAS=/ruta guarda capturas (390 px y escritorio).
 */
/**
 * Entrega de EPP (pedido de Magno): ítem en «Gestión» para el técnico, el Coordinador SST y la
 * administración (no el cliente); el técnico la diligencia en el asistente, la envía, el
 * coordinador la aprueba firmando como quien entrega y /imprimir sale en una hoja carta.
 */
/**
 * Copia de fixtures/foto.jpg con un EXIF mínimo (DateTimeOriginal = `fecha`, «aaaa:mm:dd hh:mm:ss»)
 * o sin EXIF (`fecha` vacía, archivo recién escrito: su fecha es «ahora»). Devuelve la ruta.
 */
function fotoConExif(fecha, nombre) {
  const base = fs.readFileSync(path.join(__dirname, "fixtures/foto.jpg"));
  const destino = path.join(os.tmpdir(), nombre);
  if (!fecha) {
    fs.writeFileSync(destino, base);
    return destino;
  }
  const u16 = (n) => [n >> 8, n & 255];
  const u32 = (n) => [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255];
  const texto = [...fecha].map((c) => c.charCodeAt(0)).concat(0);
  // TIFF big-endian: cabecera (8) + IFD0 con el puntero al IFD EXIF (18) + IFD EXIF con DateTimeOriginal (18) + texto
  const tiff = [0x4d, 0x4d, ...u16(42), ...u32(8), ...u16(1), ...u16(0x8769), ...u16(4), ...u32(1), ...u32(26), ...u32(0), ...u16(1), ...u16(0x9003), ...u16(2), ...u32(texto.length), ...u32(44), ...u32(0), ...texto];
  const app1 = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
  fs.writeFileSync(destino, Buffer.concat([base.subarray(0, 2), Buffer.from([0xff, 0xe1, ...u16(app1.length + 2), ...app1]), base.subarray(2)]));
  return destino;
}

async function epp(b, errores) {
  console.log("\n— Entrega de EPP");
  const p = await nuevaPagina(b, errores);
  await p.evaluateOnNewDocument(() => {
    window.__impresiones = 0;
    window.print = () => window.__impresiones++;
  });
  await p.setViewport({ width: 1440, height: 900 });
  await p.goto(`${BASE}/acceso?modo=demo`, { waitUntil: "networkidle0" });
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: "networkidle0" });
  const menu = () => p.evaluate(() => [...document.querySelectorAll("aside a")].map((a) => [a.getAttribute("href"), a.textContent.trim(), a.closest("div")?.parentElement?.textContent.includes("Gestión")]));
  const enGestion = async () => (await menu()).some(([h, t, g]) => h === "/app/nuevo/epp" && t.includes("Entrega de EPP") && g);
  const hoja = () => p.evaluate(() => [...document.querySelectorAll(".doc-print")].map((h) => h.innerText.replace(/\s+/g, " ")).join(" | "));

  // 1. Técnico: el ítem está en Gestión y lleva al formato
  await clic(p, "Técnico de campo");
  await p.waitForFunction(() => location.pathname.startsWith("/app"));
  await sleep(800);
  ok(await enGestion(), "técnico: «Entrega de EPP» en el menú, grupo Gestión");
  await p.evaluate(() => [...document.querySelectorAll("aside a")].find((a) => a.getAttribute("href") === "/app/nuevo/epp").click());
  await p.waitForFunction(() => location.pathname.includes("/app/nuevo/epp"));
  await sleep(900);
  let h = await hoja();
  ok(h.includes("REGISTRO DE ENTREGA DE ELEMENTOS DE PROTECCIÓN PERSONAL") && h.includes("COMPROMISO DEL TRABAJADOR"), "el formato de entrega de EPP se ve en la vista previa");
  ok(h.includes("Andrés Camacho Ruiz"), "el trabajador se prellena con el usuario");

  // 2. Asistente completo
  await clic(p, "Sede principal");
  await sinProyecto(p);
  await clic(p, "Andrés Camacho Ruiz");
  await responder(p, "1000000009");
  await clic(p, "Ingeniero de campo");
  await clic(p, String(new Date().getFullYear()));
  await clic(p, "Casco de seguridad");
  await clic(p, "Guantes dieléctricos");
  await clic(p, "Botas dieléctricas");
  await clic(p, "Continuar con 3");
  await clic(p, "Ingreso");
  await clic(p, "Omitir");
  await clic(p, "Firmar ahora");
  await firmar(p);
  await clic(p, "Continuar");
  // 2a. Foto del trabajador recibiendo el EPP: desde la galería, con la fecha EXIF de la foto (no se escribe)
  ok((await p.evaluate(() => document.body.innerText)).includes("Foto del trabajador recibiendo el EPP"), "después de la firma el asistente pide la foto del trabajador recibiendo el EPP");
  ok(await p.evaluate(() => [...document.querySelectorAll("main button")].some((x) => !x.closest(".doc-print") && x.textContent.trim() === "Omitir")), "la foto se puede omitir");
  const galeria = await p.$('main input[type=file]:not([capture])[aria-label*="trabajador recibiendo el EPP"]:not(.doc-print *)');
  await galeria.uploadFile(fotoConExif("2026:10:15 08:30:00", "epp-galeria.jpg"));
  await p.waitForFunction(() => document.body.innerText.includes("Firma de quien entrega (si está presente)"), { timeout: 10000 }).catch(() => {});
  const leyenda = () => p.evaluate(() => [...document.querySelectorAll(".doc-print [data-foto-recibe]")].map((f) => (f.querySelector("img") ? "img|" : "") + (f.querySelector("[data-foto-leyenda]")?.textContent.trim() ?? "")).join(" / "));
  let ley = await leyenda();
  ok(ley.startsWith("img|Foto de galería · tomada el 15/10/2026 08:30"), `la foto sale en la vista previa con la fecha EXIF y dice que es de galería (${ley})`);
  // La fecha también queda estampada en la imagen: franja oscura al pie (esquina inferior derecha)
  const franja = await p.evaluate(async () => {
    const img = document.querySelector(".doc-print [data-foto-recibe] img");
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const [r, g, b] = ctx.getImageData(c.width - 3, c.height - 3, 1, 1).data;
    return Math.round(0.299 * r + 0.587 * g + 0.114 * b);
  });
  ok(franja <= 110, `la fecha queda estampada en la imagen (franja oscura al pie, luminancia ${franja})`);
  await clic(p, "Firma al aprobar");
  await sleep(300);
  h = await hoja();
  ok(h.includes("Casco de seguridad") && h.includes("Guantes dieléctricos") && h.includes("Botas dieléctricas") && h.includes("Total de unidades entregadas: 3"), "la tabla trae los 3 elementos marcados");
  ok((h.match(/Ingreso/g) || []).length >= 3, "el motivo «Ingreso» queda en cada elemento");
  ok(h.includes("Sede principal") && h.includes("1000000009"), "área y cédula en el formato");

  // 2b. Selector «Formato»: la matriz de La Clay y de vuelta a SOTEC, con los mismos datos
  await p.select('select[aria-label="Formato del documento"]', "laclay");
  await sleep(300);
  h = await hoja();
  ok((await p.evaluate(() => Boolean(document.querySelector(".doc-print[data-hoja=laclay]")))) && h.includes("Matriz Entrega de EPP's") && /CASCO DE SEGURIDAD/i.test(h) && h.includes("1000000009"), "el selector «Formato» cambia la entrega a la matriz de La Clay con los mismos datos");
  ley = await leyenda();
  ok(ley.startsWith("img|Foto de galería · tomada el 15/10/2026 08:30"), `la matriz de La Clay también muestra la foto con su fecha (${ley})`);
  // Cámara de la app con marco guía (Chrome con cámara falsa): Esc cierra y apaga la cámara
  await p.evaluate(() => {
    window.__flujos = [];
    const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (c) => {
      const f = await gum(c);
      window.__flujos.push(f);
      return f;
    };
  });
  const QUE_R = "Tomar foto: foto del trabajador recibiendo el EPP (reemplazar)";
  const camaraLista = () => p.waitForFunction(() => document.querySelector("[data-camara-guia] video")?.videoWidth > 0 && !document.querySelector('[data-camara-guia] button[aria-label="Capturar"]').disabled, { timeout: 10000 }).catch(() => {});
  const abrirCamara = async () => {
    await p.evaluate((l) => document.querySelector(`.doc-print button[aria-label="${l}"]`).click(), QUE_R);
    await camaraLista();
  };
  const apagadas = () => p.evaluate(() => window.__flujos.length > 0 && window.__flujos.every((f) => f.getTracks().every((t) => t.readyState === "ended")));
  await abrirCamara();
  const dlg = await p.evaluate(() => {
    const d = document.querySelector("[data-camara-guia]");
    const v = d && d.querySelector("video");
    return d && { rol: d.getAttribute("role"), modal: d.getAttribute("aria-modal"), aviso: d.innerText.includes("Ubica la cara del trabajador dentro del marco"), marco: Boolean(d.querySelector("svg ellipse")), foco: document.activeElement?.getAttribute("aria-label"), video: v.videoWidth, inline: v.playsInline, muted: v.muted };
  });
  ok(dlg && dlg.rol === "dialog" && dlg.modal === "true" && dlg.marco && dlg.aviso && dlg.video > 0 && dlg.inline && dlg.muted && dlg.foco === "Capturar", `«Tomar foto» abre la cámara de la app con el marco para la cara y el foco en «Capturar» (${JSON.stringify(dlg)})`);
  await p.keyboard.press("Escape");
  await sleep(300);
  ok(!(await p.$("[data-camara-guia]")) && (await apagadas()), "Esc cierra la cámara y la apaga (pistas detenidas)");
  await abrirCamara();
  const idCam = () => p.evaluate(() => window.__flujos[window.__flujos.length - 1]?.getVideoTracks()[0]?.getSettings().deviceId ?? "");
  await sleep(400);
  const cam1 = await idCam();
  await clic(p, "Voltear", "[data-camara-guia] button");
  await camaraLista();
  await sleep(400);
  const cam2 = await idCam();
  const aperturas = await p.evaluate(() => window.__flujos.length);
  ok(aperturas >= 3 && cam1 && cam2 && cam1 !== cam2, `«Voltear» cambia de verdad a la otra cámara del equipo (${aperturas} aperturas)`);
  await clic(p, "Voltear", "[data-camara-guia] button");
  await camaraLista();
  await sleep(400);
  ok((await idCam()) === cam1 && !(await p.evaluate(() => document.querySelector("[data-camara-guia] [role=status]"))), "volver a voltear regresa a la primera cámara, sin avisos de error");
  await p.evaluate(() => document.querySelector('[data-camara-guia] button[aria-label="Capturar"]').click());
  await p.waitForFunction(() => document.querySelector(".doc-print [data-foto-leyenda]")?.textContent.includes("Tomada en sitio"), { timeout: 10000 }).catch(() => {});
  ley = await leyenda();
  const hhmm = (d) => `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  const cercaDeAhora = (t) => {
    const sello = /(\d{2}\/\d{2}\/\d{4} \d{2}:\d{2})/.exec(t)?.[1] ?? "";
    const [dd, mm, aa, hh, mi] = sello.split(/[/ :]/).map(Number);
    return sello ? Math.abs(new Date(aa, mm - 1, dd, hh, mi).getTime() - Date.now()) < 3 * 60000 : false;
  };
  ok(ley.startsWith("img|Tomada en sitio el ") && cercaDeAhora(ley) && !(await p.$("[data-camara-guia]")) && (await apagadas()), `«Capturar» deja la foto «Tomada en sitio» con la hora de la captura, cierra y apaga la cámara (${ley}; ahora ${hhmm(new Date())})`);
  const kbCam = await p.evaluate(() => {
    const i = document.querySelector(".doc-print [data-foto-recibe] img");
    return [Math.round(((i.src.length - i.src.indexOf(",") - 1) * 3) / 4 / 1024), i.naturalWidth, i.naturalHeight];
  });
  ok(kbCam[0] <= 150 && Math.max(kbCam[1], kbCam[2]) <= 1024, `la foto de la cámara queda comprimida (${kbCam[0]} KB, ${kbCam[1]}×${kbCam[2]} px)`);
  // Sin permiso para la cámara: aviso claro y queda la cámara del sistema (input con capture) y la galería
  await p.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error("denegado"), { name: "NotAllowedError" }));
  });
  await p.evaluate((l) => document.querySelector(`.doc-print button[aria-label="${l}"]`).click(), QUE_R);
  await p.waitForSelector(".doc-print [data-aviso-camara]", { timeout: 5000 }).catch(() => {});
  const aviso = await p.evaluate(() => document.querySelector(".doc-print [data-aviso-camara]")?.textContent ?? "");
  const camara = await p.$('.doc-print input[type=file][capture][aria-label*="reemplazar"]');
  ok(aviso.includes("No se dio permiso para usar la cámara") && Boolean(camara) && !(await p.$("[data-camara-guia]")), `sin permiso: aviso y la cámara del sistema como respaldo (${aviso.slice(0, 60)}…)`);
  await camara.uploadFile(fotoConExif("", "epp-camara.jpg"));
  await p.waitForFunction(() => document.querySelector(".doc-print [data-foto-leyenda]")?.textContent.includes("Tomada en sitio"), { timeout: 10000 }).catch(() => {});
  ley = await leyenda();
  ok(ley.startsWith("img|Tomada en sitio el ") && cercaDeAhora(ley), `con la cámara del sistema la foto también dice «Tomada en sitio» con la hora de la captura (${ley})`);
  await p.select('select[aria-label="Formato del documento"]', "sotec");
  await sleep(300);
  ok(!(await p.evaluate(() => Boolean(document.querySelector(".doc-print[data-hoja=laclay]")))) && (await hoja()).includes("COMPROMISO DEL TRABAJADOR"), "y vuelve al formato de SOTEC");

  // 3. Enviar a revisión
  await clic(p, "Enviar a revisión");
  await p.waitForFunction(() => location.pathname.includes("/app/documentos/ver"), { timeout: 15000 });
  await sleep(600);
  const id = new URL(p.url()).searchParams.get("id");
  const guardado = await p.evaluate((k, i) => JSON.parse(localStorage.getItem(k)).documentos.find((d) => d.id === i), CLAVE, id);
  ok(guardado && guardado.tipo === "epp" && guardado.estado === "en_revision" && /^EPP-\d{3}-\d{2}$/.test(guardado.codigo) && guardado.datos.items.length === 3 && guardado.datos.firmaRecibe, `se envía a revisión con consecutivo EPP (${guardado && guardado.codigo})`);
  const fr = guardado && guardado.datos.fotoRecibe;
  ok(fr && fr.src.startsWith("data:image/jpeg") && fr.origen === "camara" && !Number.isNaN(Date.parse(fr.tomada)) && fr.src.length < 400000, `la foto se guarda comprimida con su fecha (ISO) y origen (${fr && `${fr.origen}, ${fr.tomada}, ${Math.round(fr.src.length / 1024)} KB`})`);

  // 4. Coordinador SST: lo ve en Gestión, lo aprueba firmando como quien entrega
  await comoUsuario(p, "u-sup");
  await p.goto(`${BASE}/app`, { waitUntil: "networkidle0" });
  await sleep(700);
  ok(await enGestion(), "coordinador: «Entrega de EPP» en Gestión");
  await p.goto(`${BASE}/app/documentos/ver?id=${id}`, { waitUntil: "networkidle0" });
  await sleep(700);
  await clic(p, "Aprobar y firmar la entrega");
  await firmar(p);
  await sleep(500);
  const aprobado = await p.evaluate((k, i) => JSON.parse(localStorage.getItem(k)).documentos.find((d) => d.id === i), CLAVE, id);
  ok(aprobado.estado === "aprobado" && aprobado.datos.firmaEntrega && aprobado.datos.entregaNombre === "Andrea Ríos Martínez", "el coordinador aprueba y queda como quien entrega, con su firma");

  // 5. /imprimir: una sola hoja carta
  await p.goto(`${BASE}/imprimir?doc=${id}&volver=/app/documentos`, { waitUntil: "networkidle0" });
  await p.waitForSelector("[data-impresion-lista]", { timeout: 20000 });
  await sleep(300);
  ok((await p.title()).includes(aprobado.codigo), `el PDF se llama con el consecutivo (${await p.title()})`);
  // Carta a 96 ppp: 816 × 1056 px (@page sin margen); la hoja impresa debe caber en una
  await p.setViewport({ width: 816, height: 1056 });
  await p.emulateMediaType("print");
  const hojas = await p.evaluate(() => [...document.querySelectorAll(".doc-print")].map((h) => Math.round(h.getBoundingClientRect().height)));
  if (process.env.EPP_CAPTURAS) await p.pdf({ path: path.join(process.env.EPP_CAPTURAS, "epp.pdf"), format: "letter", printBackground: true });
  await p.emulateMediaType(null);
  await p.setViewport({ width: 1440, height: 900 });
  ok(hojas.length === 1 && hojas[0] <= 1056, `/imprimir sale en una hoja carta (${hojas.join(", ")} px de 1056)`);
  const leyImp = await leyenda();
  ok(leyImp.startsWith("img|Tomada en sitio el ") && /\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}/.test(leyImp) && !(await p.evaluate(() => document.querySelector(".doc-print [data-foto-recibe] button, .doc-print [data-foto-recibe] input"))), `/imprimir lleva la foto con la fecha y hora, sin botones (${leyImp})`);
  ok(await p.evaluate(() => ![...document.querySelectorAll(".doc-print, .doc-print *")].some((e) => getComputedStyle(e).backgroundImage.includes("gradient"))), "la hoja con la foto no usa degradados");
  // La misma entrega en la matriz de La Clay (copia en la demo): la foto va junto al pie de firma, en una hoja
  await p.evaluate(
    (k, i) => {
      const s = JSON.parse(localStorage.getItem(k));
      s.documentos.push({ ...s.documentos.find((d) => d.id === i), id: "d-epp-foto-laclay", variante: "laclay" });
      localStorage.setItem(k, JSON.stringify(s));
    },
    CLAVE,
    id,
  );
  await p.goto(`${BASE}/imprimir?doc=d-epp-foto-laclay&volver=/app/documentos`, { waitUntil: "networkidle0" });
  await p.waitForSelector("[data-impresion-lista]", { timeout: 20000 });
  await sleep(300);
  const leyLC = await leyenda();
  ok((await p.evaluate(() => Boolean(document.querySelector(".doc-print[data-hoja=laclay]")))) && leyLC.startsWith("img|Tomada en sitio el ") && /\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}/.test(leyLC), `/imprimir de LA CLAY lleva la foto con la fecha y hora (${leyLC})`);
  await p.setViewport({ width: 816, height: 1056 });
  await p.emulateMediaType("print");
  const hojasLC = await p.evaluate(() => [...document.querySelectorAll(".doc-print")].map((x) => Math.round(x.getBoundingClientRect().height)));
  if (process.env.EPP_CAPTURAS) await p.pdf({ path: path.join(process.env.EPP_CAPTURAS, "epp-laclay-foto.pdf"), format: "letter", printBackground: true });
  await p.emulateMediaType(null);
  await p.setViewport({ width: 1440, height: 900 });
  ok(hojasLC.length === 1 && hojasLC[0] <= 1056, `la matriz de LA CLAY con la foto sale en una hoja carta (${hojasLC.join(", ")} px de 1056)`);
  await p.evaluate((k) => {
    const s = JSON.parse(localStorage.getItem(k));
    s.documentos = s.documentos.filter((d) => d.id !== "d-epp-foto-laclay");
    localStorage.setItem(k, JSON.stringify(s));
  }, CLAVE);

  // 6. Administración: lo ve en Gestión y en Documentos
  await comoUsuario(p, "u-adm");
  await p.goto(`${BASE}/app/documentos`, { waitUntil: "networkidle0" });
  await sleep(700);
  ok(await enGestion(), "administración: «Entrega de EPP» en Gestión");
  ok((await p.evaluate(() => document.querySelector("main").innerText)).includes(aprobado.codigo), "administración ve la entrega en Documentos");

  // 7. Cliente: ni en el menú, ni por URL, ni el documento
  await comoUsuario(p, "u-cli");
  await p.goto(`${BASE}/app`, { waitUntil: "networkidle0" });
  await sleep(700);
  ok(!(await menu()).some(([h]) => h === "/app/nuevo/epp"), "cliente: sin «Entrega de EPP» en el menú");
  await p.goto(`${BASE}/app/nuevo/epp`, { waitUntil: "networkidle0" });
  await sleep(600);
  ok((await p.evaluate(() => document.body.innerText)).includes("Acceso restringido"), "cliente: /app/nuevo/epp bloqueado");
  await p.goto(`${BASE}/app/documentos/ver?id=${id}`, { waitUntil: "networkidle0" });
  await sleep(600);
  ok(!(await p.evaluate(() => document.body.innerText)).includes("COMPROMISO DEL TRABAJADOR"), "cliente: no ve la entrega de EPP");
  await p.close();
}

async function listas(b, errores) {
  console.log("\n— Listas: «＋ Agregar otro» en los formularios, 16 px en el celular y cliente pegado con su NIT");
  const p = await nuevaPagina(b, errores);
  await p.setViewport({ width: 1440, height: 900 });
  await p.goto(`${BASE}/acceso?modo=demo`, { waitUntil: "networkidle0" });
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: "networkidle0" });
  await clic(p, "Administrador");
  await p.waitForFunction(() => location.pathname.startsWith("/app"));
  await sleep(800);
  const estado = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), CLAVE);
  const propias = async (clave) => (await estado()).config.opcionesPropias?.[clave] ?? [];
  const ir = async (r, ms = 700) => {
    await p.goto(`${BASE}${r}`, { waitUntil: "networkidle0" });
    await sleep(ms);
  };
  const dir = process.env.CAPTURAS_LISTAS || "";
  if (dir) fs.mkdirSync(dir, { recursive: true });
  const foto = async (pg, n) => dir && (await pg.screenshot({ path: path.join(dir, `${n}.png`), fullPage: false }));
  const OTRO = "__agregar_otro__";
  const opcionesDe = (sel) => p.evaluate((s) => [...document.querySelector(s).options].map((o) => o.value), sel);
  const valorDe = (sel) => p.evaluate((s) => document.querySelector(s)?.value ?? null, sel);
  /** Elige «＋ Agregar otro…» en el select, escribe y confirma con Enter. */
  async function agregarOtro(sel, texto) {
    await p.select(sel, OTRO);
    await sleep(200);
    if (texto) await p.keyboard.type(texto);
    await p.keyboard.press("Enter");
    await sleep(350);
  }
  const borrarBorradores = () => p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("fd-generador-")).forEach((k) => localStorage.removeItem(k)));

  // 1. Tipo de gasto nuevo en una fila de la legalización
  await borrarBorradores();
  await ir("/app/nuevo/gasto", 900);
  await clic(p, "Agregar fila");
  const tipo1 = 'select[aria-label="Tipo gasto 1"]';
  ok((await opcionesDe(tipo1)).includes(OTRO), "la fila del gasto ofrece «＋ Agregar otro…» en el tipo");
  await p.select(tipo1, OTRO);
  await sleep(200);
  await p.keyboard.press("Enter");
  await sleep(250);
  ok((await p.evaluate(() => document.body.innerText.includes("Escribe la nueva opción"))) && (await propias("gasto.items")).length === 0, "una opción vacía no se agrega (avisa)");
  await p.keyboard.press("Escape");
  await sleep(250);
  ok((await valorDe(tipo1)) === "Otros", "Esc cancela y vuelve a la lista con el tipo anterior");
  await agregarOtro(tipo1, "  Peajes  ");
  ok((await valorDe(tipo1)) === "Peajes" && JSON.stringify(await propias("gasto.items")) === '["Peajes"]', "el tipo nuevo (recortado) queda elegido y guardado para la empresa");
  await clic(p, "Agregar fila");
  await agregarOtro('select[aria-label="Tipo gasto 2"]', "PEAJES");
  ok((await valorDe('select[aria-label="Tipo gasto 2"]')) === "Peajes" && (await propias("gasto.items")).length === 1, "escrito con otras mayúsculas usa el existente (no se repite)");
  await agregarOtro('select[aria-label="Tipo gasto 2"]', "alimentacion");
  ok((await valorDe('select[aria-label="Tipo gasto 2"]')) === "Alimentación" && (await propias("gasto.items")).length === 1, "sin tilde usa el del catálogo («Alimentación») y no se guarda");
  await foto(p, "gasto-escritorio");
  // La próxima vez: en el formulario y en el asistente
  await borrarBorradores();
  await ir("/app/nuevo/gasto", 900);
  await clic(p, "Agregar fila");
  ok((await opcionesDe(tipo1)).includes("Peajes"), "la próxima legalización ofrece «Peajes» en el formulario");
  await borrarBorradores();
  await ir("/app/nuevo/gasto", 900);
  await responder(p, "Ladrillera Arcillas del Caribe");
  if (await p.evaluate(() => [...document.querySelectorAll("main button")].some((x) => x.textContent.trim() === "Sin proyecto"))) await sinProyecto(p);
  await responder(p, "Administración");
  await clic(p, String(new Date().getFullYear()));
  await responder(p, "3001234567");
  const chips = () => p.evaluate(() => [...document.querySelectorAll("main button[aria-pressed]")].map((x) => x.textContent.trim()));
  ok((await chips()).includes("Peajes"), "el asistente también ofrece «Peajes» al registrar un gasto");
  await clic(p, "Otro tipo");
  await p.type('main input[aria-label="Nueva opción"]', "Lavado de vehículo");
  await p.keyboard.press("Enter");
  await sleep(350);
  ok((await p.evaluate(() => [...document.querySelectorAll("main button[aria-pressed=true]")].map((x) => x.textContent.trim()))).includes("Lavado de vehículo") && (await propias("gasto.items")).includes("Lavado de vehículo"), "«Otro tipo» en el asistente lo marca y lo guarda en la misma lista");
  await clic(p, "Agregar fila");
  ok((await opcionesDe(tipo1)).includes("Lavado de vehículo"), "lo agregado en el asistente aparece en el formulario");

  // 2. Cotización: unidad nueva y servicio nuevo desde el formato
  await borrarBorradores();
  await ir("/app/nuevo/cotizacion", 900);
  await clic(p, "Agregar ítem");
  await agregarOtro('select[aria-label="Unidad ítem 1"]', "Rollos");
  ok((await valorDe('select[aria-label="Unidad ítem 1"]')) === "Rollos" && (await propias("cotizacion.unidad")).includes("Rollos"), "cotización: la unidad nueva («Rollos») queda en el ítem y en la lista de la empresa");
  await p.select('select[aria-label="Agregar del catálogo"]', "__nuevo__");
  await sleep(250);
  await p.type('input[aria-label="Descripción del servicio o producto"]', "Cámara domo 4 MP de prueba");
  await p.type('input[aria-label="Precio de referencia sin IVA"]', "350000");
  await p.keyboard.press("Enter");
  await sleep(400);
  const s2 = await estado();
  ok((s2.config.serviciosPropios ?? []).some((x) => x.descripcion === "Cámara domo 4 MP de prueba") && (await p.evaluate(() => document.querySelector(".doc-print").innerText.includes("Cámara domo 4 MP de prueba"))), "cotización: «＋ Nuevo servicio o producto…» lo agrega al catálogo de la empresa y como ítem");
  await clic(p, "Agregar ítem");
  ok((await opcionesDe('select[aria-label="Unidad ítem 3"]')).includes("Rollos"), "la unidad nueva se ofrece en los demás ítems");
  await foto(p, "cotizacion-escritorio");

  // 3. Equipos: sistema y tipo nuevos en la ficha; luego en el selector del reporte
  await ir("/app/equipos/ver?nuevo=1&cliente=c-conj", 700);
  await agregarOtro('select[aria-label="Sistema"]', "Sonido ambiental");
  ok((await valorDe('select[aria-label="Sistema"]')) === "Sonido ambiental", "ficha del equipo: sistema nuevo elegido");
  await agregarOtro('select[aria-label="Tipo de equipo"]', "Parlante de techo");
  await p.type('input[placeholder="Ej: Cámara 7 – Portería"]', "Parlante lobby");
  await foto(p, "equipo-escritorio");
  await clic(p, "Registrar equipo", "button[type=submit]");
  await p.waitForFunction(() => location.search.includes("ok=creado"), { timeout: 10000 }).catch(() => {});
  await sleep(400);
  const s3 = await estado();
  ok(s3.equipos.some((e) => e.nombre === "Parlante lobby" && e.sistema === "Sonido ambiental" && e.tipo === "Parlante de techo"), "se registra el equipo con el sistema y el tipo nuevos");
  ok((await propias("equipos.sistema")).includes("Sonido ambiental") && (await propias("equipos.tipo.Sonido ambiental")).includes("Parlante de techo"), "sistema y tipo quedan en las listas de la empresa");
  await borrarBorradores();
  await ir("/app/nuevo/reporte", 900);
  await p.select('section[aria-label="Cliente y proyecto"] select', "c-conj");
  await sleep(400);
  await p.evaluate(() => [...document.querySelectorAll('section[aria-labelledby="titulo-equipos"] button')].find((x) => x.textContent.includes("Nuevo equipo"))?.click());
  await sleep(300);
  const radios = await p.evaluate(() => [...document.querySelectorAll('section[aria-labelledby="titulo-equipos"] [role=radio]')].map((x) => x.textContent.trim()));
  ok(radios.includes("Sonido ambiental"), "el selector de equipos del reporte ofrece el sistema nuevo");
  ok(await p.evaluate(() => [...document.querySelectorAll('section[aria-labelledby="titulo-equipos"] button')].some((x) => x.textContent.includes("Otro sistema"))), "el selector del reporte también tiene «＋ Otro sistema»");

  // 4. Configuración: la administración ve lo agregado (para revisar o quitar)
  await ir("/app/config", 700);
  const cfg = await p.evaluate(() => document.querySelector("main").textContent);
  ok(cfg.includes("Tipo de gasto") && cfg.includes("Peajes") && cfg.includes("Equipos · Sistemas") && cfg.includes("Rollos") && cfg.includes("Sonido ambiental"), "Configuración lista lo agregado (tipo de gasto, unidad, sistema)");

  // 5. Nombre de cliente pegado con su NIT (caso típico): asistente, formato y Clientes
  const PEGADO = "* Razón social: FARO ANDINO S.A.S. * NIT: 900123456";
  await borrarBorradores();
  await ir("/app/nuevo/cotizacion", 900);
  await responder(p, PEGADO);
  const docCot = await p.evaluate(() => document.querySelector(".doc-print").innerText);
  const chat = await p.evaluate(() => document.querySelector("main").innerText);
  ok(docCot.includes("FARO ANDINO S.A.S.") && !docCot.includes("Razón social") && docCot.includes("900.123.456"), "asistente: el nombre queda «FARO ANDINO S.A.S.» y el NIT pasa a su campo");
  ok(chat.includes("Separé el NIT 900.123.456"), "asistente: avisa «Separé el NIT…»");
  await editarCampo(p, "cliente", "Razón social: Inversiones Prueba S.A.S. NIT: 900.123.456-1");
  const docCot2 = await p.evaluate(() => document.querySelector(".doc-print").innerText);
  ok(docCot2.includes("Inversiones Prueba S.A.S.") && !docCot2.includes("Razón social"), "formato: el nombre escrito con su NIT también se separa");
  await ir("/app/clientes", 600);
  await clic(p, "Nuevo cliente");
  await p.evaluate((t) => {
    const i = document.querySelector("main form input");
    const dt = new DataTransfer();
    dt.setData("text/plain", t);
    i.focus();
    i.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  }, "Razón social: FARO ANDINO S.A.S.\nNIT: 900123456");
  await sleep(300);
  const campos = await p.evaluate(() => [...document.querySelectorAll("main form input")].slice(0, 2).map((x) => x.value));
  ok(campos[0] === "FARO ANDINO S.A.S." && campos[1] === "900.123.456" && (await p.evaluate(() => document.querySelector("main").innerText.includes("Separé el NIT"))), "Clientes: al pegar se separan nombre y NIT con el aviso");
  await clic(p, "Guardar", "button[type=submit]");
  ok((await estado()).clientes.some((c) => c.nombre === "FARO ANDINO S.A.S." && c.nit === "900.123.456"), "Clientes: se guarda «FARO ANDINO S.A.S.» con su NIT");
  // Un nombre que ya quedó mal guardado: «Nombres por revisar» → Corregir → Guardar
  await p.evaluate((k) => {
    const st = JSON.parse(localStorage.getItem(k));
    st.clientes.push({ id: "c-mal", nombre: "* Razón social: Ferretería Prueba S.A.S. * NIT: 800123456", nit: "", direccion: "", contacto: "", cargo: "", correo: "", telefono: "", sitio: "" });
    localStorage.setItem(k, JSON.stringify(st));
  }, CLAVE);
  await ir("/app/clientes", 600);
  ok(await p.evaluate(() => document.querySelector("main").innerText.includes("Nombres por revisar")), "Clientes: muestra «Nombres por revisar»");
  await foto(p, "clientes-por-revisar-escritorio");
  await clic(p, "Corregir");
  await clic(p, "Guardar", "button[type=submit]");
  const mal = (await estado()).clientes.find((c) => c.id === "c-mal");
  ok(mal.nombre === "Ferretería Prueba S.A.S." && mal.nit === "800.123.456", "Clientes: «Corregir» deja el nombre limpio y el NIT en su campo");

  // 6. Celular (390 px): campos de 16 px (iPhone no acerca), la plantilla conserva su letra, sin desbordes a 320 px
  const m = await nuevaPagina(b, errores);
  await m.setUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1");
  await m.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  const pequeños = [];
  for (const r of ["/app/nuevo/gasto", "/app/nuevo/cotizacion", "/app/clientes", "/app/equipos/ver?nuevo=1&cliente=c-conj", "/app/config", "/app/nuevo/reporte"]) {
    await m.goto(BASE + r, { waitUntil: "networkidle0" });
    await sleep(500);
    if (r === "/app/clientes") await m.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.textContent.includes("Nuevo cliente"))?.click());
    await sleep(200);
    const malos = await m.evaluate(() =>
      [...document.querySelectorAll("input, select, textarea")]
        .filter((e) => !["checkbox", "radio", "file", "hidden", "range", "color"].includes(e.type) && !e.closest(".doc-print") && e.getClientRects().length)
        .map((e) => [e.getAttribute("aria-label") || e.name || e.placeholder || e.tagName, parseFloat(getComputedStyle(e).fontSize)])
        .filter(([, f]) => f < 16),
    );
    malos.forEach(([n, f]) => pequeños.push(`${r} ${n} ${f}px`));
  }
  ok(pequeños.length === 0, pequeños.length ? `campos con letra < 16 px: ${pequeños.slice(0, 5).join(", ")}` : "a 390 px todos los campos del aplicativo tienen 16 px o más");
  await m.goto(`${BASE}/app/nuevo/gasto`, { waitUntil: "networkidle0" });
  await sleep(500);
  await m.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.textContent.trim() === "Formato" || x.textContent.includes("Vista"))?.click());
  await sleep(300);
  const letraDoc = await m.evaluate(() => parseFloat(getComputedStyle(document.querySelector(".doc-print")).fontSize));
  ok(letraDoc < 14, `la plantilla conserva la letra del formato en el celular (${letraDoc}px)`);
  ok(await m.evaluate(() => document.querySelector('meta[name="viewport"]').content.includes("maximum-scale=1")), "en iPhone el viewport evita el acercamiento al editar dentro de la plantilla");
  await foto(m, "gasto-390");
  await m.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.textContent.includes("Agregar fila"))?.click());
  await sleep(300);
  await m.select('select[aria-label="Tipo gasto 1"]', OTRO);
  await sleep(300);
  await foto(m, "gasto-otro-390");
  await m.goto(`${BASE}/app/equipos/ver?nuevo=1&cliente=c-conj`, { waitUntil: "networkidle0" });
  await sleep(400);
  await m.select('select[aria-label="Sistema"]', OTRO);
  await sleep(300);
  await foto(m, "equipo-otro-390");
  await m.goto(`${BASE}/app/clientes`, { waitUntil: "networkidle0" });
  await sleep(400);
  await foto(m, "clientes-390");
  const android = await nuevaPagina(b, errores);
  await android.setViewport({ width: 390, height: 844, isMobile: true });
  await android.goto(`${BASE}/app`, { waitUntil: "networkidle0" });
  ok(!(await android.evaluate(() => document.querySelector('meta[name="viewport"]').content.includes("maximum-scale"))), "fuera de iOS el viewport no limita el zoom");
  await android.close();
  await m.setViewport({ width: 320, height: 700, isMobile: true, hasTouch: true });
  const desbordes = [];
  for (const r of ["/app/nuevo/gasto", "/app/equipos/ver?nuevo=1&cliente=c-conj", "/app/clientes", "/app/nuevo/cotizacion"]) {
    await m.goto(BASE + r, { waitUntil: "networkidle0" });
    await sleep(400);
    const sw = await m.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (sw > 0) desbordes.push(`${r} (+${sw}px)`);
  }
  ok(desbordes.length === 0, desbordes.length ? `desbordes a 320 px: ${desbordes.join(", ")}` : "sin desbordes a 320 px");
  await m.close();
  await p.close();
}

/**
 * Asistente (pedidos de Magno): volver a la pregunta anterior o a cualquiera ya respondida;
 * al corregir se regresa a donde se iba (o directo a la firma) sin repetir lo demás; y un
 * borrador sin terminar que se recupera se puede descartar para empezar uno nuevo.
 */
async function asistente(b, errores) {
  console.log("\n— Asistente: anterior, corregir sin repetir, ir a la firma y empezar uno nuevo");
  const p = await nuevaPagina(b, errores);
  await p.setViewport({ width: 1440, height: 900 });
  await p.goto(`${BASE}/acceso?modo=demo`, { waitUntil: "networkidle0" });
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: "networkidle0" });
  await clic(p, "Técnico de campo");
  await p.waitForFunction(() => location.pathname.includes("/app/nuevo/reporte"));
  await sleep(800);
  const paso = () => p.evaluate(() => (document.body.innerText.match(/Paso (\d+) \/ \d+/) ?? [])[1] ?? (document.body.innerText.includes("Completo") ? "fin" : ""));
  const ultimoBot = () => p.evaluate(() => [...document.querySelectorAll(".rounded-2xl.whitespace-pre-line")].map((e) => e.innerText).pop() ?? "");
  const aPaso = (n) =>
    p.evaluate((n) => {
      const d = [...document.querySelectorAll("details")].find((x) => /Cambiar una respuesta|Volver a una pregunta/.test(x.innerText));
      d.open = true;
      const b = [...d.querySelectorAll("button")].find((x) => x.textContent.trim().startsWith(`${n}.`));
      b?.click();
      return Boolean(b);
    }, n);

  await responder(p, "Ladrillera Arcillas del Caribe");
  await sinProyecto(p);
  await clic(p, "Correctivo");
  const iFecha = Number(await paso());
  ok(await p.evaluate(() => [...document.querySelectorAll("main button")].some((b) => b.textContent.trim() === "Anterior")), "desde el segundo paso hay botón «Anterior»");
  await clic(p, String(new Date().getFullYear()));
  await clic(p, "08:00");
  const iFin = Number(await paso());
  await clic(p, "Anterior");
  ok(Number(await paso()) === iFin - 1 && (await ultimoBot()).startsWith("Volvamos a"), "«Anterior» vuelve a la pregunta de antes");
  await clic(p, "Dejarlo así");
  ok(Number(await paso()) === iFin, "«Dejarlo así» regresa a donde iba");
  ok(await aPaso(iFecha - 1), "«Cambiar una respuesta» lista las preguntas ya respondidas");
  await sleep(350);
  ok(Number(await paso()) === iFecha - 1, "se abre la pregunta del tipo de mantenimiento");
  await clic(p, "Preventivo");
  ok(Number(await paso()) === iFin && (await ultimoBot()).includes("Seguimos donde ibas"), "al corregir vuelve a donde iba, sin repetir las preguntas siguientes");
  ok((await p.evaluate(() => document.querySelector(".doc-print").innerText)).includes("Preventivo"), "la corrección queda en el formato");

  // Hasta el final y luego corregir algo: «Ir a la firma» lleva directo a firmar
  await clic(p, "10:00");
  await responder(p, "Ing. Daniel Ortega");
  await clic(p, "Reparación fibra óptica");
  await clic(p, "Continuar sin equipos");
  await clic(p, "Redactar borrador");
  await clic(p, "Enviar", "form button");
  await clic(p, "Programar mantenimiento");
  await clic(p, "Continuar sin fotos");
  await clic(p, "Continuar sin anexar");
  await clic(p, "Andrés Camacho Ruiz");
  await clic(p, "Firmar ahora");
  await firmar(p);
  await clic(p, "Continuar");
  await clic(p, "El cliente firma después");
  ok((await paso()) === "fin", "el reporte queda completo");
  await aPaso(iFecha - 1);
  await sleep(350);
  await clic(p, "Ir a la firma");
  ok(await p.evaluate(() => [...document.querySelectorAll("main button")].some((b) => /Volver a firmar|Firmar ahora/.test(b.textContent))), "«Ir a la firma» abre el paso de la firma sin pasar por los demás");
  await clic(p, "Continuar");
  ok((await paso()) !== "", "después de la firma sigue con lo que faltaba");

  // Borrador sin terminar: al volver se ofrece empezar uno nuevo
  await p.goto(`${BASE}/app/nuevo/reporte`, { waitUntil: "networkidle0" });
  await sleep(800);
  const t = await p.evaluate(() => document.body.innerText);
  ok(t.includes("que dejaste sin terminar") && t.includes("Ladrillera Arcillas del Caribe"), "al abrir un reporte nuevo avisa del que quedó sin terminar");
  await clic(p, "Empezar uno nuevo");
  await sleep(500);
  const t2 = await p.evaluate(() => document.body.innerText);
  ok(!t2.includes("que dejaste sin terminar") && (await paso()) === "1" && !(await p.evaluate(() => document.querySelector(".doc-print").innerText)).includes("Ladrillera Arcillas"), "«Empezar uno nuevo» descarta lo viejo y arranca en el paso 1 con el formato vacío");
  await p.reload({ waitUntil: "networkidle0" });
  await sleep(800);
  ok(!(await p.evaluate(() => document.body.innerText)).includes("que dejaste sin terminar"), "lo descartado no vuelve al recargar");
  await p.close();
}

/** Página de inicio: la vitrina de formatos sale aunque la sesión del navegador no tenga los ejemplos (cuenta de empresa o demo modificada). */
async function landing(b, errores) {
  console.log("\n— Landing: vitrina de formatos independiente de la sesión");
  const p = await nuevaPagina(b, errores);
  await p.setViewport({ width: 1440, height: 900 });
  await p.goto(`${BASE}/acceso?modo=demo`, { waitUntil: "networkidle0" });
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: "networkidle0" });
  await p.evaluate((k) => {
    const s = JSON.parse(localStorage.getItem(k));
    s.documentos = s.documentos.filter((x) => !x.id.includes("clay"));
    localStorage.setItem(k, JSON.stringify(s));
  }, CLAVE);
  await p.goto(`${BASE}/`, { waitUntil: "networkidle0" });
  await sleep(1500);
  const alto = () => p.evaluate(() => Math.max(0, ...[...document.querySelectorAll(".doc-print")].map((x) => x.getBoundingClientRect().height)));
  ok((await alto()) > 300 && (await p.evaluate(() => document.body.innerText.includes("Ladrillera Arcillas del Caribe"))), "la vitrina muestra el reporte técnico de ejemplo aunque la sesión no lo tenga");
  await clic(p, "Permiso de trabajo");
  await sleep(800);
  ok((await alto()) > 300, "la pestaña «Permiso de trabajo» también muestra su formato");
  await p.close();
}

/**
 * Paginación y listas que escalan: con volumen ficticio inyectado en la demo (60 documentos
 * en revisión, 30 por cerrar, 35 clientes y 40 eventos de auditoría, todos inventados), la
 * revisión sale en filas en escritorio y en tarjetas en el celular, cada lista pagina,
 * la página queda en la URL, filtrar vuelve a la página 1 y nada desborda a 390/320 px.
 */
async function paginacion(b, errores) {
  console.log("\n— Paginación y listas grandes");
  const p = await nuevaPagina(b, errores);
  await p.setViewport({ width: 1440, height: 900 });
  await p.goto(`${BASE}/acceso?modo=demo`, { waitUntil: "networkidle0" });
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: "networkidle0" });
  await clic(p, "Administrador");
  await p.waitForFunction(() => location.pathname.startsWith("/app"));
  await sleep(600);

  // Volumen ficticio (solo en esta prueba, nunca en la semilla)
  await p.evaluate((k) => {
    const s = JSON.parse(localStorage.getItem(k));
    const rep = s.documentos.find((d) => d.tipo === "reporte");
    const gas = s.documentos.find((d) => d.tipo === "gasto") ?? rep;
    const fecha = (i) => new Date(Date.UTC(2026, 0, 1) + i * 3600e3).toISOString();
    const nuevos = [];
    for (let i = 0; i < 60; i++) nuevos.push({ ...rep, id: `pg-r${i}`, codigo: `PG-${String(i + 1).padStart(3, "0")}-26`, estado: "en_revision", creado: fecha(i), actualizado: fecha(i), datos: { ...rep.datos, asunto: `Revisión ficticia número ${i + 1}` } });
    for (let i = 0; i < 30; i++) nuevos.push({ ...gas, id: `pg-g${i}`, codigo: `PGC-${String(i + 1).padStart(3, "0")}-26`, estado: "aprobado", creado: fecha(100 + i), actualizado: fecha(100 + i) });
    s.documentos = [...s.documentos, ...nuevos];
    const base = s.clientes[0];
    for (let i = 0; i < 35; i++) s.clientes.push({ ...base, id: `pg-c${i}`, nombre: `Cliente Ficticio Paginado ${String(i + 1).padStart(2, "0")}`, nit: "", variante: undefined, activo: true });
    for (let i = 0; i < 40; i++) s.auditoria.unshift({ id: `pg-a${i}`, fecha: fecha(200 + i), usuarioId: s.usuarioId, accion: "Prueba", detalle: `Evento ficticio ${i + 1}` });
    localStorage.setItem(k, JSON.stringify(s));
  }, CLAVE);

  const texto = (id) => p.evaluate((i) => document.querySelector(`[data-paginacion="${i}"] p`)?.textContent.trim() ?? "", id);
  const siguiente = (id) => p.evaluate((i) => document.querySelector(`[data-paginacion="${i}"] button[aria-label="Página siguiente"]`).click(), id);
  const visible = (sel) => p.evaluate((x) => { const e = document.querySelector(x); return Boolean(e && e.offsetParent !== null); }, sel);

  // 1. Revisión en escritorio: filas, 25 por página, página en la URL
  await p.goto(`${BASE}/app/revision`, { waitUntil: "networkidle0" });
  await sleep(500);
  ok(await visible("[data-filas-revision]"), "revisión en 1440 px: filas de tabla");
  const filas = await p.evaluate(() => document.querySelectorAll("[data-filas-revision]")[0].querySelectorAll("tbody tr").length);
  ok(filas === 25, `revisión: 25 filas en la primera página (${filas})`);
  let t = await texto("por-revisar");
  ok(/^Mostrando 1–25 de \d+ documentos por revisar$/.test(t) && Number(t.match(/de (\d+)/)[1]) >= 60, `revisión: «${t}»`);
  ok((await texto("por-cerrar")).startsWith("Mostrando 1–25 de "), "la bandeja de cierre también pagina");
  const primera = await p.evaluate(() => document.querySelector("[data-filas-revision] tbody tr td").innerText);
  await siguiente("por-revisar");
  await sleep(300);
  ok((await texto("por-revisar")).startsWith("Mostrando 26–50 de "), "«Siguiente» lleva a la página 2");
  ok(new URL(p.url()).searchParams.get("pag") === "2", "la página queda en la URL (?pag=2)");
  await p.reload({ waitUntil: "networkidle0" });
  await sleep(500);
  ok((await texto("por-revisar")).startsWith("Mostrando 26–50 de "), "al recargar (o volver del detalle) sigue en la página 2");
  // Ordenar por fecha vuelve a la página 1 con el orden invertido
  await p.evaluate(() => document.querySelector('[data-filas-revision] th button[title="Ordenar por fecha"]').click());
  await sleep(300);
  ok((await texto("por-revisar")).startsWith("Mostrando 1–25 de "), "ordenar por fecha vuelve a la página 1");
  const primeraInvertida = await p.evaluate(() => document.querySelector("[data-filas-revision] tbody tr td").innerText);
  ok(primera !== primeraInvertida, "ordenar por fecha invierte la lista");

  // 2. Documentos: 25 por página; filtrar reinicia a la página 1
  await p.goto(`${BASE}/app/documentos`, { waitUntil: "networkidle0" });
  await sleep(500);
  const filasDoc = await p.evaluate(() => document.querySelectorAll("main table tbody tr").length);
  ok(filasDoc === 25, `documentos: 25 filas por página (${filasDoc})`);
  await siguiente("documentos");
  await sleep(300);
  ok((await texto("documentos")).startsWith("Mostrando 26–50 de "), "documentos: página 2");
  await p.select('select[aria-label="Estado"]', "en_revision");
  await sleep(300);
  t = await texto("documentos");
  ok(t.startsWith("Mostrando 1–25 de "), `filtrar por estado vuelve a la página 1 («${t}»)`);
  await p.type('main input[placeholder^="Buscar"]', "Revisión ficticia número 5");
  await sleep(400);
  ok((await p.evaluate(() => document.querySelector('[data-paginacion="documentos"]'))) === null, "con pocos resultados no se muestran controles de página");

  // 3. Clientes: búsqueda y páginas de 20
  await p.goto(`${BASE}/app/clientes`, { waitUntil: "networkidle0" });
  await sleep(500);
  ok((await texto("clientes")).startsWith("Mostrando 1–20 de "), "clientes: páginas de 20");
  await p.type('main input[placeholder^="Buscar por nombre"]', "Paginado 3");
  await sleep(300);
  const enc = await p.evaluate(() => [...document.querySelectorAll('main button[aria-label^="Editar"]')].map((x) => x.getAttribute("aria-label")));
  ok(enc.length >= 1 && enc.every((x) => x.includes("Paginado 3")), `la búsqueda de clientes filtra (${enc.length})`);

  // 4. Auditoría: búsqueda y páginas de 25
  await p.goto(`${BASE}/app/auditoria`, { waitUntil: "networkidle0" });
  await sleep(500);
  ok((await texto("eventos")).startsWith("Mostrando 1–25 de "), "auditoría: páginas de 25");
  await p.type('main input[placeholder^="Buscar"]', "Evento ficticio 4");
  await sleep(300);
  ok(await p.evaluate(() => [...document.querySelectorAll("main table tbody tr")].every((tr) => tr.innerText.includes("Evento ficticio 4"))), "la búsqueda de la auditoría filtra");

  // 5. Celular: tarjetas en revisión, controles compactos y sin desborde a 390 y 320 px
  for (const ancho of [390, 320]) {
    await p.setViewport({ width: ancho, height: 800, isMobile: true, hasTouch: true });
    const desbordes = [];
    for (const r of ["/app/revision", "/app/documentos", "/app/clientes", "/app/auditoria", "/app/proyectos", "/app/equipos"]) {
      await p.goto(BASE + r, { waitUntil: "networkidle0" });
      await sleep(400);
      const sw = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (sw > 0) desbordes.push(`${r} (+${sw}px)`);
      if (r === "/app/revision") {
        ok(!(await visible("[data-filas-revision]")) && (await p.evaluate(() => document.querySelectorAll('main a[href*="desde=revision"]').length)) >= 25, `revisión en ${ancho} px: tarjetas (sin tabla)`);
        ok(await p.evaluate(() => /^\d+ \/ \d+$/.test(document.querySelector('[data-paginacion="por-revisar"] span.tabular-nums')?.textContent.trim() ?? "")), `en ${ancho} px la paginación es compacta («1 / 3»)`);
      }
    }
    ok(desbordes.length === 0, desbordes.length ? `desbordes a ${ancho} px: ${desbordes.join(", ")}` : `listas sin desborde a ${ancho} px`);
  }
  await p.close();
}

/**
 * Pedido de Magno: el técnico corrige un reporte ya enviado mientras está en revisión y nadie lo ha
 * revisado (sigue en revisión, «Guardar cambios»); ya revisado (aprobado) no se modifica.
 */
async function revision(b, errores) {
  console.log("\n— Corregir en revisión: el autor edita lo enviado mientras nadie lo haya revisado");
  const p = await nuevaPagina(b, errores);
  await p.setViewport({ width: 1440, height: 900 });
  await p.goto(`${BASE}/acceso?modo=demo`, { waitUntil: "networkidle0" });
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: "networkidle0" });
  await clic(p, "Técnico de campo");
  await p.waitForFunction(() => location.pathname.includes("/app/nuevo/reporte"));
  await sleep(800);
  const texto = () => p.evaluate(() => document.body.innerText.replace(/\s+/g, " "));
  const h1 = () => p.evaluate(() => document.querySelector("h1").innerText);
  const estado = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), CLAVE);
  const ir = async (ruta, ms = 700) => {
    await p.goto(BASE + ruta, { waitUntil: "networkidle0" });
    await sleep(ms);
  };
  const botones = () => p.evaluate(() => [...document.querySelectorAll("main button")].map((x) => x.textContent.trim()));
  const CORRIGIO = "Corrigió mientras estaba en revisión";

  // Reporte del técnico en revisión (de la semilla), sin revisar todavía
  let s = await estado();
  const d0 = s.documentos.find((d) => d.tipo === "reporte" && d.estado === "en_revision" && d.autorId === "u-tec1");
  ok(Boolean(d0), `hay un reporte del técnico en revisión (${d0 && d0.codigo})`);
  const urlDoc = `/app/documentos/ver?id=${d0.id}`;
  await ir(urlDoc);
  let t = await texto();
  let bs = await botones();
  ok(bs.some((x) => x === "Editar") && t.includes("Puedes corregirlo mientras nadie lo haya revisado"), "en revisión sin revisar, el autor ve «Editar» y la nota «Puedes corregirlo mientras nadie lo haya revisado»");
  ok(!bs.some((x) => x.includes("Enviar a revisión")) && bs.some((x) => x.includes("Retirar para corregir")), "no ofrece «Enviar a revisión» otra vez; «Retirar para corregir» sigue disponible");

  // Con la firma del cliente tomada en sitio: corregir la anula (respaldaba lo anterior)
  await clic(p, "Tomar firma del cliente en sitio");
  await clic(p, "Firmar", "[role=dialog] button");
  await firmar(p);
  s = await estado();
  ok(String(s.documentos.find((d) => d.id === d0.id).datos.firmaCliente || "").startsWith("data:image/") && (await botones()).some((x) => x === "Editar"), "la firma en sitio del autor no le quita «Editar»");

  // Editar: el generador ofrece «Guardar cambios» (no «Guardar borrador» ni «Enviar a revisión»)
  const antes = s.documentos.find((d) => d.id === d0.id).actualizado;
  await clic(p, "Editar");
  await p.waitForFunction(() => location.pathname.includes("/app/nuevo/reporte"), { timeout: 15000 });
  await sleep(900);
  bs = await botones();
  ok(bs.some((x) => x === "Guardar cambios") && !bs.some((x) => x.includes("Enviar a revisión") || x.includes("Guardar borrador")), `el generador muestra solo «Guardar cambios» (${bs.filter((x) => /Guardar|Enviar/.test(x)).join(", ")})`);
  await editarCampo(p, "asunto", "Mantenimiento CCTV hornos corregido en revisión");
  await clic(p, "Guardar cambios");
  await p.waitForFunction(() => location.pathname.includes("/app/documentos/ver"), { timeout: 15000 });
  await sleep(700);
  s = await estado();
  let d = s.documentos.find((x) => x.id === d0.id);
  t = await texto();
  ok((await h1()).includes("En revisión") && d.estado === "en_revision" && d.datos.asunto === "Mantenimiento CCTV hornos corregido en revisión", "al guardar sigue en revisión con lo corregido");
  ok(t.includes("Cambios guardados: sigue en revisión") && d.actualizado !== antes, "avisa «Cambios guardados: sigue en revisión» y actualiza la fecha de modificación");
  ok(d.historial.filter((h) => h.accion === CORRIGIO).length === 1 && t.includes(CORRIGIO), "historial: «Corrigió mientras estaba en revisión»");
  ok(!String(d.datos.firmaCliente || "") && d.historial.some((h) => h.accion.startsWith("Se anuló la firma del cliente")), "corregir anula la firma del cliente tomada en sitio");
  ok(s.notificaciones.some((n) => n.para === "supervisor" && n.docId === d0.id && n.texto.includes("corrigió")), "el revisor recibe el aviso «… corrigió … mientras estaba en revisión»");

  // Guardar sin cambios no registra nada
  await clic(p, "Editar");
  await p.waitForFunction(() => location.pathname.includes("/app/nuevo/reporte"), { timeout: 15000 });
  await sleep(900);
  await clic(p, "Guardar cambios");
  await p.waitForFunction(() => location.pathname.includes("/app/documentos/ver"), { timeout: 15000 });
  await sleep(600);
  s = await estado();
  ok(s.documentos.find((x) => x.id === d0.id).historial.filter((h) => h.accion === CORRIGIO).length === 1, "«Guardar cambios» sin cambios no agrega otro evento");

  // El revisor ve la versión corregida y la nota; aprueba
  await comoUsuario(p, "u-sup");
  await ir(urlDoc);
  t = await texto();
  const hoja = await p.evaluate(() => document.querySelector(".doc-print").innerText);
  ok(hoja.includes("Mantenimiento CCTV hornos corregido en revisión") && t.includes("lo corrigió mientras estaba en revisión"), "el revisor ve el contenido corregido y la nota de la corrección");
  ok(!(await botones()).some((x) => x === "Editar"), "el revisor no tiene «Editar» sobre lo ajeno");
  await clic(p, "Aprobar");
  ok((await h1()).includes("Aprobado"), "el revisor lo aprueba");

  // Ya revisado: el técnico no lo modifica (ni por la URL del generador)
  await comoUsuario(p, "u-tec1");
  await ir(urlDoc);
  t = await texto();
  ok(!(await botones()).some((x) => x === "Editar") && !t.includes("Puedes corregirlo mientras nadie lo haya revisado"), "aprobado: sin «Editar» ni la nota");
  await ir(`/app/nuevo/reporte?id=${d0.id}`);
  ok((await texto()).includes("Este documento no se puede editar"), "aprobado: el generador por URL queda bloqueado");

  // Rechazado: se edita como siempre (Guardar borrador / Enviar a revisión)
  await ir("/app/nuevo/reporte", 800);
  s = await estado();
  const dR = s.documentos.find((x) => x.tipo === "reporte" && x.estado === "rechazado" && x.autorId === "u-tec1");
  if (dR) {
    await ir(`/app/nuevo/reporte?id=${dR.id}`, 900);
    bs = await botones();
    ok(bs.some((x) => x.includes("Guardar borrador")) && bs.some((x) => x.includes("Enviar a revisión")) && !bs.some((x) => x === "Guardar cambios"), "rechazado: el generador mantiene «Guardar borrador» y «Enviar a revisión»");
  }

  // Mientras edita, el revisor lo aprueba desde otro equipo: el formulario se bloquea y no se guarda nada
  s = await estado();
  const d2 = s.documentos.find((x) => x.estado === "en_revision" && x.autorId === "u-tec1" && x.id !== d0.id);
  if (d2) {
    await ir(`/app/nuevo/${d2.tipo}?id=${d2.id}`, 900);
    ok((await botones()).some((x) => x === "Guardar cambios"), `${d2.codigo} (${d2.tipo}) en revisión abre el generador con «Guardar cambios»`);
    const p2 = await nuevaPagina(b, errores);
    await p2.goto(`${BASE}/acceso?modo=demo`, { waitUntil: "networkidle0" });
    await p2.evaluate(
      (k, id) => {
        const st = JSON.parse(localStorage.getItem(k));
        st.documentos = st.documentos.map((x) => (x.id === id ? { ...x, estado: "aprobado", historial: [...x.historial, { fecha: "2026-11-03T10:00:00", usuarioId: "u-sup", accion: "Aprobó" }] } : x));
        localStorage.setItem(k, JSON.stringify(st));
      },
      CLAVE,
      d2.id,
    );
    await sleep(900);
    ok((await texto()).includes("Este documento no se puede editar"), "si el revisor lo aprueba mientras se edita, el formulario se bloquea");
    await p2.close();
  }
  await p.close();
}

/**
 * Requerimiento (pedido de Magno): el técnico pide ítems con la tabla de la cotización sin lo
 * comercial y lo envía a revisión; la administración lo convierte en cotización (cliente, proyecto
 * e ítems precargados, precio de referencia del catálogo), una sola vez; el técnico y SST no convierten.
 */
/**
 * Relaciones cliente ↔ documentos ↔ proyectos (pedidos de Magno): el cliente nuevo escrito en un
 * requerimiento o en una entrega de EPP queda en el directorio y enlazado (y pasa a la cotización
 * al convertir el requerimiento); a un cliente sin proyectos se le crea uno con «＋ Proyecto nuevo»
 * desde el asistente del reporte (o desde el selector «Proyecto u obra») y el documento queda en él.
 */
async function relaciones(b, errores) {
  console.log("\n— Relaciones: cliente nuevo en requerimiento y EPP; proyecto nuevo desde el reporte");
  const p = await nuevaPagina(b, errores);
  p.setDefaultNavigationTimeout(120000);
  await p.setViewport({ width: 1440, height: 900 });
  await p.goto(`${BASE}/acceso?modo=demo`, { waitUntil: "networkidle0" });
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: "networkidle0" });
  const estado = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), CLAVE);
  const principal = () => p.evaluate(() => document.querySelector("main").innerText.replace(/\s+/g, " "));
  const ir = async (r, ms = 800) => {
    await p.goto(`${BASE}${r}`, { waitUntil: "networkidle0" });
    await sleep(ms);
  };
  const alDetalle = async () => {
    await p.waitForFunction(() => location.pathname.includes("/app/documentos/ver"), { timeout: 15000 });
    await sleep(700);
    return new URL(p.url()).searchParams.get("id");
  };
  const escribir = async (etiqueta, valor) => {
    await p.click(`main input[aria-label="${etiqueta}"]`);
    await p.type(`main input[aria-label="${etiqueta}"]`, valor);
  };
  await clic(p, "Técnico de campo");
  await p.waitForFunction(() => location.pathname.startsWith("/app"));
  await sleep(800);

  // 1. Requerimiento con un cliente nuevo escrito a mano: al enviarlo queda en el directorio y enlazado
  const CLI_RQ = "Constructora Ficticia Delta";
  await ir("/app/nuevo/requerimiento", 900);
  await responder(p, CLI_RQ);
  ok((await principal()).includes(`«${CLI_RQ}» es un cliente nuevo`), "requerimiento: avisa que el cliente nuevo queda en el directorio al guardar");
  await sinProyecto(p);
  await responder(p, "Bodega 3");
  await clic(p, "Materiales para ampliación de CCTV");
  await clic(p, "Instalación de cámara IP");
  await clic(p, "Continuar con 1");
  await p.evaluate((t) => {
    const a = document.querySelector("main form textarea");
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(a, t);
    a.dispatchEvent(new Event("input", { bubbles: true }));
  }, "2 unidades x Instalación de cámara IP");
  await clic(p, "Enviar", "form button");
  await clic(p, "Omitir");
  await clic(p, "Omitir");
  await clic(p, "Firmar ahora");
  await firmar(p);
  await clic(p, "Continuar");
  await clic(p, "Enviar a revisión");
  const rqId = await alDetalle();
  let s = await estado();
  const rq = s.documentos.find((d) => d.id === rqId);
  const cliRq = s.clientes.find((c) => c.nombre === CLI_RQ);
  ok(rq && cliRq && rq.clienteId === cliRq.id && cliRq.sitio === "Bodega 3", `requerimiento ${rq && rq.codigo}: el cliente nuevo queda en el directorio (con su sitio) y enlazado`);
  ok((await principal()).includes(`Guardé «${CLI_RQ}» en el directorio de clientes`), "requerimiento: el detalle avisa «Guardé … en el directorio de clientes»");

  // 2. La administración lo convierte: la cotización queda con el mismo cliente del directorio
  await comoUsuario(p, "u-adm");
  await ir("/app/clientes", 900);
  ok((await principal()).includes(CLI_RQ), "el cliente nuevo aparece en Clientes");
  await ir(`/app/nuevo/cotizacion?requerimiento=${rqId}`, 1200);
  const cliSel = await p.evaluate(() => document.querySelector("main select")?.selectedOptions[0]?.textContent ?? "");
  ok(cliSel.includes(CLI_RQ), "al convertirlo, la cotización llega con el cliente del directorio elegido");
  await clic(p, "Guardar borrador");
  const cotId = await alDetalle();
  s = await estado();
  const cot = s.documentos.find((d) => d.id === cotId);
  ok(cot && cot.origenId === rqId && cot.clienteId === cliRq.id && s.clientes.filter((c) => c.nombre === CLI_RQ).length === 1, "la cotización convertida queda enlazada al mismo cliente (sin duplicarlo)");

  // 3. Entrega de EPP con un cliente nuevo: queda en el directorio y enlazada; un área interna no
  await comoUsuario(p, "u-tec1");
  const CLI_EPP = "Hotel Ficticio Mar Azul";
  await ir("/app/nuevo/epp", 900);
  await responder(p, CLI_EPP);
  ok((await principal()).includes(`«${CLI_EPP}» es un cliente nuevo`), "EPP: avisa que el cliente nuevo queda en el directorio al guardar");
  await sinProyecto(p);
  await clic(p, "Guardar borrador");
  const eppId = await alDetalle();
  s = await estado();
  const ep = s.documentos.find((d) => d.id === eppId);
  const cliEpp = s.clientes.find((c) => c.nombre === CLI_EPP);
  ok(ep && cliEpp && ep.clienteId === cliEpp.id, `EPP ${ep && ep.codigo}: el cliente nuevo queda en el directorio y enlazado`);
  await ir("/app/nuevo/epp", 900);
  await clic(p, "Sede principal");
  await sinProyecto(p);
  await clic(p, "Guardar borrador");
  const sedeId = await alDetalle();
  s = await estado();
  ok(s.documentos.find((d) => d.id === sedeId)?.clienteId === "" && !s.clientes.some((c) => /sede principal/i.test(c.nombre)), "EPP para «Sede principal» (área interna): no crea un cliente");

  // 4. Reporte para un cliente nuevo (sin proyectos): «＋ Proyecto nuevo» destacado → nombre y sitio
  const CLI_RT = "Granja Ficticia El Roble";
  const PRY_RT = "Cerramiento eléctrico galpón 2";
  await ir("/app/nuevo/reporte", 900);
  await responder(p, CLI_RT);
  const destacado = await p.evaluate(() => [...document.querySelectorAll("main button")].find((x) => x.textContent.trim() === "＋ Proyecto nuevo")?.className.includes("ring-2") ?? false);
  ok(destacado && (await principal()).includes("aún no tiene proyectos"), "cliente sin proyectos: «＋ Proyecto nuevo» aparece destacado");
  await clic(p, "＋ Proyecto nuevo");
  await escribir("Nombre del proyecto nuevo", PRY_RT);
  await escribir("Sitio del proyecto nuevo", "Galpón 2");
  await clic(p, "Crear proyecto");
  ok((await principal()).includes(`Proyecto nuevo «${PRY_RT}»`) && (await principal()).includes("se crea activo al guardar"), "el asistente confirma que el proyecto se crea al guardar y sigue el flujo");
  await formatoSugerido(p);
  ok((await principal()).includes("¿Qué tipo de reporte es?"), "después del proyecto sigue la pregunta siguiente del reporte");
  await clic(p, "Guardar borrador");
  const rtId = await alDetalle();
  s = await estado();
  const rt = s.documentos.find((d) => d.id === rtId);
  const cliRt = s.clientes.find((c) => c.nombre === CLI_RT);
  const pry = s.proyectos.find((x) => x.id === rt?.proyectoId);
  ok(rt && cliRt && pry && rt.clienteId === cliRt.id && pry.clienteId === cliRt.id && pry.nombre === PRY_RT && pry.sitio === "Galpón 2" && pry.estado === "activo", `reporte ${rt && rt.codigo}: crea el cliente y el proyecto ${pry && pry.codigo} (activo) y lo enlaza a los dos`);
  ok(pry && pry.historial.some((e) => e.accion === `Creó el proyecto desde el reporte técnico ${rt.codigo}`) && s.auditoria.some((a) => a.accion === "Creó proyecto desde un formato" && a.detalle.includes(rt.codigo)), "queda en el historial del proyecto («Creó el proyecto desde el reporte RT-…») y en la auditoría");
  const det = await principal();
  ok(pry && det.includes(pry.codigo) && (await principal()).includes(`Creé el proyecto «${PRY_RT}»`), "el detalle del reporte muestra el proyecto y avisa que se creó");
  await ir(`/app/proyectos/ver?id=${pry && pry.id}`, 900);
  ok((await principal()).includes(rt.codigo) && (await principal()).includes(PRY_RT), "la página del proyecto lista el reporte");

  // 5. Desde el formulario: «＋ Proyecto nuevo…» en «Proyecto u obra» para un cliente del directorio
  await ir("/app/nuevo/reporte", 900);
  await p.select('main select[aria-label="Proyecto u obra"]', "").catch(() => {});
  await p.evaluate((nombre) => {
    const sel = [...document.querySelectorAll("main select")].find((x) => [...x.options].some((o) => o.textContent === nombre));
    const id = [...sel.options].find((o) => o.textContent === nombre).value;
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(sel, id);
    sel.dispatchEvent(new Event("change", { bubbles: true }));
  }, CLI_RT);
  await sleep(400);
  await p.select('main select[aria-label="Proyecto u obra"]', "__nuevo");
  await sleep(300);
  await escribir("Nombre del proyecto nuevo", "Iluminación perimetral");
  await clic(p, "Crear proyecto", "main form[aria-label='Proyecto nuevo'] button");
  const opcion = await p.evaluate(() => document.querySelector('main select[aria-label="Proyecto u obra"]').selectedOptions[0]?.textContent ?? "");
  ok(opcion.includes("Iluminación perimetral") && opcion.includes("se crea al guardar"), "formulario: el proyecto nuevo queda elegido (se crea al guardar)");
  await clic(p, "Guardar borrador");
  const rt2Id = await alDetalle();
  s = await estado();
  const rt2 = s.documentos.find((d) => d.id === rt2Id);
  const pry2 = s.proyectos.find((x) => x.id === rt2?.proyectoId);
  ok(rt2 && pry2 && pry2.nombre === "Iluminación perimetral" && pry2.clienteId === cliRt.id && s.proyectos.filter((x) => x.clienteId === cliRt.id).length === 2, "formulario: crea el segundo proyecto del cliente y enlaza el reporte");
  await p.close();
}

async function requerimiento(b, errores) {
  console.log("\n— Requerimiento: el técnico lo envía y la administración lo convierte en cotización");
  const p = await nuevaPagina(b, errores);
  // Las rutas nuevas tardan en compilar la primera vez en el servidor de desarrollo
  p.setDefaultNavigationTimeout(120000);
  await p.setViewport({ width: 1440, height: 900 });
  await p.goto(`${BASE}/acceso?modo=demo`, { waitUntil: "networkidle0" });
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: "networkidle0" });
  const hoja = () => p.evaluate(() => [...document.querySelectorAll(".doc-print")].map((h) => h.innerText.replace(/\s+/g, " ")).join(" | "));
  const principal = () => p.evaluate(() => document.querySelector("main").innerText.replace(/\s+/g, " "));
  const botones = () => p.evaluate(() => [...document.querySelectorAll("main button")].map((x) => x.textContent.trim()));
  const ir = async (r, ms = 600) => {
    await p.goto(`${BASE}${r}`, { waitUntil: "networkidle0" });
    await sleep(ms);
  };
  const leer = (id) => p.evaluate((k, i) => JSON.parse(localStorage.getItem(k)).documentos.find((d) => d.id === i), CLAVE, id);

  // 1. Técnico: «Nuevo requerimiento» en el menú; la hoja no tiene nada comercial
  await clic(p, "Técnico de campo");
  await p.waitForFunction(() => location.pathname.startsWith("/app"));
  await sleep(800);
  const menu = await p.evaluate(() => [...document.querySelectorAll("aside a")].map((a) => [a.getAttribute("href"), a.textContent.trim()]));
  ok(menu.some(([h, t]) => h === "/app/nuevo/requerimiento" && t.includes("Nuevo requerimiento")), "técnico: «Nuevo requerimiento» en el menú");
  await ir("/app/nuevo/requerimiento", 900);
  let h = await hoja();
  ok(h.includes("Requerimiento # RQ-") && h.includes("Andrés Camacho Ruiz"), "la hoja del requerimiento se ve con quien solicita prellenado");
  ok(!/Precio unitario|Subtotal|IVA|Condiciones comerciales|Vencimiento|Vendedor/.test(h), "la hoja no trae el encabezado ni lo comercial de la cotización");

  // 2. Asistente: cliente, proyecto, sitio, asunto, catálogo e ítems (uno fuera del catálogo)
  await clic(p, "Ladrillera Arcillas del Caribe");
  await clic(p, "PRY-001-26");
  await formatoSugerido(p);
  await clic(p, "Área de hornos");
  await clic(p, "Materiales para ampliación de CCTV");
  await clic(p, "Instalación de cámara IP");
  await clic(p, "Cableado UTP categoría 6");
  await clic(p, "Continuar con 2");
  await p.evaluate((t) => {
    const a = document.querySelector("main form textarea");
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(a, t);
    a.dispatchEvent(new Event("input", { bubbles: true }));
  }, "3 unidades x Instalación de cámara IP | Patio norte\n80 metros x Cableado UTP categoría 6\n1 x Switch PoE de 8 puertos | Gabinete del patio");
  await clic(p, "Enviar", "form button");
  await clic(p, "Omitir");
  await clic(p, "Omitir");
  await clic(p, "Continuar sin anexar");
  await clic(p, "Firmar ahora");
  await firmar(p);
  await clic(p, "Continuar");
  await sleep(300);
  h = await hoja();
  ok(h.includes("Ladrillera Arcillas del Caribe") && h.includes("PRY-001-26") && h.includes("Área de hornos") && h.includes("Switch PoE de 8 puertos") && h.includes("Patio norte") && h.includes("80,00"), "la tabla trae los 3 ítems con cantidad y observación");

  // 3. Enviar a revisión: sin «Convertir a cotización» para el técnico
  await clic(p, "Enviar a revisión");
  await p.waitForFunction(() => location.pathname.includes("/app/documentos/ver"), { timeout: 15000 });
  await sleep(700);
  const id = new URL(p.url()).searchParams.get("id");
  let req = await leer(id);
  ok(req && req.tipo === "requerimiento" && req.estado === "en_revision" && /^RQ-003-\d{2}$/.test(req.codigo) && JSON.stringify(req.datos.items.map((i) => [i.cantidad, i.unidad])) === JSON.stringify([[3, "Unidades"], [80, "Metros"], [1, "Unidades"]]) && req.datos.firmaSolicitante, `el técnico lo envía a revisión con consecutivo RQ y sus ítems (${req && req.codigo})`);
  ok(!(await botones()).some((t) => t.includes("Convertir a cotización")), "técnico: no ve «Convertir a cotización»");

  // 4. SST: lo revisa pero no lo convierte (no cotiza)
  await comoUsuario(p, "u-sup");
  await ir(`/app/documentos/ver?id=${id}`);
  let bt = await botones();
  ok(bt.some((t) => t.includes("Aprobar requerimiento")) && !bt.some((t) => t.includes("Convertir a cotización")), "SST: puede aprobarlo pero no convertirlo");

  // 5. Administración: convierte; la cotización llega con cliente, proyecto e ítems
  await comoUsuario(p, "u-adm");
  await ir(`/app/documentos/ver?id=${id}`);
  await clic(p, "Convertir a cotización");
  await p.waitForFunction(() => location.pathname.includes("/app/nuevo/cotizacion") && location.search.includes("requerimiento="), { timeout: 15000 });
  await sleep(900);
  h = await hoja();
  const t = await principal();
  ok(h.includes("Cotización #") && h.includes("Ladrillera Arcillas del Caribe") && h.includes("sistemas@arcillasdelcaribe.example"), "la cotización llega con el cliente y sus datos del directorio");
  ok(h.includes("Materiales para ampliación de CCTV") && h.includes("Instalación de cámara IP") && h.includes("120.000") && h.includes("6.500") && h.includes("Switch PoE de 8 puertos"), "trae los ítems con el precio de referencia del catálogo");
  ok(t.includes(`Desde el requerimiento ${req.codigo}`) && t.includes("Falta el precio de 1 ítem"), "avisa de dónde viene y cuántos precios faltan");
  ok(!h.includes("Patio norte"), "las observaciones internas del técnico no pasan a la cotización");
  const proyectoSel = await p.evaluate(() => [...document.querySelectorAll("main select")].map((s) => s.selectedOptions[0]?.textContent || "").join(" | "));
  ok(proyectoSel.includes("PRY-001-26"), "el proyecto queda elegido");
  await editarCampo(p, "Precio ítem 3", "380000");
  await clic(p, "Guardar borrador");
  await p.waitForFunction(() => location.pathname.includes("/app/documentos/ver"), { timeout: 15000 });
  await sleep(700);
  const cotId = new URL(p.url()).searchParams.get("id");
  const cot = await leer(cotId);
  req = await leer(id);
  ok(cot && cot.tipo === "cotizacion" && cot.origenId === id && cot.proyectoId === "p-1" && JSON.stringify(cot.datos.items.map((i) => i.precioUnitario)) === JSON.stringify([120000, 6500, 380000]), `la cotización ${cot && cot.codigo} queda enlazada al requerimiento, con los precios`);
  const conv = req.historial.find((e) => e.accion === "Convertido en cotización");
  ok(req.estado === "cerrado" && req.historial.some((e) => e.accion === "Aprobó") && conv && conv.detalle === cot.codigo, "convertirlo lo aprueba y lo deja atendido con el evento en el historial");
  ok((await principal()).includes(`Viene del requerimiento ${req.codigo}`), "la cotización muestra el requerimiento de origen");

  // 6. No se convierte dos veces
  await ir(`/app/documentos/ver?id=${id}`);
  ok((await principal()).includes(`Convertido en la cotización ${cot.codigo}`) && (await principal()).includes("Atendido"), "el requerimiento muestra la cotización y el estado «Atendido»");
  ok(!(await botones()).some((x) => x.includes("Convertir a cotización")), "ya convertido: sin «Convertir a cotización»");
  await ir(`/app/nuevo/cotizacion?requerimiento=${id}`);
  ok((await principal()).includes(`ya se convirtió en la cotización ${cot.codigo}`) && (await principal()).includes(`Ver la cotización ${cot.codigo}`), "por URL: avisa que ya se convirtió y lleva a la cotización existente");

  // 7. Técnico: ve que se atendió, no convierte ni abre la cotización
  await comoUsuario(p, "u-tec1");
  await ir(`/app/documentos/ver?id=${id}`);
  ok((await principal()).includes("ya lo convirtió en cotización") && !(await botones()).some((x) => x.includes("Convertir a cotización")), "técnico: ve que se convirtió, sin el botón");
  await ir(`/app/nuevo/cotizacion?requerimiento=${id}`);
  ok((await principal()).includes("Acceso restringido"), "técnico: la conversión por URL está restringida");

  // 8. Eliminar el borrador de la cotización: el requerimiento vuelve a quedar por cotizar
  await comoUsuario(p, "u-adm");
  await ir(`/app/documentos/ver?id=${cotId}`);
  await p.evaluate(() => document.querySelector('main button[aria-label="Eliminar"]').click());
  await sleep(700);
  req = await leer(id);
  ok(req.estado === "aprobado" && !(await leer(cotId)), "al eliminar el borrador de la cotización, el requerimiento vuelve a aprobado");
  await ir(`/app/documentos/ver?id=${id}`);
  ok((await botones()).some((x) => x.includes("Convertir a cotización")), "y se puede convertir de nuevo");

  // 9. Semilla: RQ-001-26 ya convertido en COT-003-26
  await ir("/app/documentos/ver?id=d-rq-1");
  ok((await principal()).includes("Convertido en la cotización COT-003-26"), "semilla: RQ-001-26 enlazado a COT-003-26");

  // 10. Requerimiento propio de la administración (caso de Magno): no se lo aprueba, pero sí lo convierte
  const propioId = "d-rq-propio";
  await p.evaluate(
    (k, i, nuevo) => {
      const s = JSON.parse(localStorage.getItem(k));
      const base = s.documentos.find((d) => d.id === i);
      s.documentos.unshift({ ...base, id: nuevo, codigo: "RQ-099-26", consecutivo: 99, autorId: "u-adm", estado: "en_revision", historial: [{ fecha: new Date().toISOString(), usuarioId: "u-adm", accion: "Envió a revisión" }] });
      localStorage.setItem(k, JSON.stringify(s));
    },
    CLAVE,
    id,
    propioId,
  );
  await ir(`/app/documentos/ver?id=${propioId}`);
  bt = await botones();
  ok(bt.some((x) => x.includes("Convertir a cotización")) && !bt.some((x) => x.includes("Aprobar requerimiento")), "admin: en su propio requerimiento en revisión ve «Convertir a cotización» (no «Aprobar»)");
  ok((await principal()).includes("al guardarla, el requerimiento queda aprobado y atendido"), "admin: la pista explica que convertirlo lo aprueba");
  const avisosAntes = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)).notificaciones.length, CLAVE);
  await clic(p, "Convertir a cotización");
  await p.waitForFunction(() => location.pathname.includes("/app/nuevo/cotizacion") && location.search.includes("requerimiento="), { timeout: 15000 });
  await sleep(900);
  ok((await principal()).includes("Desde el requerimiento RQ-099-26"), "admin: abre la cotización desde su propio requerimiento");
  await editarCampo(p, "Precio ítem 3", "380000");
  await clic(p, "Guardar borrador");
  await p.waitForFunction(() => location.pathname.includes("/app/documentos/ver"), { timeout: 15000 });
  await sleep(700);
  const cotPropia = await leer(new URL(p.url()).searchParams.get("id"));
  const rqPropio = await leer(propioId);
  const avisosDespues = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)).notificaciones.length, CLAVE);
  ok(cotPropia && cotPropia.origenId === propioId && rqPropio.estado === "cerrado" && rqPropio.historial.some((e) => e.accion === "Aprobó" && e.usuarioId === "u-adm") && rqPropio.historial.some((e) => e.accion === "Convertido en cotización" && e.detalle === cotPropia.codigo), `admin: su requerimiento queda aprobado y atendido con la cotización ${cotPropia && cotPropia.codigo}`);
  ok(avisosDespues === avisosAntes, "admin: sin aviso a sí mismo al convertir su propio requerimiento");
  await ir(`/app/documentos/ver?id=${propioId}`);
  ok(!(await botones()).some((x) => x.includes("Convertir a cotización")), "admin: su requerimiento ya convertido no se convierte dos veces");
  await p.close();
}

/**
 * Clientes por tipo de persona (pedido de Magno): jurídica (NIT) o natural (cédula), filtro
 * «Todos · Jurídicos · Naturales» con sus cuentas, insignia en cada tarjeta y sin «· ·» ni puntos
 * sueltos cuando faltan el contacto, el cargo o el teléfono. Servicio que se le carga (GPS vehicular,
 * Internet, Asistencia técnica o Ningún servicio) con su valor en COP: crear, validar, editar,
 * filtrar y que el técnico no lo vea. Datos ficticios. CAPTURAS_CLIENTES=dir guarda el formulario a 390 px.
 */
async function clientes(b, errores) {
  console.log("\n— Clientes: persona jurídica o natural, sin separadores sueltos");
  const p = await nuevaPagina(b, errores);
  await p.setViewport({ width: 1440, height: 900 });
  await p.goto(`${BASE}/acceso?modo=demo`, { waitUntil: "networkidle0" });
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: "networkidle0" });
  await clic(p, "Administrador");
  await p.waitForFunction(() => location.pathname.startsWith("/app"));
  await sleep(800);
  const estado = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), CLAVE);
  const ir = async (r, ms = 600) => {
    await p.goto(`${BASE}${r}`, { waitUntil: "networkidle0" });
    await sleep(ms);
  };
  const tarjetas = () =>
    p.evaluate(() =>
      [...document.querySelectorAll('main button[aria-label^="Editar"]')].map((x) => ({ nombre: x.getAttribute("aria-label").slice(7), texto: x.innerText, tipo: x.querySelector("[data-tipo-persona]")?.getAttribute("data-tipo-persona") })),
    );
  const pestanas = () => p.evaluate(() => [...document.querySelectorAll('main [role=tablist][aria-label="Tipo de cliente"] [role=tab]')].map((x) => x.textContent.replace(/\s+/g, " ").trim()));
  const huerfanos = /·\s*·|^\s*·|·\s*$/m;

  // Clientes con datos vacíos o con un punto (como DAGAR S.A.S, Fortox o VS TURBACO en la empresa real)
  await p.evaluate((k) => {
    const st = JSON.parse(localStorage.getItem(k));
    const vacio = { direccion: "", contacto: "", cargo: "", correo: "", telefono: "", sitio: "" };
    st.clientes.push({ ...vacio, id: "c-sin-datos", nombre: "Distribuidora Ficticia Uno S.A.S", nit: "901.000.111" });
    st.clientes.push({ ...vacio, id: "c-puntos", nombre: "Vigilancia Inventada Dos", nit: "", contacto: ".", cargo: "-", telefono: ".", direccion: "Calle Falsa 123" });
    localStorage.setItem(k, JSON.stringify(st));
  }, CLAVE);
  await ir("/app/clientes");
  const total = (await estado()).clientes.length;
  let pt = await pestanas();
  ok(pt[0] === `Todos ${total}` && pt[1] === `Jurídicos ${total}` && pt[2] === "Naturales 0", `los clientes de antes cuentan como jurídicos (${pt.join(" | ")})`);
  let t = await tarjetas();
  const sinDatos = t.find((x) => x.nombre === "Distribuidora Ficticia Uno S.A.S");
  const puntos = t.find((x) => x.nombre === "Vigilancia Inventada Dos");
  ok(sinDatos && sinDatos.texto.includes("NIT 901.000.111") && !huerfanos.test(sinDatos.texto), `sin contacto ni cargo: solo «NIT 901.000.111», sin «· ·» (${sinDatos && JSON.stringify(sinDatos.texto)})`);
  ok(puntos && puntos.texto.includes("Calle Falsa 123") && !/^\s*[.\-·]\s*$/m.test(puntos.texto) && !puntos.texto.includes(" · ."), `datos con un punto: no quedan líneas ni puntos sueltos (${puntos && JSON.stringify(puntos.texto)})`);
  ok(t.every((x) => !huerfanos.test(x.texto)), "ninguna tarjeta tiene separadores huérfanos");
  ok(t.length > 0 && t.every((x) => x.tipo === "juridica") && t[0].texto.includes("Jurídica"), "cada tarjeta lleva su insignia de tipo");

  // Nuevo cliente persona natural: las etiquetas pasan a «Nombre completo» y «Cédula»
  await clic(p, "Nuevo cliente");
  const etiquetas = () => p.evaluate(() => [...document.querySelectorAll("main form label > span")].slice(0, 2).map((x) => x.textContent.trim()));
  ok(JSON.stringify(await etiquetas()) === JSON.stringify(["Razón social", "NIT"]), "persona jurídica por defecto: «Razón social» y «NIT»");
  await clic(p, "Persona natural", "main form [role=radio]");
  await sleep(150);
  ok(JSON.stringify(await etiquetas()) === JSON.stringify(["Nombre completo", "Cédula"]), "persona natural: «Nombre completo» y «Cédula»");
  const campos = await p.$$("main form input");
  await campos[0].type("Rosa Inventada Pérez");
  await campos[1].type("1.234.567.890");
  await clic(p, "Guardar", "form button[type=submit]");
  await sleep(300);
  const rosa = (await estado()).clientes.find((c) => c.nombre === "Rosa Inventada Pérez");
  ok(rosa && rosa.tipoPersona === "natural" && rosa.nit === "1.234.567.890", "se guarda como persona natural con su cédula en el mismo campo");
  pt = await pestanas();
  ok(pt[0] === `Todos ${total + 1}` && pt[2] === "Naturales 1", `las pestañas cuentan por tipo (${pt.join(" | ")})`);
  t = await tarjetas();
  const tr = t.find((x) => x.nombre === "Rosa Inventada Pérez");
  ok(tr && tr.tipo === "natural" && tr.texto.includes("Natural") && tr.texto.includes("C.C. 1.234.567.890") && !tr.texto.includes("NIT"), `su tarjeta: insignia «Natural» y «C.C.» (${tr && JSON.stringify(tr.texto)})`);
  const encabezados = await p.evaluate(() => [...document.querySelectorAll("main h2")].map((h) => h.textContent.trim()));
  ok(encabezados.some((h) => /^Personas jurídicas/.test(h)) && encabezados.some((h) => /^Personas naturales · 1/.test(h)), `en «Todos» salen clasificados (${encabezados.join(" | ")})`);
  ok(t.findIndex((x) => x.tipo === "natural") > t.map((x) => x.tipo).lastIndexOf("juridica"), "jurídicos primero y luego naturales");

  // Filtrar por tipo
  await clic(p, "Naturales", "main [role=tab]");
  await sleep(250);
  t = await tarjetas();
  ok(t.length === 1 && t[0].nombre === "Rosa Inventada Pérez", "«Naturales» muestra solo las personas naturales");
  await clic(p, "Jurídicos", "main [role=tab]");
  await sleep(250);
  t = await tarjetas();
  ok(t.length === Math.min(total, 20) && t.every((x) => x.tipo === "juridica"), "«Jurídicos» muestra solo las jurídicas");

  // Reabrir: conserva el tipo; se puede cambiar
  await clic(p, "Todos", "main [role=tab]");
  await sleep(250);
  await clic(p, "Rosa Inventada Pérez", "main button[aria-label]");
  ok(await p.evaluate(() => document.querySelector('main form [role=radio][aria-checked="true"]')?.textContent.includes("Persona natural")), "al editar conserva «Persona natural»");
  await clic(p, "Persona jurídica", "main form [role=radio]");
  await clic(p, "Guardar", "form button[type=submit]");
  await sleep(300);
  ok((await estado()).clientes.find((c) => c.id === rosa.id).tipoPersona === "juridica", "se puede cambiar el tipo de persona");

  // Detalle de proyecto con cliente sin contacto ni cargo: sin «·» suelto
  await p.evaluate((k) => {
    const st = JSON.parse(localStorage.getItem(k));
    const c = st.clientes.find((x) => x.id === st.proyectos[0].clienteId);
    c.contacto = "";
    c.cargo = "";
    localStorage.setItem(k, JSON.stringify(st));
  }, CLAVE);
  const pid = (await estado()).proyectos[0].id;
  await ir(`/app/proyectos/ver?id=${pid}`);
  ok(!(await p.evaluate(() => document.querySelector("main").innerText.includes("Contacto del cliente"))), "proyecto: sin contacto ni cargo no queda la línea con «·» suelto");

  // ── Servicio que se le carga (pedido de Magno): GPS vehicular, Internet, Asistencia técnica o Ningún servicio, con su valor
  const plano = (x) => (x || "").replace(/\s+/g, " ");
  const dir = process.env.CAPTURAS_CLIENTES || "";
  if (dir) fs.mkdirSync(dir, { recursive: true });
  const radioServicio = (et) => clic(p, et, 'main form [role=radiogroup][aria-label="Tipo de servicio"] [role=radio]');
  const valorCampo = () => p.evaluate(() => document.querySelector("#valor-servicio")?.value ?? null);
  const escribirValor = async (v) => {
    await p.focus("#valor-servicio");
    await p.evaluate(() => document.querySelector("#valor-servicio").select());
    await p.keyboard.press("Backspace");
    await p.type("#valor-servicio", v);
  };
  await ir("/app/clientes");
  t = await p.evaluate(() => [...document.querySelectorAll('main button[aria-label^="Editar"]')].map((x) => ({ nombre: x.getAttribute("aria-label").slice(7), texto: x.innerText, servicio: x.querySelector("[data-servicio]")?.getAttribute("data-servicio") || "ninguno" })));
  const bahia = t.find((x) => x.nombre === "Centro Logístico Bahía");
  ok(bahia && bahia.servicio === "gps_vehicular" && plano(bahia.texto).includes("GPS vehicular · $ 85.000 /mes"), `la tarjeta muestra el servicio y su valor (${bahia && JSON.stringify(plano(bahia.texto))})`);
  ok(t.some((x) => x.servicio === "ninguno" && !/Ningún servicio|\$/.test(x.texto)), "un cliente sin servicio (de antes) no lleva etiqueta ni valor");

  // Filtro por servicio
  await p.select('main select[aria-label="Filtrar por servicio"]', "gps_vehicular");
  await sleep(250);
  t = await tarjetas();
  ok(t.length >= 1 && t.every((x) => x.texto.includes("GPS vehicular")), `«GPS vehicular» deja solo esos clientes (${t.map((x) => x.nombre).join(", ")})`);
  await p.select('main select[aria-label="Filtrar por servicio"]', "ninguno");
  await sleep(250);
  t = await tarjetas();
  ok(t.length >= 1 && t.every((x) => !x.texto.includes("$")), "«Ningún servicio» deja los clientes sin valor (incluidos los de antes)");
  await p.select('main select[aria-label="Filtrar por servicio"]', "todos");
  await sleep(250);

  // Nuevo cliente con servicio: valor obligatorio, formato COP y mensual por defecto
  await clic(p, "Nuevo cliente");
  ok(await p.evaluate(() => document.querySelector('main form [aria-label="Tipo de servicio"] [aria-checked="true"]')?.textContent.includes("Ningún servicio")), "por defecto: «Ningún servicio»");
  ok((await valorCampo()) === null, "sin servicio no se pide el valor");
  await (await p.$$("main form input"))[0].type("Transportes Ficticios Seis S.A.S.");
  await radioServicio("GPS vehicular");
  ok((await valorCampo()) === "", "con servicio aparece el campo «Valor del servicio (COP)»");
  ok((await p.evaluate(() => document.querySelector('main form select[aria-label="Periodicidad del servicio"]')?.value)) === "mensual", "periodicidad mensual por defecto");
  const nAntes = (await estado()).clientes.length;
  await clic(p, "Guardar", "form button[type=submit]");
  await sleep(250);
  const alerta = await p.evaluate(() => document.querySelector("#error-servicio")?.textContent || "");
  ok(alerta.includes("Escribe el valor del servicio de GPS vehicular") && (await estado()).clientes.length === nAntes, `sin valor no se guarda y lo dice en español («${alerta}»)`);
  ok(await p.evaluate(() => document.activeElement?.id === "valor-servicio" && document.querySelector("#valor-servicio").getAttribute("aria-invalid") === "true"), "el foco va al valor, marcado como inválido");
  await escribirValor("0");
  await clic(p, "Guardar", "form button[type=submit]");
  await sleep(250);
  ok((await estado()).clientes.length === nAntes && (await p.evaluate(() => !!document.querySelector("#error-servicio"))), "valor $ 0: tampoco se guarda");
  await escribirValor("1250000");
  ok((await valorCampo()) === "1.250.000", `el valor se ve con puntos de miles (${await valorCampo()})`);
  if (dir) {
    await p.setViewport({ width: 390, height: 844 });
    await sleep(300);
    await p.evaluate(() => document.querySelector('main form [aria-label="Tipo de servicio"]').scrollIntoView({ block: "center" }));
    await sleep(200);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "390 px: el formulario con servicio no se desborda");
    await p.screenshot({ path: path.join(dir, "cliente-servicio-390.png"), fullPage: false });
    await p.setViewport({ width: 1440, height: 900 });
    await sleep(200);
  }
  await clic(p, "Guardar", "form button[type=submit]");
  await sleep(300);
  let seis = (await estado()).clientes.find((c) => c.nombre === "Transportes Ficticios Seis S.A.S.");
  ok(seis && seis.servicio === "gps_vehicular" && seis.valorServicio === 1250000 && seis.periodicidadServicio === "mensual", `se guarda GPS vehicular, $ 1.250.000, mensual (${seis && JSON.stringify([seis.servicio, seis.valorServicio, seis.periodicidadServicio])})`);
  t = await tarjetas();
  ok(plano(t.find((x) => x.nombre === "Transportes Ficticios Seis S.A.S.")?.texto).includes("GPS vehicular · $ 1.250.000 /mes"), "su tarjeta: «GPS vehicular · $ 1.250.000 /mes»");

  // Editar: otro servicio, valor y periodicidad; luego quitarle el servicio
  await clic(p, "Transportes Ficticios Seis S.A.S.", "main button[aria-label]");
  ok((await valorCampo()) === "1.250.000" && (await p.evaluate(() => document.querySelector('main form [aria-label="Tipo de servicio"] [aria-checked="true"]')?.textContent.includes("GPS vehicular"))), "al editar conserva servicio y valor");
  await radioServicio("Internet");
  await escribirValor("99.000");
  await p.select('main form select[aria-label="Periodicidad del servicio"]', "anual");
  await clic(p, "Guardar", "form button[type=submit]");
  await sleep(300);
  seis = (await estado()).clientes.find((c) => c.id === seis.id);
  ok(seis.servicio === "internet" && seis.valorServicio === 99000 && seis.periodicidadServicio === "anual", `se cambia a Internet, $ 99.000, anual (${JSON.stringify([seis.servicio, seis.valorServicio, seis.periodicidadServicio])})`);
  ok(plano((await tarjetas()).find((x) => x.nombre === "Transportes Ficticios Seis S.A.S.")?.texto).includes("Internet · $ 99.000 /año"), "su tarjeta: «Internet · $ 99.000 /año»");
  await clic(p, "Transportes Ficticios Seis S.A.S.", "main button[aria-label]");
  await radioServicio("Ningún servicio");
  ok((await valorCampo()) === null, "«Ningún servicio» oculta el valor");
  await clic(p, "Guardar", "form button[type=submit]");
  await sleep(300);
  seis = (await estado()).clientes.find((c) => c.id === seis.id);
  ok(seis.servicio === "ninguno" && seis.valorServicio === undefined && seis.periodicidadServicio === undefined, "sin servicio se guarda sin valor ni periodicidad");

  // Ficha del proyecto: la administración ve el servicio del cliente; el técnico, no
  const pBahia = (await estado()).proyectos.find((x) => x.clienteId === "c-puerto" && x.estado === "activo");
  await ir(`/app/proyectos/ver?id=${pBahia.id}`);
  ok(plano(await p.evaluate(() => document.querySelector("main").innerText)).includes("Servicio del cliente GPS vehicular · $ 85.000 /mes"), "proyecto: la administración ve «Servicio del cliente»");
  await comoUsuario(p, "u-tec2");
  await ir(`/app/proyectos/ver?id=${pBahia.id}`);
  let txt = plano(await p.evaluate(() => document.querySelector("main").innerText));
  ok(!txt.includes("Servicio del cliente") && !txt.includes("85.000"), "proyecto: el técnico no ve el servicio ni el valor");
  await ir("/app/clientes");
  ok((await p.evaluate(() => document.querySelector("main").innerText)).includes("Acceso restringido"), "el técnico no entra al directorio (no ve ni pone el valor)");
  await ir("/app/nuevo/reporte", 900);
  txt = plano(await p.evaluate(() => document.body.innerText));
  ok(!txt.includes("85.000") && !txt.includes("Valor del servicio"), "el asistente del técnico no muestra el valor del servicio");
  await p.close();
}

/**
 * Acta de entrega de Fortox (FORMA 7PA/F1-13): formato propio del cliente. El técnico la diligencia
 * con el asistente para un cliente ficticio (aviso «Este formato es de Fortox», pero sigue), con
 * materiales, zonas y usuarios en bloque; las claves del panel quedan enmascaradas y solo el autor,
 * la coordinación y la administración las revelan; el cliente nunca las ve; /imprimir: 2 hojas carta,
 * marca ControlOne en la demo y sin degradados. Datos y claves ficticios.
 */
async function acta(b, errores) {
  console.log("\n— Acta de entrega (Vigía): asistente, claves enmascaradas, permisos e impresión");
  const p = await nuevaPagina(b, errores);
  await p.evaluateOnNewDocument(() => {
    window.print = () => {};
  });
  p.setDefaultNavigationTimeout(120000);
  await p.setViewport({ width: 1440, height: 900 });
  await p.goto(`${BASE}/acceso?modo=demo`, { waitUntil: "networkidle0" });
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: "networkidle0" });
  const CLAVES = ["9137", "8642", "7315", "2468"];
  const hoja = () => p.evaluate(() => [...document.querySelectorAll(".doc-print")].map((h) => h.innerText.replace(/\s+/g, " ")).join(" | "));
  const html = () => p.evaluate(() => document.documentElement.outerHTML);
  const conClave = async () => {
    const h = await html();
    return CLAVES.filter((c) => h.includes(c));
  };
  const ir = async (r, ms = 700) => {
    await p.goto(`${BASE}${r}`, { waitUntil: "networkidle0" });
    await sleep(ms);
  };
  const estado = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), CLAVE);
  const escribir = async (sel, texto) => {
    await p.click(sel, { clickCount: 3 });
    await p.type(sel, texto);
  };
  const bloque = async (texto) => {
    await p.evaluate((t) => {
      const a = document.querySelector("main form textarea");
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(a, t);
      a.dispatchEvent(new Event("input", { bubbles: true }));
    }, texto);
    await clic(p, "Enviar", "form button");
  };
  const mostrar = (etiqueta) => p.evaluate((e) => !!document.querySelector(`.doc-print button[aria-label="Mostrar ${e}"]`), etiqueta);

  // 1. Técnico: en el menú como «Acta de entrega (Fortox)»
  await clic(p, "Técnico de campo");
  await p.waitForFunction(() => location.pathname.startsWith("/app"));
  await sleep(800);
  const menu = await p.evaluate(() => [...document.querySelectorAll("aside a")].map((a) => [a.getAttribute("href"), a.textContent.trim()]));
  ok(menu.some(([h, t]) => h === "/app/nuevo/acta" && t.includes("Acta de entrega (Vigía)")), "técnico: «Acta de entrega (Vigía)» en el menú");
  await ir("/app/nuevo/acta", 1200);
  let h = await hoja();
  ok(h.includes("PROGRAMACIÓN Y ACTA DE ENTREGA DEL SISTEMA DE SEGURIDAD ELECTRÓNICA") && h.includes("REGISTRO DE USUARIOS ACTIVOS") && h.includes("FORMA: VG-AE-13") && h.includes("PBX: (601) 555 0101"), "la hoja replica el acta de Fortox (dos hojas, sedes y FORMA)");
  ok((await p.evaluate(() => document.querySelectorAll(".doc-print").length)) === 2, "el acta tiene dos hojas");
  ok(!(await p.evaluate(() => document.querySelector("main").innerText)).includes("¿Con qué formato sale"), "no pregunta el formato: es de Fortox");

  // 2. Cliente ficticio que no es de Fortox: avisa y deja seguir
  await responder(p, "Panadería La Espiga Ficticia");
  await clic(p, "Sin proyecto");
  const aviso = await p.evaluate(() => document.querySelector("[data-aviso-dueno]")?.textContent || "");
  ok(aviso.includes("Este formato es de Vigía"), `cliente que no es de Fortox: avisa «Este formato es de Vigía» (${aviso.slice(0, 60)}…)`);
  await clic(p, "Cliente Nuevo");
  await clic(p, "Cartagena");
  await clic(p, String(new Date().getFullYear()));
  await responder(p, "10234");
  await clic(p, "Omitir");
  await responder(p, "Calle 30 # 4-15, Cartagena");
  await responder(p, "Getsemaní");
  await responder(p, "3005550101");
  await clic(p, "Omitir");
  await responder(p, "Rosa Inventada Pérez");
  await responder(p, "Administradora");
  await clic(p, "DSC PowerSeries Neo HS2032");
  await clic(p, "GPRS (Sim Card)");
  await responder(p, "3105550000");
  await clic(p, "Línea telefónica");
  await clic(p, "Cada 24 horas");
  // Claves del panel: campos de contraseña y en el chat solo «ocultas»
  ok((await p.evaluate(() => document.querySelector('main input[aria-label="Clave maestra"]')?.type)) === "password", "la clave maestra se escribe en un campo de contraseña");
  await p.type('main input[aria-label="Clave maestra"]', CLAVES[0]);
  await p.type('main input[aria-label="Clave de instalador"]', CLAVES[1]);
  await clic(p, "Guardar claves");
  await bloque("Sensor de movimiento PIR | 4 | 4 | 0\nContacto magnético | 6 | 5 | 1\nSirena 30 W | 1 | 1");
  await clic(p, "Alarma");
  await clic(p, "CCTV");
  await clic(p, "Continuar con 2");
  await bloque("1 | Panadería\n2 | Bodega");
  await bloque("1 | 2 | Puerta principal | 1\n2 | 1 | Sensor salón | 1\n3 | 1 | Bodega trasera | 2");
  await clic(p, "Unidad nueva");
  await bloque("Rosa Inventada Pérez | Administradora | 01 | 6055550101 | 3005550101\nMario Ficticio Ruiz | Panadero | 02 | | 3005550202");
  await p.type('main input[aria-label="Clave telefónica de Rosa Inventada Pérez"]', CLAVES[2]);
  await p.type('main input[aria-label="Clave telefónica de Mario Ficticio Ruiz"]', CLAVES[3]);
  await clic(p, "Guardar claves");
  await clic(p, "Lunes");
  await clic(p, "Sábado");
  await clic(p, "Continuar con 2");
  await clic(p, "Lunes");
  await clic(p, "Continuar con 1");
  await clic(p, "Manejo del sistema de Seguridad Electrónica");
  await clic(p, "Continuar con 1");
  await clic(p, "Omitir");
  await clic(p, "Llamar primero al contacto");
  ok((await p.evaluate(() => document.querySelector('main input[aria-label="Nombre de quien firma"]')?.value)) === "Rosa Inventada Pérez", "la firma propone al contacto como quien firma");
  await p.type('main input[aria-label="C.C. de quien firma"]', "1000000099");
  await clic(p, "El cliente firma ahora");
  await firmar(p);
  await clic(p, "Continuar");
  await clic(p, "Andrés Camacho Ruiz");
  await sleep(400);
  await clic(p, "Firmar ahora");
  await firmar(p);
  await clic(p, "Continuar");
  await sleep(400);
  const chat = await p.evaluate(() => [...document.querySelectorAll("main")].map((x) => x.innerText).join(" "));
  ok(chat.includes("registrada(s) (ocultas)") && !CLAVES.some((c) => chat.includes(c)), "el chat no repite ninguna clave");
  h = await hoja();
  ok(h.includes("Panadería La Espiga Ficticia") && h.includes("Puerta principal") && h.includes("Sensor de movimiento PIR") && h.includes("Mario Ficticio Ruiz") && h.includes("Bodega"), "la hoja trae cliente, materiales, zonas, particiones y usuarios");
  ok(!CLAVES.some((c) => h.includes(c)) && (h.match(/●●●●/g) || []).length === 4, "en el formulario las 4 claves salen enmascaradas (●●●●)");
  ok(await mostrar("Clave Maestra"), "el autor tiene «Mostrar» en sus claves");
  await p.evaluate(() => document.querySelector('.doc-print button[aria-label="Mostrar Clave Maestra"]').click());
  await sleep(200);
  ok((await hoja()).includes(CLAVES[0]), "«Mostrar» revela la clave maestra al autor");

  // 3. Enviar a revisión
  await clic(p, "Enviar a revisión");
  await p.waitForFunction(() => location.pathname.includes("/app/documentos/ver"), { timeout: 20000 });
  await sleep(800);
  const id = new URL(p.url()).searchParams.get("id");
  let s = await estado();
  let d = s.documentos.find((x) => x.id === id);
  ok(d && d.tipo === "acta" && d.estado === "en_revision" && /^ACT-001-\d{2}$/.test(d.codigo) && d.variante === "fortox", `se envía a revisión como ${d && d.codigo} con el formato de Fortox`);
  ok(d && d.datos.claveMaestra === CLAVES[0] && d.datos.usuarios.map((u) => u.claveTelefonica).join(",") === `${CLAVES[2]},${CLAVES[3]}` && d.datos.zonas.length === 3 && d.datos.materiales.length === 3 && d.datos.cedulaFirmaCliente === "1000000099", "guarda claves, zonas, materiales y la C.C. de quien firma");
  ok(s.clientes.some((c) => c.nombre === "Panadería La Espiga Ficticia" && c.direccion.includes("Calle 30")), "el cliente nuevo queda en el directorio con sus datos");
  ok(!CLAVES.some((c) => JSON.stringify([s.notificaciones, s.auditoria]).includes(c)), "ni los avisos ni la auditoría llevan claves");
  ok(!(await conClave()).length, "detalle del autor: claves enmascaradas en la página");
  ok(await mostrar("Clave Maestra"), "detalle del autor: con «Mostrar»");
  // Búsqueda: escribir una clave no encuentra el acta
  await ir(`/app/documentos?q=${CLAVES[0]}`);
  await p.evaluate((c) => {
    const i = [...document.querySelectorAll("main input")].find((x) => /buscar/i.test(x.placeholder || ""));
    if (i) {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(i, c);
      i.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }, CLAVES[0]);
  await sleep(500);
  ok(!(await p.evaluate(() => document.querySelector("main").innerText)).includes(d.codigo), "buscar una clave no encuentra el acta");

  // 4. Otro técnico no la ve; la coordinación la revela y la aprueba
  await comoUsuario(p, "u-tec2");
  await ir(`/app/documentos/ver?id=${id}`);
  ok(!(await conClave()).length && !(await p.evaluate(() => document.querySelector(".doc-print"))), "otro técnico no ve el acta ni sus claves");
  await comoUsuario(p, "u-sup");
  await ir(`/app/documentos/ver?id=${id}`);
  ok(!(await conClave()).length && (await mostrar("Clave Maestra")), "coordinación: enmascaradas, con «Mostrar»");
  await p.evaluate(() => document.querySelector('.doc-print button[aria-label="Mostrar Clave telefónica 1"]').click());
  await sleep(200);
  ok((await hoja()).includes(CLAVES[2]), "coordinación: revela la clave telefónica");
  await clic(p, "Aprobar acta");
  await sleep(500);
  ok((await p.evaluate(() => document.querySelector("main").innerText)).includes("Aprobada"), "la coordinación aprueba el acta");

  // 5. Administración: la ve en Documentos e imprime 2 hojas carta con las claves
  await comoUsuario(p, "u-adm");
  await ir("/app/documentos");
  ok((await p.evaluate(() => document.querySelector("main").innerText)).includes(d.codigo), "la administración ve el acta en Documentos");
  await ir(`/imprimir?doc=${id}&volver=/app/documentos`);
  await p.waitForSelector("[data-impresion-lista]", { timeout: 20000 });
  h = await hoja();
  ok(h.includes(CLAVES[0]) && h.includes(CLAVES[1]) && h.includes(CLAVES[2]) && !h.includes("Mostrar"), "/imprimir (administración): el acta impresa lleva las claves");
  const logo = await p.evaluate(() => [...document.querySelectorAll(".doc-print img")].map((i) => i.getAttribute("src") || ""));
  ok(logo.some((x) => x.includes("controlone-logo")) && !logo.some((x) => /fortox-logo|sotec-logo/.test(x)), "/imprimir en la demo: marca ControlOne, sin el logo de Fortox ni de SOTEC");
  ok(await p.evaluate(() => ![...document.querySelectorAll(".doc-print, .doc-print *")].some((e) => getComputedStyle(e).backgroundImage.includes("gradient"))), "el acta no usa degradados (el «cuadro negro» al imprimir)");
  const pdf = await p.pdf({ format: "letter", printBackground: true });
  const paginas = Number((Buffer.from(pdf).toString("latin1").match(/\/Count (\d+)/) || [])[1] || 0);
  ok(paginas === 2, `el acta imprime en exactamente 2 páginas carta (${paginas})`);
  if (process.env.ACTA_CAPTURAS) fs.writeFileSync(path.join(process.env.ACTA_CAPTURAS, "acta.pdf"), pdf);
  // Con todas las tablas llenas (12 materiales, 36 zonas, 8 particiones, 27 usuarios) sigue en 2 hojas
  await p.evaluate((k, i) => {
    const st = JSON.parse(localStorage.getItem(k));
    const o = st.documentos.find((x) => x.id === i);
    const c = JSON.parse(JSON.stringify(o));
    c.id = "d-acta-llena";
    c.datos.materiales = Array.from({ length: 12 }, (_, n) => ({ id: `m${n}`, descripcion: `Material ficticio número ${n + 1} de referencia larga`, despacho: "10", instalado: "9", reintegro: "1" }));
    c.datos.zonas = Array.from({ length: 36 }, (_, n) => ({ numero: n + 1, cantidad: "2", descripcion: `Zona ficticia ${n + 1}: sensor de movimiento del pasillo y contacto de la puerta`, particion: String((n % 8) + 1) }));
    c.datos.particiones = Array.from({ length: 8 }, (_, n) => `Partición ficticia ${n + 1}`);
    c.datos.usuarios = Array.from({ length: 27 }, (_, n) => ({ id: `u${n}`, nombre: `Usuario Ficticio Número ${n + 1}`, cargo: "Supervisor de turno", usuario: String(n + 1).padStart(2, "0"), claveTelefonica: "1357", telefono: "6055550000", celular: "3005550000" }));
    c.datos.observaciones = "Protocolo ficticio: llamar primero al contacto, luego a la policía del cuadrante. ".repeat(3);
    st.documentos.push(c);
    localStorage.setItem(k, JSON.stringify(st));
  }, CLAVE, id);
  await ir("/imprimir?doc=d-acta-llena&volver=/app/documentos&auto=0");
  await p.waitForSelector("[data-impresion-lista]", { timeout: 20000 });
  const pdfLleno = await p.pdf({ format: "letter", printBackground: true });
  const pagLleno = Number((Buffer.from(pdfLleno).toString("latin1").match(/\/Count (\d+)/) || [])[1] || 0);
  ok(pagLleno === 2, `con todas las tablas llenas sigue en 2 páginas carta (${pagLleno})`);
  if (process.env.ACTA_CAPTURAS) fs.writeFileSync(path.join(process.env.ACTA_CAPTURAS, "acta-llena.pdf"), pdfLleno);

  // 6. El cliente (portal): la ve aprobada, sin claves ni «Mostrar», también al imprimir
  await p.evaluate((k, cid) => {
    const st = JSON.parse(localStorage.getItem(k));
    st.usuarios.find((u) => u.id === "u-cli").clienteId = cid;
    localStorage.setItem(k, JSON.stringify(st));
  }, CLAVE, d.clienteId);
  await comoUsuario(p, "u-cli");
  await ir(`/app/documentos/ver?id=${id}`);
  h = await hoja();
  ok(h.includes("Panadería La Espiga Ficticia") && h.includes("●●●●"), "cliente: ve su acta aprobada con las claves enmascaradas");
  ok(!(await conClave()).length && !(await mostrar("Clave Maestra")), "cliente: ninguna clave en la página y sin «Mostrar»");
  await ir(`/imprimir?doc=${id}&volver=/app/documentos`);
  await p.waitForSelector("[data-impresion-lista]", { timeout: 20000 });
  ok(!(await conClave()).length && (await hoja()).includes("●●●●"), "cliente: /imprimir sale enmascarada");

  // 7. Cliente y proyecto de Fortox: sin aviso y con el contacto autollenado
  await comoUsuario(p, "u-tec1");
  await ir("/app/nuevo/acta", 1000);
  await clic(p, "Centro Comercial Mirador de la Bahía");
  await clic(p, "PRY-012-25");
  ok(!(await p.evaluate(() => document.querySelector("[data-aviso-dueno]"))), "proyecto «Servicios Vigía»: sin aviso");
  ok((await hoja()).includes("seguridad@miradorbahia.example") && (await hoja()).includes("Luis Arrieta Gómez"), "autollena correo y contacto del directorio");
  await p.close();
}

async function exportar(b, errores) {
  console.log("\n— Exportar mes: imprimir el mes y ZIP con un PDF por documento");
  const JSZip = require("jszip");
  const p = await nuevaPagina(b, errores);
  p.setDefaultNavigationTimeout(120000);
  const CLAVES = ["9137", "8642", "7315"];
  await p.evaluateOnNewDocument((claves) => {
    window.__impresiones = 0;
    window.print = () => window.__impresiones++;
    // El ZIP generado y el nombre con que se descarga (sin descargarlo de verdad)
    window.__zips = [];
    const crear = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (o) => {
      if (o && o.type === "application/zip") window.__zips.push(o);
      return crear(o);
    };
    const clic = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (this.download && this.href.startsWith("blob:")) return void (window.__descarga = this.download);
      return clic.call(this);
    };
    // Si alguna clave del acta llega a dibujarse en el escenario del PDF
    window.__claveEnEscena = false;
    new MutationObserver(() => {
      const e = document.querySelector("[data-escena-exportar]");
      if (e && claves.some((c) => e.innerHTML.includes(c))) window.__claveEnEscena = true;
    }).observe(document, { subtree: true, childList: true, characterData: true });
  }, CLAVES);
  await p.setViewport({ width: 1280, height: 900 });
  await p.goto(`${BASE}/acceso?modo=demo`, { waitUntil: "networkidle0" });
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: "networkidle0" });
  await clic(p, "Administrador");
  await p.waitForFunction(() => location.pathname.startsWith("/app"));
  await sleep(600);
  // Acta de octubre con claves, del técnico 2 (aprobada)
  await p.evaluate((k) => {
    const s = JSON.parse(localStorage.getItem(k));
    const base = s.documentos.find((d) => d.id === "d-pt-2");
    const datos = {
      tipoActa: "Instalación", ciudad: "Cartagena", fecha: "2026-10-20", proyecto: "", cliente: "Centro Comercial Mirador de la Bahía", abonado: "10234", nit: "", an8: "", ciudadCliente: "Cartagena",
      direccion: "Av. Pedro de Heredia", telefono: "3209990011", barrio: "", correo: "", contacto: "Luis Arrieta Gómez", cargo: "Supervisor", panel: "DSC PowerSeries Neo HS2032", comunicacionPrimaria: "GPRS (Sim Card)",
      simCard: "3105550000", comunicacionSecundaria: "", intervaloTest: "Cada 24 horas", claveMaestra: "9137", claveInstalador: "8642", materiales: [], sistemas: [], particiones: Array(8).fill(""), zonas: [], registro: "",
      usuarios: [{ id: "us-e2e", nombre: "Rosa Inventada", cargo: "Administradora", usuario: "01", claveTelefonica: "7315", telefono: "", celular: "" }], apertura: [], cierre: [], capacitacion: [], capacitacionOtro: "",
      observaciones: "", firmaCliente: "", nombreFirmaCliente: "", cedulaFirmaCliente: "", tecnico: "Julián Herrera Pacheco", firmaTecnico: "",
    };
    s.documentos.push({ ...base, id: "d-act-e2e", tipo: "acta", codigo: "ACT-901-26", consecutivo: 901, estado: "aprobado", autorId: "u-tec2", clienteId: "c-mirador", proyectoId: undefined, equiposIds: [], variante: undefined, creado: "2026-10-20T09:00:00", actualizado: "2026-10-20T09:00:00", datos });
    localStorage.setItem(k, JSON.stringify(s));
  }, CLAVE);
  const clavesEn = async () => {
    const h = await p.evaluate(() => document.documentElement.outerHTML);
    return CLAVES.filter((c) => h.includes(c));
  };
  const abrir = async () => {
    await p.goto(`${BASE}/app/documentos`, { waitUntil: "networkidle0" });
    await sleep(500);
    await clic(p, "Exportar mes");
    await p.waitForSelector("[data-exportar-mes]");
  };
  const elegir = (etiqueta, valor) =>
    p.evaluate(
      (e, v) => {
        const s = document.querySelector(`[data-exportar-mes] select[aria-label="${e}"]`);
        s.value = v;
        s.dispatchEvent(new Event("change", { bubbles: true }));
      },
      etiqueta,
      valor,
    );
  const cuenta = () => p.evaluate(() => Number(document.querySelector("[data-exportar-cuenta]")?.getAttribute("data-exportar-cuenta")));
  /** Genera el ZIP y lo abre con JSZip: nombre de la descarga, PDF (nombre, páginas, válido), índice y archivos. */
  const zip = async () => {
    const antes = await p.evaluate(() => window.__zips.length);
    await clic(p, "Descargar ZIP", "[data-exportar-mes] button");
    await p.waitForFunction((n) => window.__zips.length > n && document.querySelector("[data-zip-listo]"), { timeout: 180000 }, antes);
    const b64 = await p.evaluate(async () => {
      const buf = new Uint8Array(await window.__zips[window.__zips.length - 1].arrayBuffer());
      let t = "";
      for (let i = 0; i < buf.length; i += 0x8000) t += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      return btoa(t);
    });
    const z = await JSZip.loadAsync(Buffer.from(b64, "base64"));
    const pdfs = [];
    for (const n of Object.keys(z.files).filter((n) => n.endsWith(".pdf")).sort()) {
      const t = Buffer.from(await z.file(n).async("uint8array")).toString("latin1");
      pdfs.push({ nombre: n, paginas: (t.match(/\/Type\s*\/Page[^s]/g) || []).length, pdf: t.startsWith("%PDF-") && t.trimEnd().endsWith("%%EOF") });
    }
    return { nombre: await p.evaluate(() => window.__descarga), pdfs, csv: z.file("indice.csv") ? await z.file("indice.csv").async("string") : "", archivos: Object.keys(z.files) };
  };

  // 1. Administración: octubre, por defecto aprobados y cerrados
  await abrir();
  await elegir("Mes", "2026-10");
  await sleep(200);
  ok((await cuenta()) === 6, `admin: 6 documentos aprobados o cerrados de octubre (${await cuenta()})`);
  ok(await p.evaluate(() => !!document.querySelector("[data-revelar-claves]") && !document.querySelector("[data-revelar-claves]").checked), "admin: ofrece incluir las claves del acta, desmarcado por defecto");
  await elegir("Formato", "reporte");
  await sleep(150);
  ok((await cuenta()) === 1, "filtro por formato: 1 reporte");
  await elegir("Formato", "");
  await elegir("Cliente", "c-clay");
  await sleep(150);
  ok((await cuenta()) === 3, "filtro por cliente: 3 de la Ladrillera");
  await elegir("Cliente", "");
  await sleep(150);

  // 2. ZIP: un PDF por documento, nombres e índice
  const z = await zip();
  ok(z.nombre === "ControlOne_2026-10.zip", `el ZIP se llama ControlOne_2026-10.zip (${z.nombre})`);
  ok(z.pdfs.length === 6 && z.archivos.length === 7, `6 PDF + indice.csv (${z.archivos.join(", ")})`);
  ok(z.pdfs.every((x) => /^([A-Z0-9]+(-[A-Z0-9]+)*_)?[A-Z]+-\d{3}-\d{2}_[A-Za-z0-9-]+_\d{4}-\d{2}-\d{2}\.pdf$/.test(x.nombre)), "nombres <NOMENCLATURA>_<CONSECUTIVO>_<cliente>_<fecha>.pdf sin tildes ni espacios");
  ok(z.pdfs.some((x) => x.nombre === "VG-AE-13_ACT-901-26_Centro-Comercial-Mirador-de-la-Bahia_2026-10-20.pdf"), "el acta con su nombre sanitizado");
  ok(z.pdfs.every((x) => x.pdf && x.paginas >= 1), `cada archivo es un PDF con páginas (${z.pdfs.map((x) => x.paginas).join("/")})`);
  ok((z.pdfs.find((x) => x.nombre.includes("_ACT-901-26_")) || {}).paginas >= 2, "el acta sale con sus dos hojas");
  const lineas = z.csv.replace(/^﻿/, "").trimEnd().split("\r\n");
  ok(lineas[0] === "codigo,tipo,cliente,fecha,estado,autor,archivo" && lineas.length === 7, `indice.csv: cabecera y 6 filas (${lineas.length - 1})`);
  ok(z.pdfs.every((x) => lineas.some((l) => l.startsWith(/(?:^|_)([A-Z]+-\d{3}-\d{2})_/.exec(x.nombre)[1] + ",") && l.endsWith(x.nombre))), "cada PDF está en el índice con su código y archivo");
  ok(lineas.some((l) => l.startsWith("ACT-901-26,") && l.includes("Julián Herrera Pacheco")), "el índice trae el autor");
  ok(!(await p.evaluate(() => window.__claveEnEscena)), "ZIP: las claves del acta se dibujan enmascaradas");
  ok(!(await clavesEn()).length, "ninguna clave en la página tras exportar");

  // 3. Cancelar a mitad
  await abrir();
  await elegir("Mes", "2026-10");
  await sleep(150);
  const nZips = await p.evaluate(() => window.__zips.length);
  await clic(p, "Descargar ZIP", "[data-exportar-mes] button");
  await p.waitForSelector('[data-exportar-mes] [role="progressbar"]', { timeout: 20000 });
  ok(true, "muestra la barra de avance");
  await clic(p, "Cancelar", "[data-exportar-mes] button");
  await p.waitForFunction(() => !document.querySelector('[data-exportar-mes] [role="progressbar"]'), { timeout: 60000 });
  await sleep(500);
  ok((await p.evaluate(() => window.__zips.length)) === nZips && !(await p.evaluate(() => document.querySelector("[data-zip-listo]"))), "«Cancelar» detiene la exportación sin descargar");

  // 4. Imprimir el mes: una hoja nueva por documento, claves enmascaradas
  await clic(p, "Imprimir el mes", "[data-exportar-mes] button");
  await p.waitForFunction(() => location.pathname.startsWith("/imprimir"));
  await p.waitForSelector("[data-impresion-lista]", { timeout: 30000 });
  await sleep(300);
  const lote = () => p.evaluate(() => [...document.querySelectorAll("[data-lote-doc]")].map((e) => e.getAttribute("data-lote-doc")));
  const l = await lote();
  ok(l.length === 6 && new URL(p.url()).searchParams.get("mes") === "2026-10", `imprimir el mes: 6 documentos en un solo documento (${l.join(", ")})`);
  const hojas = await p.evaluate(() => document.querySelectorAll(".doc-print").length);
  ok(hojas >= 7, `con todas sus hojas (${hojas})`);
  ok((await p.title()) === "ControlOne_2026-10" && (await p.evaluate(() => window.__impresiones)) === 1, "título ControlOne_2026-10 e imprime una vez");
  await p.emulateMediaType("print");
  const cortes = await p.evaluate(() => [...document.querySelectorAll(".fd-lote-doc")].map((e) => getComputedStyle(e).breakBefore));
  await p.emulateMediaType("screen");
  ok(cortes[0] !== "page" && cortes.slice(1).every((c) => c === "page"), `cada documento empieza en hoja nueva (${cortes.join(",")})`);
  ok(!(await clavesEn()).length && (await p.evaluate(() => document.body.innerText.includes("●●●●"))), "imprimir el mes: claves enmascaradas por defecto");
  await p.goto(`${BASE}/imprimir?mes=2026-10&tipo=acta&claves=1&auto=0`, { waitUntil: "networkidle0" });
  await p.waitForSelector("[data-impresion-lista]", { timeout: 30000 });
  ok((await clavesEn()).length === 3, "la administración las imprime solo si las pide (claves=1)");

  // 5. Técnico: solo lo suyo, aunque pida las claves
  await comoUsuario(p, "u-tec1");
  await p.goto(`${BASE}/imprimir?mes=2026-10&claves=1&auto=0`, { waitUntil: "networkidle0" });
  await p.waitForSelector("[data-impresion-lista]", { timeout: 30000 });
  ok(JSON.stringify(await lote()) === JSON.stringify(["LG-001-26"]), `técnico: solo sus documentos (${(await lote()).join(", ")})`);
  ok(!(await clavesEn()).length, "técnico: el acta ajena no sale ni con claves=1");
  await p.goto(`${BASE}/imprimir?mes=2026-10&tipo=acta&auto=0`, { waitUntil: "networkidle0" });
  await sleep(600);
  ok((await p.evaluate(() => document.body.innerText)).includes("No hay documentos de ese mes"), "técnico: el acta de otro no se imprime por filtro");
  // ZIP en el celular (390 px)
  await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await abrir();
  await elegir("Mes", "2026-10");
  await sleep(150);
  ok((await cuenta()) === 1 && !(await p.evaluate(() => document.querySelector("[data-revelar-claves]"))), "técnico: 1 documento y sin casilla de claves");
  const zt = await zip();
  ok(zt.pdfs.length === 1 && zt.pdfs[0].nombre.startsWith("FO-GSST-25_LG-001-26_") && zt.csv.includes("LG-001-26"), `técnico en el celular: ZIP con su PDF (${zt.pdfs.map((x) => x.nombre).join(", ")})`);
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), "el diálogo no desborda a 390 px");

  // 6. Cliente: los suyos
  await comoUsuario(p, "u-cli");
  await abrir();
  await elegir("Mes", "2026-10");
  await sleep(150);
  ok(!(await p.evaluate(() => document.querySelector('[data-exportar-mes] select[aria-label="Cliente"]'))), "cliente: sin filtro de cliente");
  const zc = await zip();
  ok(zc.pdfs.length >= 1 && zc.pdfs.every((x) => x.nombre.includes("_Ladrillera-Arcillas-del-Caribe_")) && !zc.pdfs.some((x) => x.nombre.includes("_LG-")), `cliente: solo sus documentos visibles (${zc.pdfs.map((x) => x.nombre.split("_")[0]).join(", ")})`);
  await p.goto(`${BASE}/imprimir?mes=2026-10&cliente=c-tango&auto=0`, { waitUntil: "networkidle0" });
  await sleep(600);
  ok((await p.evaluate(() => document.body.innerText)).includes("No hay documentos de ese mes"), "cliente: no imprime los de otro cliente");
  await p.close();
}

async function calendario(b, errores) {
  console.log("\n— Calendario de actividades: asignar, ver, avisos y permisos");
  const p = await nuevaPagina(b, errores);
  await p.setViewport({ width: 1440, height: 900 });
  await p.goto(`${BASE}/acceso?modo=demo`, { waitUntil: "networkidle0" });
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: "networkidle0" });
  await clic(p, "Coordinador SST");
  await p.waitForFunction(() => location.pathname.startsWith("/app"));
  await sleep(600);
  const estado = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), CLAVE);
  const ir = async (r, ms = 700) => {
    await p.goto(`${BASE}${r}`, { waitUntil: "networkidle0" });
    await sleep(ms);
  };
  const texto = (sel) => p.evaluate((s) => document.querySelector(s)?.innerText ?? "", sel);
  // Fechas de Colombia (UTC−5) calculadas aquí, como la app
  const co = new Date(Date.now() - 5 * 3600e3);
  const hoy = co.toISOString().slice(0, 10);
  const mas = (f, n) => {
    const d = new Date(`${f}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  const manana = mas(hoy, 1);
  const fijar = (sel, v) =>
    p.evaluate(
      (s, val) => {
        const el = document.querySelector(s);
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value").set.call(el, val);
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      },
      sel,
      v,
    );

  // 1. Inicio de la coordinadora: actividades del equipo de hoy y mañana
  await ir("/app");
  let w = await texto("[data-hoy-manana]");
  ok(w.includes("Actividades del equipo") && w.includes("Mantenimiento preventivo CCTV hornos") && w.includes("Andrés Camacho"), "coordinadora: el widget muestra las actividades de hoy del equipo con el técnico");
  ok((await texto('[data-hoy-manana] [data-columna="manana"]')).includes("Visita técnica detección de incendio"), "coordinadora: y las de mañana");

  // 2. Calendario: cuadrícula del mes accesible por teclado
  await ir("/app/calendario");
  ok((await p.$$("[role=grid] [role=gridcell]")).length === 42, "vista de mes: cuadrícula de 6 × 7 días");
  await p.focus(`[role=grid] button[data-fecha="${hoy}"]`);
  await p.keyboard.press("ArrowRight");
  await sleep(250);
  ok((await p.evaluate(() => document.activeElement?.dataset.fecha)) === manana, "flecha derecha mueve el foco al día siguiente");
  const tituloMes = await texto("[data-titulo-calendario]");
  await p.keyboard.press("PageDown");
  await sleep(250);
  ok((await texto("[data-titulo-calendario]")) !== tituloMes && (await p.evaluate(() => document.activeElement?.dataset.fecha?.length === 10)), "AvPág pasa al mes siguiente con el foco en la cuadrícula");
  await p.keyboard.press("PageUp");
  await sleep(150);
  await p.keyboard.press("ArrowLeft");
  await sleep(250);
  await p.keyboard.press("Enter");
  await sleep(300);
  ok((await p.evaluate(() => document.querySelector('[aria-label="Vista del calendario"] [aria-pressed="true"]')?.textContent)) === "Día" && (await texto("[data-titulo-calendario]")).includes(` ${Number(hoy.slice(8))} de `), "Enter abre la vista del día elegido");

  // 3. Asignar: valida las horas y avisa al técnico
  await clic(p, "Nueva actividad");
  ok(!!(await p.$('[role=dialog] input[name="titulo"]')), "«Nueva actividad» abre el formulario");
  await p.type('[role=dialog] input[name="titulo"]', "Revisión e2e de UPS");
  await p.select('[role=dialog] select[name="tecnico"]', "u-tec1");
  await fijar('[role=dialog] input[name="fecha"]', manana);
  await fijar('[role=dialog] input[name="horaInicio"]', "09:00");
  await fijar('[role=dialog] input[name="horaFin"]', "08:00");
  await p.select('[role=dialog] select[name="cliente"]', "c-clay");
  await sleep(150);
  await p.select('[role=dialog] select[name="proyecto"]', "p-1");
  await clic(p, "Asignar actividad", "[role=dialog] button[type=submit]");
  ok((await texto("[role=dialog] [role=alert]")).includes("posterior"), "hora de fin antes del inicio: no guarda y lo explica");
  await fijar('[role=dialog] input[name="horaFin"]', "11:00");
  await clic(p, "Asignar actividad", "[role=dialog] button[type=submit]");
  await sleep(300);
  let st = await estado();
  const nueva = st.actividades.find((a) => a.titulo === "Revisión e2e de UPS");
  ok(!(await p.$("[role=dialog]")) && nueva && nueva.tecnicoId === "u-tec1" && nueva.fecha === manana && nueva.horaInicio === "09:00" && nueva.horaFin === "11:00" && nueva.clienteId === "c-clay" && nueva.proyectoId === "p-1" && nueva.creadoPor === "u-sup", "la coordinadora asigna la actividad (técnico, día, horas, cliente y proyecto)");
  ok(st.notificaciones.some((n) => n.para === "u-tec1" && n.actividadId === nueva?.id && n.texto.includes("te asignó «Revisión e2e de UPS»")), "el técnico recibe el aviso de la asignación");
  ok(!st.notificaciones.some((n) => n.actividadId === nueva?.id && n.para !== "u-tec1"), "el aviso es solo para el técnico asignado");
  ok((await texto("main")).includes("Revisión e2e de UPS"), "la actividad aparece en el calendario (día de la actividad)");

  // 4. El técnico: su inicio, su campana y su estado
  await comoUsuario(p, "u-tec1");
  await ir("/app");
  w = await texto("[data-hoy-manana]");
  ok(w.includes("Mis actividades") && (await texto('[data-hoy-manana] [data-columna="manana"]')).includes("Revisión e2e de UPS"), "técnico: «Mañana» muestra la actividad asignada");
  ok(!w.includes("Revisión de lectoras torre B") && !w.includes("Capacitación interna SG-SST"), "técnico: no ve las actividades de otro técnico");
  await clic(p, "Terminar", "[data-hoy-manana] button");
  await sleep(300);
  ok((await estado()).actividades.find((a) => a.id === "act-1")?.estado === "hecha", "técnico: «Terminar» en el widget marca la actividad como hecha");
  // Recordatorio de las 8:00 de Colombia dentro de la app (depende de la hora en que corre la prueba)
  const horaCo = co.getUTCHours();
  const rec = (await estado()).notificaciones.filter((n) => n.id.startsWith("rec-") && n.para === "u-tec1");
  ok(
    horaCo >= 8 ? rec.some((n) => n.id === `rec-act-3:dia_anterior:${manana}` && n.texto.startsWith("Mañana: Visita técnica")) : rec.length === 0,
    horaCo >= 8 ? "desde las 8:00 de Colombia: recordatorio «Mañana: …» en la campana" : "antes de las 8:00 de Colombia: aún sin recordatorios",
  );
  // La campana lleva a la actividad
  await p.click('header button[aria-label="Notificaciones"]');
  await sleep(300);
  const enlace = await p.evaluate(() => [...document.querySelectorAll("header a")].find((a) => a.textContent.includes("te asignó «Revisión e2e de UPS»"))?.getAttribute("href"));
  ok(!!enlace && enlace.includes("/app/calendario") && enlace.includes(`actividad=${nueva?.id}`), "técnico: el aviso de la campana enlaza a la actividad");
  await ir(enlace || "/app/calendario", 900);
  ok((await texto("[role=dialog]")).includes("Revisión e2e de UPS") && !(await p.$('[role=dialog] input[name="titulo"]')), "técnico: el aviso abre el detalle de la actividad (sin editarla)");
  ok(!(await p.evaluate(() => [...document.querySelectorAll("[role=dialog] button")].some((x) => x.textContent.includes("Cancelada")))), "técnico: no puede cancelarla");
  await clic(p, "En curso", "[role=dialog] button");
  await sleep(300);
  st = await estado();
  ok(st.actividades.find((a) => a.id === nueva?.id)?.estado === "en_curso", "técnico: marca la suya «en curso»");
  ok(st.notificaciones.some((n) => n.para === "u-sup" && n.texto.includes("marcó «Revisión e2e de UPS» como en curso")), "quien la asignó recibe el aviso del cambio de estado");
  await ir(`/app/calendario?vista=dia&fecha=${hoy}`);
  ok(!(await p.evaluate(() => document.body.innerText.includes("Nueva actividad"))), "técnico: no tiene «Nueva actividad»");
  ok(!(await p.$('[data-actividad="act-2"]')) && !!(await p.$('[data-actividad="act-1"]')), "técnico: en el calendario solo ve las suyas");

  // 5. El cliente no entra al calendario
  await comoUsuario(p, "u-cli");
  await ir("/app/calendario");
  ok((await p.evaluate(() => document.body.innerText)).includes("Acceso restringido"), "cliente: «Acceso restringido» en el calendario");
  ok(!(await p.evaluate(() => [...document.querySelectorAll("aside a")].some((a) => a.getAttribute("href") === "/app/calendario"))), "cliente: sin «Calendario» en el menú");

  // 6. Administración: edita (cancela) y elimina
  await comoUsuario(p, "u-adm");
  await ir(`/app/calendario?vista=dia&fecha=${manana}`);
  await p.click(`[data-actividad="${nueva?.id}"]`);
  await sleep(300);
  ok((await p.evaluate(() => document.querySelector('[role=dialog] input[name="titulo"]')?.value)) === "Revisión e2e de UPS", "administración: abre la actividad para editarla");
  await p.select('[role=dialog] select[name="estado"]', "cancelada");
  await clic(p, "Guardar cambios", "[role=dialog] button[type=submit]");
  await sleep(300);
  st = await estado();
  ok(st.actividades.find((a) => a.id === nueva?.id)?.estado === "cancelada" && st.notificaciones.some((n) => n.para === "u-tec1" && n.texto.includes("canceló «Revisión e2e de UPS»")), "administración: la cancela y el técnico recibe el aviso");
  await p.click(`[data-actividad="${nueva?.id}"]`);
  await sleep(300);
  await clic(p, "Eliminar", "[role=dialog] button");
  await clic(p, "Sí, eliminar", "[role=dialog] button");
  await sleep(300);
  st = await estado();
  ok(!st.actividades.some((a) => a.id === nueva?.id) && !(await p.$(`[data-actividad="${nueva?.id}"]`)), "administración: la elimina");
  ok(st.auditoria.some((a) => a.accion === "Asignó actividad") && st.auditoria.some((a) => a.accion === "Eliminó actividad"), "asignar y eliminar quedan en la auditoría");

  // 7. iPhone sin instalar: ayuda para instalar la app y recibir notificaciones
  const ip = await nuevaPagina(b, errores);
  await ip.setUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1");
  await ip.setViewport({ width: 390, height: 844, isMobile: true });
  await ip.goto(`${BASE}/app/calendario`, { waitUntil: "networkidle0" });
  await sleep(700);
  ok((await ip.evaluate(() => document.querySelector("[data-ayuda-ios]")?.innerText ?? "")).includes("Agregar a pantalla de inicio"), "iPhone: muestra cómo instalar la app para recibir las notificaciones");
  await ip.close();

  // 8. Sin desbordes de 360 a 1920 px en las tres vistas y el inicio (como la coordinadora)
  await comoUsuario(p, "u-sup");
  const problemas = [];
  for (const ancho of [360, 390, 768, 1024, 1440, 1920]) {
    await p.setViewport({ width: ancho, height: 900, isMobile: ancho < 768 });
    for (const r of ["/app/calendario", "/app/calendario?vista=semana", "/app/calendario?vista=dia", "/app"]) {
      await ir(r, 350);
      const sw = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (sw > 0) problemas.push(`${ancho}px ${r} (+${sw}px)`);
    }
  }
  ok(problemas.length === 0, problemas.length ? `desbordes: ${problemas.join(", ")}` : "calendario e inicio sin desbordes de 360 a 1920 px");
  await p.close();
}

async function plano(b, errores) {
  console.log("\n— Plano de instalación: el técnico lo dibuja en el requerimiento y pasa a la cotización");
  const p = await nuevaPagina(b, errores);
  p.setDefaultNavigationTimeout(120000);
  await p.setViewport({ width: 1440, height: 900 });
  await p.goto(`${BASE}/acceso?modo=demo`, { waitUntil: "networkidle0" });
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: "networkidle0" });
  const leer = (id) => p.evaluate((k, i) => JSON.parse(localStorage.getItem(k)).documentos.find((d) => d.id === i), CLAVE, id);
  const lienzo = () => p.evaluate(() => {
    const r = document.querySelector("[data-plano-lienzo]").getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  });
  const tocar = async (fx, fy) => {
    const r = await lienzo();
    await p.mouse.click(r.x + r.w * fx, r.y + r.h * fy);
    await sleep(150);
  };
  const centro = (sel) => p.evaluate((s) => {
    const r = document.querySelector(s).getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, sel);
  const marcadores = () => p.$$eval("[data-plano-marcador]", (e) => e.map((x) => x.getAttribute("data-plano-marcador")));

  // 1. Técnico: requerimiento por el asistente hasta el paso del plano
  await clic(p, "Técnico de campo");
  await p.waitForFunction(() => location.pathname.startsWith("/app"));
  await sleep(800);
  await p.goto(`${BASE}/app/nuevo/requerimiento`, { waitUntil: "networkidle0" });
  await sleep(900);
  await clic(p, "Ladrillera Arcillas del Caribe");
  await clic(p, "PRY-001-26");
  await formatoSugerido(p);
  await clic(p, "Área de hornos");
  await clic(p, "Materiales para ampliación de CCTV");
  await clic(p, "Instalación de cámara IP");
  await clic(p, "Continuar con 1");
  await clic(p, "Enviar", "form button");
  await clic(p, "Omitir");
  await clic(p, "Omitir");
  ok(await p.evaluate(() => !!document.querySelector("[data-paso-dibujar-plano]")), "el asistente ofrece «Dibujar plano de instalación»");

  // 2. Editor: foto del plano, dos cámaras, el grabador y un cable que se engancha a los equipos
  await p.click("[data-paso-dibujar-plano]");
  await p.waitForSelector("[data-plano-foto]");
  const entrada = await p.$("[data-plano-foto]");
  await entrada.uploadFile(path.join(__dirname, "fixtures/plano.png"));
  await p.waitForSelector("[data-plano-lienzo]", { timeout: 15000 });
  await sleep(500);
  await p.click('[data-plano-equipo="domo"]');
  await tocar(0.1, 0.12);
  await tocar(0.45, 0.12);
  await p.click('[data-plano-equipo="grabador"]');
  await tocar(0.85, 0.85);
  ok(JSON.stringify(await marcadores()) === JSON.stringify(["C1", "C2", "G1"]), "coloca las cámaras C1 y C2 y el grabador G1 con su etiqueta");
  await p.click('[data-plano-cable="utp"]');
  let c = await centro('[data-plano-marcador="G1"] path');
  await p.mouse.click(c.x, c.y);
  await sleep(150);
  await tocar(0.85, 0.12);
  c = await centro('[data-plano-marcador="C2"] path');
  await p.mouse.click(c.x, c.y);
  await sleep(150);
  ok((await p.evaluate(() => document.querySelector("[data-plano-panel]")?.innerText ?? "")).includes("3 puntos"), "el cable se engancha al tocar los equipos (3 puntos)");
  await p.click("[data-plano-terminar]");
  await sleep(200);
  await p.type("[data-plano-escala]", "28");
  await sleep(200);
  const leyendaTxt = await p.evaluate(() => document.querySelector("[data-plano-leyenda]").innerText.replace(/\s+/g, " "));
  ok(/Cámara domo × 2/.test(leyendaTxt) && /Grabador DVR\/NVR × 1/.test(leyendaTxt) && /Cable UTP ≈ \d+ m/.test(leyendaTxt), `la leyenda cuenta equipos y metros de cable (${leyendaTxt})`);
  // Deshacer y rehacer
  await p.click('[aria-label="Deshacer"]');
  await sleep(150);
  ok((await p.evaluate(() => document.querySelector("[data-plano-escala]").value)) === "2", "«Deshacer» revierte el último cambio");
  await p.focus("[data-plano-escala]");
  await p.keyboard.down("Control");
  await p.keyboard.press("a");
  await p.keyboard.up("Control");
  await p.keyboard.type("28");
  await p.click("[data-plano-guardar]");
  await p.waitForFunction(() => !document.querySelector("[data-editor-plano]"), { timeout: 15000 });
  await sleep(300);
  ok((await p.evaluate(() => document.querySelector("[data-paso-anexos]")?.innerText ?? "")).includes("Plano de instalación.jpg"), "el plano queda en el paso como «Plano de instalación.jpg»");
  await clic(p, "Continuar con 1 anexo(s)");
  await clic(p, "Firmar ahora");
  await firmar(p);
  await clic(p, "Continuar");
  await sleep(300);
  await clic(p, "Enviar a revisión");
  await p.waitForFunction(() => location.pathname.includes("/app/documentos/ver"), { timeout: 15000 });
  await sleep(700);
  const id = new URL(p.url()).searchParams.get("id");
  const req = await leer(id);
  const an = req?.datos.anexos?.[0];
  ok(an && an.mime === "image/jpeg" && an.src.startsWith("data:image/jpeg") && an.plano?.equipos.length === 3 && an.plano.metrosAncho === 28, `el requerimiento enviado guarda la imagen del plano y su dibujo (${JSON.stringify(an && { mime: an.mime, src: an.src.slice(0, 22), equipos: an.plano?.equipos.length, m: an.plano?.metrosAncho })})`);
  ok(an?.plano?.cables[0]?.puntos[0]?.equipoId && an.plano.cables[0].puntos[2]?.equipoId, "los extremos del cable quedan amarrados al grabador y a la cámara");
  ok((await p.evaluate(() => document.querySelector("main").innerText)).includes("Plano de instalación.jpg"), "el detalle del requerimiento muestra el plano anexo");
  const bajada = await p.evaluate(() => [...document.querySelectorAll("a[download]")].map((x) => x.getAttribute("download")).find((n) => n.includes("Plano")));
  ok(bajada === `${req.codigo}_Plano-de-instalacion.jpg`, `el plano se descarga con el consecutivo (${bajada})`);

  // 3. Administración: lo convierte y el plano llega a la cotización; lo vuelve a editar
  await comoUsuario(p, "u-adm");
  await p.goto(`${BASE}/app/documentos/ver?id=${id}`, { waitUntil: "networkidle0" });
  await sleep(600);
  await clic(p, "Convertir a cotización");
  await p.waitForFunction(() => location.pathname.includes("/app/nuevo/cotizacion"), { timeout: 15000 });
  await sleep(900);
  ok((await p.evaluate(() => document.querySelector("[data-editor-anexos]")?.innerText ?? "")).includes("Plano de instalación.jpg"), "la cotización convertida trae el plano del técnico");
  await p.click("[data-editar-plano]");
  await p.waitForSelector("[data-plano-lienzo]", { timeout: 15000 });
  await sleep(500);
  ok(JSON.stringify(await marcadores()) === JSON.stringify(["C1", "C2", "G1"]), "«Editar» abre el plano con su dibujo");
  await p.evaluate(() => [...document.querySelectorAll("[role=toolbar] button")].find((x) => x.textContent.includes("Mover")).click());
  c = await centro('[data-plano-marcador="G1"] path');
  await p.mouse.move(c.x, c.y);
  await p.mouse.down();
  await p.mouse.move(c.x - 60, c.y - 40, { steps: 6 });
  await p.mouse.up();
  await sleep(300);
  ok(JSON.stringify(await marcadores()) === JSON.stringify(["C1", "C2", "G1"]), "arrastrar un equipo no coloca otro");
  await p.click("[data-plano-guardar]");
  await p.waitForFunction(() => !document.querySelector("[data-editor-plano]"), { timeout: 15000 });
  await sleep(300);
  ok((await p.evaluate(() => document.querySelectorAll("[data-editor-anexos] li").length)) === 1, "editarlo reemplaza el plano (no lo duplica)");
  await p.close();
}

(async () => {
  const b = await puppeteer.launch({ executablePath: chrome(), headless: true, args: ["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream=device-count=2"] });
  const errores = [];
  try {
    if (!SOLO || SOLO === "flujo") await flujo(b, errores);
    if (!SOLO || SOLO === "responsive") await responsive(b, errores);
    if (!SOLO || SOLO === "controles") await controles(b, errores);
    if (!SOLO || SOLO === "magno") await magno(b, errores);
    if (!SOLO || SOLO === "proyectos") await proyectos(b, errores);
    if (!SOLO || SOLO === "crud") await crud(b, errores);
    if (!SOLO || SOLO === "equipos") await equipos(b, errores);
    if (!SOLO || SOLO === "navegacion") await navegacion(b, errores);
    if (!SOLO || SOLO === "comercial") await comercial(b, errores);
    if (!SOLO || SOLO === "impresion") await impresion(b, errores);
    if (!SOLO || SOLO === "campo") await campo(b, errores);
    if (!SOLO || SOLO === "revision") await revision(b, errores);
    if (!SOLO || SOLO === "variantes") await variantes(b, errores);
    if (!SOLO || SOLO === "listas") await listas(b, errores);
    if (!SOLO || SOLO === "epp") await epp(b, errores);
    if (!SOLO || SOLO === "paginacion") await paginacion(b, errores);
    if (!SOLO || SOLO === "logos") await logos(b, errores);
    if (!SOLO || SOLO === "landing") await landing(b, errores);
    if (!SOLO || SOLO === "asistente") await asistente(b, errores);
    if (!SOLO || SOLO === "requerimiento") await requerimiento(b, errores);
    if (!SOLO || SOLO === "pie") await pie(b, errores);
    if (!SOLO || SOLO === "relaciones") await relaciones(b, errores);
    if (!SOLO || SOLO === "clientes") await clientes(b, errores);
    if (!SOLO || SOLO === "acta") await acta(b, errores);
    if (!SOLO || SOLO === "exportar") await exportar(b, errores);
    if (!SOLO || SOLO === "calendario") await calendario(b, errores);
    if (!SOLO || SOLO === "plano") await plano(b, errores);
  } catch (e) {
    ok(false, `error: ${e.message}`);
  } finally {
    await b.close();
  }
  ok(errores.length === 0, errores.length ? `errores en consola: ${errores.slice(0, 3).join(" | ")}` : "sin errores en consola");
  console.log(fallos ? `\n${fallos} comprobación(es) fallaron` : "\nTodo en verde");
  process.exit(fallos ? 1 : 0);
})();
