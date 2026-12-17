/**
 * «Descargar ZIP del mes» (solo en el navegador): convierte las hojas ya dibujadas de un documento
 * (.doc-print) en un PDF y arma el ZIP con un PDF por documento más indice.csv.
 *
 * Librerías (se cargan solo al exportar, no pesan en el resto del aplicativo):
 *   - html2canvas: dibuja cada hoja en un canvas (funciona igual en Safari de iPhone y en Android).
 *   - jsPDF: arma el PDF con una imagen JPEG por página (carta o A4 según el formato).
 *   - JSZip: el ZIP (sin volver a comprimir: los PDF ya van comprimidos).
 * El texto del PDF es imagen (no se puede seleccionar); para un PDF con texto, «Imprimir el mes».
 */
import type { jsPDF as JsPdf } from "jspdf";

/** Medidas del papel en puntos (1/72 in). */
const PAPEL = { letter: [612, 792], A4: [595.28, 841.89] } as const;

/** Píxeles máximos por canvas: Safari de iPhone no dibuja canvas de más de ~16,7 millones. */
const MAX_PIXELES = 12_000_000;

/** Señal de cancelación de la exportación. */
export class Cancelado extends Error {
  constructor() {
    super("Exportación cancelada");
  }
}

/** Escala del dibujo: 2× en computador, 1,5× en celular (memoria). */
function escalaBase(): number {
  return typeof window !== "undefined" && window.innerWidth < 768 ? 1.5 : 2;
}

/** Espera fotos decodificadas y fuentes (máx. 10 s), como /imprimir. */
export async function esperarImagenes(raiz: HTMLElement): Promise<void> {
  const imgs = Array.from(raiz.querySelectorAll("img"));
  const cargar = (img: HTMLImageElement) =>
    (img.complete
      ? Promise.resolve()
      : new Promise<void>((r) => {
          img.addEventListener("load", () => r(), { once: true });
          img.addEventListener("error", () => r(), { once: true });
        })
    ).then(() => (img.decode ? img.decode().catch(() => {}) : undefined));
  await Promise.race([Promise.all([...imgs.map(cargar), document.fonts?.ready]), new Promise((r) => setTimeout(r, 10000))]);
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
}

/**
 * PDF de un documento: cada hoja (.doc-print) desde una página nueva. Si una hoja es apenas más
 * alta que el papel (hasta 30 %, como el permiso, que al imprimir se compacta), se reduce para que quepa; si es mucho más alta (un reporte con
 * muchas fotos), sigue en las páginas siguientes.
 */
