// Pruebas de los documentos anexos (reporte técnico y cotización): qué archivos se aceptan, los
// límites y quién anexa (igual que guardar_espacio). Uso: npx tsx tests/unit/anexos.test.ts
import { ACEPTA, MAX_ANEXOS, MAX_BYTES_ANEXO, admiteAnexos, anexosDe, bytesDeDataUrl, claseAnexo, tamano, validarAnexos } from "../../src/nucleo/anexos";
import { puedeAnexar } from "../../src/nucleo/permisos";
import type { Documento, Estado, Usuario } from "../../src/nucleo/tipos";

let fallos = 0;
let casos = 0;
function igual<T>(nombre: string, r: T, esperado: T) {
  casos++;
  if (JSON.stringify(r) !== JSON.stringify(esperado)) {
    fallos++;
    console.log(`✗ ${nombre}: ${JSON.stringify(r)} (esperado ${JSON.stringify(esperado)})`);
  }
}

// Formatos
igual("el reporte admite anexos", admiteAnexos("reporte"), true);
igual("la cotización admite anexos", admiteAnexos("cotizacion"), true);
igual("el permiso no", admiteAnexos("permiso"), false);
igual("accept incluye pdf, docx y xlsx", [".pdf", ".docx", ".xlsx", ".png"].every((e) => ACEPTA.split(",").includes(e)), true);

// Clase del archivo (ícono)
igual("clase pdf", claseAnexo("Ficha.PDF"), "pdf");
igual("clase word", claseAnexo("propuesta.docx"), "word");
igual("clase excel", claseAnexo("precios.xls"), "excel");
igual("clase imagen", claseAnexo("plano.jpeg"), "imagen");
igual("clase otro", claseAnexo("sin-extension"), "otro");

// Tamaño legible
igual("KB", tamano(850 * 1024), "850 KB");
igual("mínimo 1 KB", tamano(10), "1 KB");
igual("MB con coma", tamano(2.4 * 1024 * 1024), "2,4 MB");

// Validación
const f = (name: string, size = 1000) => ({ name, size });
igual("válidos", validarAnexos([f("a.pdf"), f("b.xlsx")], []).validos, [0, 1]);
igual("tipo no admitido", validarAnexos([f("virus.exe")], []).avisos.length, 1);
igual("muy pesado", validarAnexos([f("grande.pdf", MAX_BYTES_ANEXO + 1)], []).validos, []);
igual("justo en el límite", validarAnexos([f("justo.pdf", MAX_BYTES_ANEXO)], []).validos, [0]);
igual("vacío", validarAnexos([f("vacio.pdf", 0)], []).validos, []);
igual("repetido contra lo anexado (sin mayúsculas)", validarAnexos([f("Ficha.pdf")], [{ nombre: "ficha.PDF" }]).validos, []);
igual("repetido en la misma selección", validarAnexos([f("x.pdf"), f("x.pdf")], []).validos, [0]);
const llenos = Array.from({ length: MAX_ANEXOS - 1 }, (_, i) => ({ nombre: `a${i}.pdf` }));
igual("solo cabe uno más", validarAnexos([f("n1.pdf"), f("n2.pdf")], llenos).validos, [0]);
igual("lleno: ninguno", validarAnexos([f("n1.pdf")], [...llenos, { nombre: "z.pdf" }]).validos, []);

// Contenido binario (ZIP)
igual("bytes de data URL", Array.from(bytesDeDataUrl("data:text/plain;base64,SG9sYQ==")), [72, 111, 108, 97]);
igual("anexosDe sin anexos", anexosDe({ datos: {} }), []);
igual("anexosDe con basura", anexosDe({ datos: { anexos: "x" } }), []);

// Quién anexa (mismas reglas que guardar_espacio en 0016)
const u = (id: string, rol: Usuario["rol"]): Usuario => ({ id, nombre: id, cargo: "", rol, email: `${id}@ejemplo.test`, activo: true });
const tecnico = u("u-t", "tecnico");
const otro = u("u-t2", "tecnico");
const supervisor = u("u-s", "supervisor");
const admin = u("u-a", "admin");
const cliente = { ...u("u-c", "cliente"), clienteId: "c-1" };
const doc = (tipo: Documento["tipo"], estado: Estado, autorId = tecnico.id) => ({ id: "d", tipo, codigo: "X", consecutivo: 1, estado, autorId, clienteId: "c-1", creado: "", actualizado: "", historial: [], datos: {} }) as unknown as Documento;

for (const e of ["borrador", "en_revision", "rechazado"] as Estado[]) igual(`autor anexa en ${e}`, puedeAnexar(tecnico, doc("reporte", e)), true);
for (const e of ["aprobado", "cerrado"] as Estado[]) igual(`autor no anexa en ${e}`, puedeAnexar(tecnico, doc("reporte", e)), false);
igual("otro técnico no", puedeAnexar(otro, doc("reporte", "borrador")), false);
igual("supervisor no toca lo ajeno", puedeAnexar(supervisor, doc("reporte", "en_revision")), false);
igual("supervisor en lo suyo sí", puedeAnexar(supervisor, doc("reporte", "borrador", supervisor.id)), true);
igual("admin siempre (aprobado)", puedeAnexar(admin, doc("reporte", "aprobado")), true);
igual("admin en cotización cerrada", puedeAnexar(admin, doc("cotizacion", "cerrado", admin.id)), true);
igual("técnico no en cotización (comercial)", puedeAnexar(tecnico, doc("cotizacion", "borrador")), false);
igual("cliente nunca", puedeAnexar(cliente, doc("reporte", "borrador")), false);
igual("formato sin anexos (permiso)", puedeAnexar(admin, doc("permiso", "borrador")), false);

console.log(fallos ? `\n${fallos} de ${casos} casos fallaron` : `✓ anexos: ${casos} casos`);
process.exit(fallos ? 1 : 0);
