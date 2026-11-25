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
export async function pdfDeHojas(raiz: HTMLElement, papel: "A4" | "letter", cancelado: () => boolean): Promise<ArrayBuffer> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas"), import("jspdf")]);
  const [anchoPt, altoPt] = PAPEL[papel];
  const pdf: JsPdf = new jsPDF({ unit: "pt", format: papel === "A4" ? "a4" : "letter", compress: true });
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