/** `titulo`: nomenclatura y consecutivo («FO-GSST-22 · RT-011-26»), en las propiedades del PDF. */
export async function pdfDeHojas(raiz: HTMLElement, papel: "A4" | "letter", cancelado: () => boolean, titulo?: string): Promise<ArrayBuffer> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas"), import("jspdf")]);
  const [anchoPt, altoPt] = PAPEL[papel];
  const pdf: JsPdf = new jsPDF({ unit: "pt", format: papel === "A4" ? "a4" : "letter", compress: true });
  if (titulo) pdf.setProperties({ title: titulo, creator: "ControlOne by SOTEC" });
  let primera = true;
  /** Una página con la imagen arriba: a todo el ancho o, si se redujo, centrada. */
  const pagina = (src: string, ancho: number, alto: number) => {
    if (!primera) pdf.addPage();
    primera = false;
    pdf.addImage(src, "JPEG", (anchoPt - ancho) / 2, 0, ancho, alto, undefined, "FAST");
  };

  // html2canvas mide la línea base de la letra con una imagen de 1 px en esta página; el «img { display: block }»
  // de Tailwind la descuadra y el texto sale corrido hacia abajo (tachado por los renglones). Mientras dibuja, en línea.
  const ajuste = document.createElement("style");
  ajuste.textContent = 'img[src^="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP"]{display:inline!important}';
  document.head.appendChild(ajuste);
  try {
    const hojas = Array.from(raiz.querySelectorAll<HTMLElement>(".doc-print"));
    for (const hoja of hojas.length ? hojas : [raiz]) {
      if (cancelado()) throw new Cancelado();
      const { width, height } = hoja.getBoundingClientRect();
      const escala = Math.min(escalaBase(), Math.sqrt(MAX_PIXELES / Math.max(1, width * height)));
      const canvas = await html2canvas(hoja, {
        scale: escala,
        backgroundColor: "#ffffff",
        useCORS: true,
        logging: false,
        // Ancho de computador: las hojas se ven como en el detalle (clases sm:)
        windowWidth: 1280,
        onclone: (d) => {
          const s = d.createElement("style");
          s.textContent = ".doc-print{box-shadow:none!important;--tw-ring-shadow:0 0 #0000!important;--tw-shadow:0 0 #0000!important}.print\\:hidden{display:none!important}";
          d.head.appendChild(s);
        },
      });
      // Alto de una página en píxeles del canvas
      const altoPaginaPx = Math.floor((canvas.width * altoPt) / anchoPt);
      if (canvas.height <= altoPaginaPx) {
        pagina(canvas.toDataURL("image/jpeg", 0.85), anchoPt, (canvas.height * anchoPt) / canvas.width);
      } else if (canvas.height <= altoPaginaPx * 1.3) {
        pagina(canvas.toDataURL("image/jpeg", 0.85), (altoPt * canvas.width) / canvas.height, altoPt);
      } else {
        const trozo = document.createElement("canvas");
        trozo.width = canvas.width;
        const ctx = trozo.getContext("2d")!;
        for (let y = 0; y < canvas.height; y += altoPaginaPx) {
          if (cancelado()) throw new Cancelado();
          const alto = Math.min(altoPaginaPx, canvas.height - y);
          trozo.height = alto;
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, trozo.width, alto);
          ctx.drawImage(canvas, 0, y, canvas.width, alto, 0, 0, canvas.width, alto);
          pagina(trozo.toDataURL("image/jpeg", 0.85), anchoPt, (alto * anchoPt) / canvas.width);
        }
        trozo.width = trozo.height = 0;
      }
      // Libera la memoria del canvas enseguida (Safari de iPhone la retiene)
      canvas.width = canvas.height = 0;
    }
  } finally {
    ajuste.remove();
  }
  return pdf.output("arraybuffer");
}

/** Una imagen (data URL) como JPEG o PNG que pdf-lib pueda incrustar; WebP y otras pasan por un canvas a JPEG. */
async function imagenParaPdf(src: string): Promise<{ tipo: "jpg" | "png"; bytes: Uint8Array }> {
  const { bytesDeDataUrl } = await import("@/nucleo/anexos");
  if (src.startsWith("data:image/jpeg")) return { tipo: "jpg", bytes: bytesDeDataUrl(src) };
  if (src.startsWith("data:image/png")) return { tipo: "png", bytes: bytesDeDataUrl(src) };
  const img = await new Promise<HTMLImageElement>((ok, mal) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => mal(new Error("No se pudo leer la imagen"));
    i.src = src;
  });
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0);
  const jpeg = c.toDataURL("image/jpeg", 0.85);
  c.width = c.height = 0;
  return { tipo: "jpg", bytes: bytesDeDataUrl(jpeg) };
}

/**
 * PDF del documento con sus anexos (pedido: «que al descargar el PDF vengan los anexos»): después
 * de las hojas del documento van las páginas de cada PDF anexo y cada imagen en su propia página
 * (ajustada a la hoja, centrada). Word y Excel no se pueden convertir a páginas en el navegador:
 * van incrustados como archivos adjuntos del PDF (panel de adjuntos de Acrobat, Edge o Chrome).
 * Devuelve el PDF y los anexos que no se pudieron unir (p. ej. un PDF protegido), para el ZIP.
 */
