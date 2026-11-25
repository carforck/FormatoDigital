// Pruebas del parche del espacio de la empresa (src/nucleo/datos/cambios.ts): lo que se envía a
// guardar_espacio (0016), cómo se aplica y cómo se fusiona sin perder trabajo cuando otra persona
// guardó antes (auditoría C3). Uso: npx tsx tests/unit/cambios.test.ts
import { aplicarCambios, calcularCambios, canonico, conConsecutivo, rebasar, vacio, type EstadoCompartido } from "../../src/nucleo/datos/cambios";

let fallos = 0;
let casos = 0;
function igual<T>(nombre: string, r: T, esperado: T) {
  casos++;
  if (JSON.stringify(r) !== JSON.stringify(esperado)) {
    fallos++;
    console.log(`✗ ${nombre}: ${JSON.stringify(r)} (esperado ${JSON.stringify(esperado)})`);
  }
}

const doc = (id: string, x: Record<string, unknown> = {}) => ({ id, tipo: "reporte", autorId: "u1", estado: "borrador", codigo: "RT-001-26", consecutivo: 1, creado: "2026-11-20T08:00:00", datos: { asunto: id }, historial: [], ...x });
const base: EstadoCompartido = {
  usuarios: [{ id: "u1", nombre: "Ana", rol: "tecnico" }],
  clientes: [{ id: "c1", nombre: "Cliente 1", correo: "" }],
  documentos: [doc("d1"), doc("d2", { codigo: "RT-002-26", consecutivo: 2 })],
  notificaciones: [],
  auditoria: [],
  cuentas: [],
  proyectos: [],
  equipos: [],
  enlaces: [],
  config: { empresa: "X", banco: "B", opcionesPropias: { "permiso.epp": ["Arnés"] } },
  consecutivos: { "reporte-2026": 2 },
};

// ── Canónico: el orden de las propiedades no importa
igual("canónico ordena claves", canonico({ b: 1, a: { d: 2, c: [1, { z: 0, y: undefined }] } }), canonico({ a: { c: [1, { z: 0 }], d: 2 }, b: 1 }));

// ── Sin cambios: parche vacío
igual("sin cambios: vacío", vacio(calcularCambios(base, { ...base })), true);
igual("misma información en otro objeto: vacío", vacio(calcularCambios(base, JSON.parse(JSON.stringify(base)))), true);

// ── Un documento editado, uno nuevo y uno borrado
const d1b = { ...doc("d1"), datos: { asunto: "editado" } };
const d3 = doc("d3", { codigo: "RT-003-26", consecutivo: 3 });
const local: EstadoCompartido = { ...base, documentos: [d3, d1b], consecutivos: { "reporte-2026": 3 }, auditoria: [{ id: "a1", usuarioId: "u1", accion: "Creó" }] };
const c = calcularCambios(base, local);
igual("poner: nuevo y editado", c.colecciones?.documentos?.poner?.map((x) => x.id), ["d3", "d1"]);
igual("quitar: el borrado", c.colecciones?.documentos?.quitar, ["d2"]);
igual("auditoria nueva", c.colecciones?.auditoria?.poner?.length, 1);
igual("consecutivos que subieron", c.consecutivos, { "reporte-2026": 3 });
igual("colecciones sin cambio no van", c.colecciones?.clientes, undefined);
igual("config sin cambio no va", c.config, undefined);
const aplicado = aplicarCambios(base, c);
igual("aplicar reproduce lo local (documentos)", (aplicado.documentos as { id: string }[]).map((x) => x.id), ["d3", "d1"]);
igual("aplicar reproduce lo local (contenido)", canonico(aplicado.documentos), canonico(local.documentos));

// ── Usuarios y clientes nuevos van al final
const cCli = calcularCambios(base, { ...base, clientes: [...(base.clientes as object[]), { id: "c2", nombre: "Cliente 2" }] });
igual("cliente nuevo al final", (aplicarCambios(base, cCli).clientes as { id: string }[]).map((x) => x.id), ["c1", "c2"]);

// ── Configuración por clave y opciones como altas y bajas
const cCfg = calcularCambios(base, { ...base, config: { empresa: "Y", opcionesPropias: { "permiso.epp": ["Arnés", "Casco"], "x.y": ["Z"] } } });
igual("config: clave cambiada y clave quitada (null)", cCfg.config, { empresa: "Y", banco: null });
igual("opciones: altas", cCfg.opciones?.agregar, { "permiso.epp": ["Casco"], "x.y": ["Z"] });
igual("opciones: sin bajas", cCfg.opciones?.quitar, undefined);
igual("aplicar config", aplicarCambios(base, cCfg).config, { empresa: "Y", opcionesPropias: { "permiso.epp": ["Arnés", "Casco"], "x.y": ["Z"] } });
const cBaja = calcularCambios(base, { ...base, config: { ...(base.config as object), opcionesPropias: { "permiso.epp": [] } } });
igual("opciones: baja", cBaja.opciones?.quitar, { "permiso.epp": ["Arnés"] });