export async function unirAnexos(base: ArrayBuffer, anexos: import("@/nucleo/anexos").Anexo[], papel: "A4" | "letter", etiqueta?: string): Promise<{ pdf: ArrayBuffer; sinUnir: import("@/nucleo/anexos").Anexo[] }> {
  if (!anexos.length) return { pdf: base, sinUnir: [] };
  const [{ PDFDocument, StandardFonts, rgb }, { bytesDeDataUrl, claseAnexo }] = await Promise.all([import("pdf-lib"), import("@/nucleo/anexos")]);
  const doc = await PDFDocument.load(base);
  const [anchoPt, altoPt] = PAPEL[papel];
  const margen = 36;
  const sinUnir: import("@/nucleo/anexos").Anexo[] = [];
  // Pie de cada página anexa: nomenclatura, consecutivo y qué anexo es (impreso suelto, se sabe de qué documento es)
  const fuente = etiqueta ? await doc.embedFont(StandardFonts.Helvetica) : null;
  const total = anexos.filter((a) => a.src.startsWith("data:") && ["pdf", "imagen"].includes(claseAnexo(a.nombre))).length;
  let numero = 0;
  const marcar = (p: import("pdf-lib").PDFPage, nombre: string) => {
    if (!fuente || !etiqueta) return;
    const texto = textoWinAnsi(`${etiqueta} · Anexo ${numero} de ${total}: ${nombre}`).slice(0, 140);
    p.drawText(texto, { x: 24, y: 12, size: 7.5, font: fuente, color: rgb(0.39, 0.45, 0.55) });
  };
  for (const a of anexos) {
    if (!a.src.startsWith("data:")) {
      sinUnir.push(a);
      continue;
    }
    const clase = claseAnexo(a.nombre);
    try {
      if (clase === "pdf") {
        const otro = await PDFDocument.load(bytesDeDataUrl(a.src), { ignoreEncryption: true });
        const paginas = await doc.copyPages(otro, otro.getPageIndices());
        numero++;
        paginas.forEach((p) => marcar(doc.addPage(p), a.nombre));
      } else if (clase === "imagen") {
        const { tipo, bytes } = await imagenParaPdf(a.src);
        const img = tipo === "jpg" ? await doc.embedJpg(bytes) : await doc.embedPng(bytes);
        const escala = Math.min((anchoPt - 2 * margen) / img.width, (altoPt - 2 * margen) / img.height, 1);
        const w = img.width * escala;
        const h = img.height * escala;
        const p = doc.addPage([anchoPt, altoPt]);
        p.drawImage(img, { x: (anchoPt - w) / 2, y: altoPt - margen - h, width: w, height: h });
        numero++;
        marcar(p, a.nombre);
      } else {
        await doc.attach(bytesDeDataUrl(a.src), a.nombre, { mimeType: a.mime, description: `Anexo: ${a.nombre}`, creationDate: new Date(a.fecha), modificationDate: new Date(a.fecha) });
        // También va suelto en el ZIP: no todos los visores muestran los adjuntos del PDF
        sinUnir.push(a);
      }
    } catch {
      sinUnir.push(a);
    }
  }
  const bytes = await doc.save();
  return { pdf: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, sinUnir };
}

/** Texto que la fuente estándar del PDF (WinAnsi) puede escribir: conserva tildes y «·», quita lo demás. */
export function textoWinAnsi(t: string): string {
  return t.replace(/[^\x20-\x7E\u00A0-\u00FF]/gu, (c) => c.normalize("NFD").replace(/[^\x20-\x7E]/g, "") || "-");
}

/** ZIP con los PDF (nombre → contenido) y el índice. */
export async function armarZip(archivos: { nombre: string; datos: ArrayBuffer }[], csv: string): Promise<Blob> {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  for (const a of archivos) zip.file(a.nombre, a.datos, { binary: true });
  zip.file("indice.csv", csv);
  return zip.generateAsync({ type: "blob", compression: "STORE", mimeType: "application/zip" });
}

/**
 * Descarga un archivo: enlace con `download` (Chrome, Android y Safari de iPhone, que lo guarda en
 * «Archivos»). Devuelve la URL para ofrecer «Descargar de nuevo» (quien la crea la libera).
 */
export function descargar(blob: Blob, nombre: string): string {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  return url;
}