// ── Consecutivos: nunca bajan
igual("consecutivo menor no se envía", calcularCambios(base, { ...base, consecutivos: { "reporte-2026": 1 } }).consecutivos, undefined);
igual("aplicar consecutivo menor no baja", aplicarCambios(base, { consecutivos: { "reporte-2026": 1 } }).consecutivos, { "reporte-2026": 2 });

// ── Rebase: otra persona guardó antes (C3)
// Remoto: alguien aprobó d2 y agregó un cliente; localmente se editó d1 → se fusiona sin conflicto
const remoto: EstadoCompartido = {
  ...base,
  documentos: [doc("d1"), doc("d2", { codigo: "RT-002-26", consecutivo: 2, estado: "aprobado" })],
  clientes: [...(base.clientes as object[]), { id: "c9", nombre: "Otro" }],
};
const soloD1 = calcularCambios(base, { ...base, documentos: [d1b, base.documentos![1 as never]] as never });
const r1 = rebasar(base, soloD1, remoto);
igual("rebase sin conflicto: no hay conflictos", r1.conflictos.length, 0);
igual("rebase: lo local se aplica", (r1.estado.documentos as { id: string; datos: { asunto: string } }[]).find((x) => x.id === "d1")?.datos.asunto, "editado");
igual("rebase: lo remoto se conserva (aprobado)", (r1.estado.documentos as { id: string; estado: string }[]).find((x) => x.id === "d2")?.estado, "aprobado");
igual("rebase: lo remoto se conserva (cliente)", (r1.estado.clientes as { id: string }[]).map((x) => x.id), ["c1", "c9"]);

// El mismo documento cambió en los dos lados: gana el servidor y lo local se devuelve
const remoto2: EstadoCompartido = { ...base, documentos: [{ ...doc("d1"), datos: { asunto: "del otro" } }, base.documentos![1 as never]] as never };
const r2 = rebasar(base, soloD1, remoto2);
igual("conflicto en el mismo elemento", r2.conflictos.map((x) => `${x.coleccion}:${x.id}`), ["documentos:d1"]);
igual("conflicto: queda lo del servidor", (r2.estado.documentos as { id: string; datos: { asunto: string } }[]).find((x) => x.id === "d1")?.datos.asunto, "del otro");
igual("conflicto: lo local se devuelve", (r2.conflictos[0].local as { datos: { asunto: string } }).datos.asunto, "editado");
igual("conflicto: no queda en el parche rebasado", r2.cambios.colecciones?.documentos, undefined);

// Borrar algo que otro cambió: conflicto (no se borra)
const r3 = rebasar(base, { colecciones: { documentos: { quitar: ["d2"] } } }, remoto);
igual("quitar algo cambiado por otro: conflicto", r3.conflictos.map((x) => x.id), ["d2"]);
igual("quitar algo cambiado por otro: sigue", (r3.estado.documentos as { id: string }[]).some((x) => x.id === "d2"), true);
// Borrar algo que nadie tocó: se borra
const r4 = rebasar(base, { colecciones: { documentos: { quitar: ["d1"] } } }, remoto);
igual("quitar algo intacto: se borra", (r4.estado.documentos as { id: string }[]).map((x) => x.id), ["d2"]);

// Opciones y consecutivos se fusionan sin choque
const remotoOp: EstadoCompartido = { ...base, config: { ...(base.config as object), opcionesPropias: { "permiso.epp": ["Arnés", "Guantes"] } } };
const r5 = rebasar(base, cCfg, remotoOp);
igual("opciones de los dos lados", (r5.estado.config as { opcionesPropias: Record<string, string[]> }).opcionesPropias["permiso.epp"], ["Arnés", "Guantes", "Casco"]);

// Mismo consecutivo tomado por otra persona: el documento nuevo pasa al siguiente libre
const nuevoLocal = doc("d-local", { codigo: "RT-003-26", consecutivo: 3 });
const remoto3: EstadoCompartido = { ...base, documentos: [doc("d-otro", { codigo: "RT-003-26", consecutivo: 3 }), ...(base.documentos as object[])], consecutivos: { "reporte-2026": 3 } };
const cNuevo = calcularCambios(base, { ...base, documentos: [nuevoLocal, ...(base.documentos as object[])], consecutivos: { "reporte-2026": 3 } });
const r6 = rebasar(base, cNuevo, remoto3);
const renum = (r6.estado.documentos as { id: string; codigo: string; consecutivo: number }[]).find((x) => x.id === "d-local");
igual("renumerado: código siguiente", renum?.codigo, "RT-004-26");
igual("renumerado: consecutivo", renum?.consecutivo, 4);
igual("renumerado: la serie sube", (r6.estado.consecutivos as Record<string, number>)["reporte-2026"], 4);
igual("renumerado: el del otro se conserva", (r6.estado.documentos as { id: string; codigo: string }[]).find((x) => x.id === "d-otro")?.codigo, "RT-003-26");
igual("conConsecutivo", [conConsecutivo("PRY-009-26", 12), conConsecutivo("SIN-FORMATO", 3)], ["PRY-012-26", "SIN-FORMATO"]);

console.log(`\n${casos - fallos}/${casos} pruebas del parche del espacio`);
if (fallos) process.exit(1);
