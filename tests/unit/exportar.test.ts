// Pruebas de «Exportar mes» (@/nucleo/exportar): selección por filtros y permisos, nombres de
// archivo del ZIP, indice.csv y claves del acta enmascaradas en lote.
// Datos ficticios (semilla de la demo). Uso: npx tsx tests/unit/exportar.test.ts
// El registro primero (resuelve el ciclo módulos ↔ plantillas, como la app)
import { infoDoc } from "../../src/modulos/registro";
import { actaVacia } from "../../src/modulos/actas/catalogo";
import { MASCARA } from "../../src/modulos/actas/claves";
import type { DatosActa } from "../../src/modulos/actas/tipos";
import { USUARIOS_SEED, documentosSeed } from "../../src/nucleo/datos/seed";
import { textoWinAnsi } from "../../src/nucleo/exportar-pdf";
import {
  ESTADOS_EXPORTAR,
  celdaCsv,
  csvIndice,
  esMes,
  filasIndice,
  filtrosDeQuery,
  mesesCon,
  nombrePdf,
  codigoFormatoArchivo,
  formatoArchivoDoc,
  etiquetaDoc,
  nombreAnexo,
  nombreZip,
  nombresUnicos,
  papelDe,
  paraLote,
  parteArchivo,
  puedeRevelarAlguno,
  queryExportar,
  seleccionarMes,
  tituloMes,
} from "../../src/nucleo/exportar";
import type { Documento, Usuario } from "../../src/nucleo/tipos";

let fallos = 0;
let casos = 0;
function igual<T>(nombre: string, r: T, esperado: T) {
  casos++;
  if (JSON.stringify(r) !== JSON.stringify(esperado)) {
    fallos++;
    console.log(`✗ ${nombre}: ${JSON.stringify(r)} (esperado ${JSON.stringify(esperado)})`);
  }
}
void infoDoc;

const usr = (id: string) => USUARIOS_SEED.find((u) => u.id === id) as Usuario;
const [tec1, tec2, sup, adm, cli] = ["u-tec1", "u-tec2", "u-sup", "u-adm", "u-cli"].map(usr);

// Acta con claves de octubre, de tec2 (aprobada)
const acta: Documento = {
  id: "d-act-x",
  codigo: "ACT-001-26",
  consecutivo: 1,
  tipo: "acta",
  estado: "aprobado",
  autorId: "u-tec2",
  clienteId: "c-mirador",
  creado: "2026-10-20T09:00:00",
  actualizado: "2026-10-20T09:00:00",
  historial: [],
  datos: { ...actaVacia("2026-10-20"), cliente: "Centro Comercial Mirador de la Bahía", claveMaestra: "9137", claveInstalador: "8642", usuarios: [{ id: "us1", nombre: "Rosa", cargo: "Administradora", usuario: "01", claveTelefonica: "7315", telefono: "", celular: "" }] } as unknown as DatosActa,
} as unknown as Documento;
const docs = [...documentosSeed(), acta];
const codigos = (l: Documento[]) => l.map((d) => d.codigo);

// ── Selección por filtros (octubre de 2026 en la semilla)
igual("mes válido", [esMes("2026-10"), esMes("2026-13"), esMes("2026-1"), esMes(""), esMes(null)], [true, false, false, false, false]);
igual("estados por defecto", ESTADOS_EXPORTAR, ["aprobado", "cerrado"]);
igual("admin: aprobados y cerrados del mes, en orden de fecha", codigos(seleccionarMes(adm, docs, { mes: "2026-10" })), ["LG-001-26", "RT-011-26", "PT-004-26", "COT-002-26", "RQ-001-26", "ACT-001-26"].sort((a, b) => {
  const f = (c: string) => docs.find((d) => d.codigo === c)!.creado + c;
  return f(a).localeCompare(f(b));
}));
igual("admin: todos los estados del mes", seleccionarMes(adm, docs, { mes: "2026-10", estados: ["borrador", "en_revision", "aprobado", "rechazado", "cerrado"] }).length, 13);
igual("SST: sin lo comercial (cotización)", codigos(seleccionarMes(sup, docs, { mes: "2026-10" })).includes("COT-002-26"), false);
igual("por tipo", codigos(seleccionarMes(adm, docs, { mes: "2026-10", tipo: "reporte" })), ["RT-011-26"]);
igual("por cliente", codigos(seleccionarMes(adm, docs, { mes: "2026-10", clienteId: "c-clay" })).sort(), ["COT-002-26", "LG-001-26", "RT-011-26"]);
igual("por proyecto", codigos(seleccionarMes(adm, docs, { mes: "2026-10", proyectoId: "p-1" })).sort(), ["COT-002-26", "LG-001-26"]);
igual("sin proyecto", codigos(seleccionarMes(adm, docs, { mes: "2026-10", proyectoId: "ninguno" })).includes("ACT-001-26"), true);
igual("por estado", codigos(seleccionarMes(adm, docs, { mes: "2026-10", estados: ["borrador"] })), ["RT-010-26", "COT-003-26"].filter((c) => docs.find((d) => d.codigo === c)));
igual("otro mes", codigos(seleccionarMes(adm, docs, { mes: "2026-05" })), ["PT-001-26", "RT-001-26"].sort((a, b) => docs.find((d) => d.codigo === a)!.creado.localeCompare(docs.find((d) => d.codigo === b)!.creado)));
igual("mes inválido: nada", seleccionarMes(adm, docs, { mes: "octubre" }).length, 0);
// Permisos: el técnico solo los suyos, aunque reciba todos
igual("técnico 1: solo los suyos", seleccionarMes(tec1, docs, { mes: "2026-10", estados: ["borrador", "en_revision", "aprobado", "rechazado", "cerrado"] }).every((d) => d.autorId === "u-tec1"), true);
igual("técnico 1: no ve el acta ajena", codigos(seleccionarMes(tec1, docs, { mes: "2026-10" })), ["LG-001-26"]);
igual("técnico 2: su acta y lo suyo", codigos(seleccionarMes(tec2, docs, { mes: "2026-10" })).sort(), ["ACT-001-26", "PT-004-26", "RQ-001-26", "RT-011-26"]);
const delCliente = seleccionarMes(cli, docs, { mes: "2026-10", estados: ["borrador", "en_revision", "aprobado", "rechazado", "cerrado"] });
igual("cliente: solo los suyos aprobados o cerrados y visibles para él", delCliente.every((d) => d.clienteId === "c-clay" && ["aprobado", "cerrado"].includes(d.estado) && infoDoc(d.tipo).visibleCliente), true);
igual("cliente: sin la legalización de gastos (interna)", codigos(delCliente).includes("LG-001-26"), false);
igual("cliente: aunque pida otro cliente, nada ajeno", seleccionarMes(cli, docs, { mes: "2026-10", clienteId: "c-tango" }).length, 0);
igual("meses con documentos", mesesCon(docs).slice(0, 2), [{ mes: "2026-10", n: 13 }, { mes: "2026-09", n: 3 }]);

// ── Query de /imprimir?mes=…
const q = queryExportar({ mes: "2026-10", tipo: "reporte", clienteId: "c-clay", proyectoId: "", estados: ["aprobado"] }, true);
igual("query", q.toString(), "mes=2026-10&tipo=reporte&cliente=c-clay&estados=aprobado&claves=1");
igual("query sin claves por defecto", queryExportar({ mes: "2026-10" }).toString(), "mes=2026-10");
igual("filtros de la query", filtrosDeQuery(new URLSearchParams("mes=2026-10&tipo=reporte&estados=aprobado,xx,cerrado")), { mes: "2026-10", tipo: "reporte", clienteId: "", proyectoId: "", estados: ["aprobado", "cerrado"] });

// ── Nombres de archivo
igual("parte sin tildes ni símbolos", parteArchivo("Panadería «La Espiga» / Ñoño & Cía."), "Panaderia-La-Espiga-Nono-Cia");
igual("parte vacía", parteArchivo("  ///  "), "");
igual("parte larga recortada sin guion final", parteArchivo("a".repeat(59) + " b", 60), "a".repeat(59));
const rt = docs.find((d) => d.codigo === "RT-011-26")!;
igual("nombre del PDF", nombrePdf(rt), `FO-GSST-22_RT-011-26_Ladrillera-Arcillas-del-Caribe_${rt.creado.slice(0, 10)}.pdf`);
igual("nombre con cliente raro", nombrePdf({ ...acta, codigo: "ACT/001:26", datos: { ...acta.datos, cliente: '..\\..\\etc "x"' } } as Documento), "7PA-F1-13_ACT-001-26_etc-x_2026-10-20.pdf");
igual("sin cliente", nombrePdf({ ...acta, datos: { ...acta.datos, cliente: "" } } as Documento), "7PA-F1-13_ACT-001-26_sin-cliente_2026-10-20.pdf");
// Nomenclatura: código del formato (sin «por confirmar»; provisional, fuera) + consecutivo
igual("código de formato limpio", [codigoFormatoArchivo("FO-COM-01 (por confirmar)"), codigoFormatoArchivo("FO-???-?? por confirmar"), codigoFormatoArchivo("FO-GSST-?? por confirmar"), codigoFormatoArchivo(""), codigoFormatoArchivo(" 7PA/F1-13 ")], ["FO-COM-01", "", "", "", "7PA/F1-13"]);
igual("formato por tipo", [formatoArchivoDoc({ tipo: "reporte" }), formatoArchivoDoc({ tipo: "cotizacion" }), formatoArchivoDoc({ tipo: "requerimiento" })], ["FO-GSST-22", "FO-COM-01", ""]);
igual("etiqueta", [etiquetaDoc(rt), etiquetaDoc({ tipo: "requerimiento", codigo: "REQ-003-26" })], ["FO-GSST-22 · RT-011-26", "REQ-003-26"]);
igual("anexo descargado", [nombreAnexo({ tipo: "cotizacion", codigo: "COT-012-26" }, "Plano de instalación.JPG"), nombreAnexo({ tipo: "requerimiento", codigo: "REQ-003-26" }, "ficha técnica.v2.pdf"), nombreAnexo(rt, "sin extension")], ["FO-COM-01_COT-012-26_Plano-de-instalacion.jpg", "REQ-003-26_ficha-tecnica-v2.pdf", "FO-GSST-22_RT-011-26_sin-extension"]);
igual("texto del pie (WinAnsi)", textoWinAnsi("FO-COM-01 · COT-012-26 · Anexo 1 de 2: Cámara “domo” 📷 ŝ"), "FO-COM-01 · COT-012-26 · Anexo 1 de 2: Cámara -domo- - s");
igual("nombres únicos", nombresUnicos(["a.pdf", "b.pdf", "A.pdf", "a.pdf"]), ["a.pdf", "b.pdf", "A-2.pdf", "a-3.pdf"]);
igual("zip", [nombreZip("2026-10"), nombreZip("x")], ["ControlOne_2026-10.zip", "ControlOne_mes.zip"]);
igual("título de la impresión del mes", tituloMes("2026-10"), "ControlOne_2026-10");
igual("papel", [papelDe("permiso"), papelDe("gasto"), papelDe("reporte"), papelDe("acta")], ["A4", "A4", "letter", "letter"]);

// ── CSV
igual("celda simple", celdaCsv("RT-001-26"), "RT-001-26");
igual("celda con coma y comillas", celdaCsv('Hotel "Brisas", torre B'), '"Hotel ""Brisas"", torre B"');
igual("celda con salto de línea", celdaCsv("a\nb"), '"a\nb"');
igual("celda sin fórmulas", [celdaCsv("=1+1"), celdaCsv("+57"), celdaCsv("@x"), celdaCsv("-2")], ["'=1+1", "'+57", "'@x", "'-2"]);
const sel = seleccionarMes(adm, docs, { mes: "2026-10", tipo: "reporte" });
const nombres = sel.map(nombrePdf);
const filas = filasIndice(sel, (id) => USUARIOS_SEED.find((u) => u.id === id)?.nombre ?? "—", nombres);
igual("fila del índice", filas[0], { codigo: "RT-011-26", tipo: "Reporte técnico", cliente: "Ladrillera Arcillas del Caribe", fecha: rt.creado.slice(0, 10), estado: infoDoc("reporte").etiquetasEstado.aprobado, autor: "Julián Herrera Pacheco", archivo: nombres[0] });
const csv = csvIndice(filas);
igual("csv con BOM y cabecera", csv.startsWith("﻿codigo,tipo,cliente,fecha,estado,autor,archivo\r\n"), true);
igual("csv: una línea por documento + cabecera", csv.trimEnd().split("\r\n").length, sel.length + 1);
igual("csv: la fila", csv.split("\r\n")[1], `RT-011-26,Reporte técnico,Ladrillera Arcillas del Caribe,${rt.creado.slice(0, 10)},${infoDoc("reporte").etiquetasEstado.aprobado},Julián Herrera Pacheco,${nombres[0]}`);

// ── Claves del acta en lote: siempre enmascaradas, salvo pedirlas y poder verlas
const claves = (d: Documento["datos"]) => {
  const a = d as DatosActa;
  return [a.claveMaestra, a.claveInstalador, a.usuarios[0].claveTelefonica];
};
igual("lote sin pedirlas (admin): enmascaradas", claves(paraLote(adm, acta, false).datos), [MASCARA, MASCARA, MASCARA]);
igual("lote sin pedirlas (autor): enmascaradas", claves(paraLote(tec2, acta, false).datos), [MASCARA, MASCARA, MASCARA]);
igual("lote pedidas por admin: visibles", claves(paraLote(adm, acta, true).datos), ["9137", "8642", "7315"]);
igual("lote pedidas por la coordinación: visibles", paraLote(sup, acta, true).verSensibles, true);
igual("lote pedidas por el autor: visibles", paraLote(tec2, acta, true).verSensibles, true);
igual("lote pedidas por otro técnico: enmascaradas", claves(paraLote(tec1, acta, true).datos), [MASCARA, MASCARA, MASCARA]);
igual("lote pedidas por el cliente: enmascaradas", claves(paraLote({ ...cli, clienteId: "c-mirador" }, acta, true).datos), [MASCARA, MASCARA, MASCARA]);
igual("el lote no cambia el documento", (acta.datos as DatosActa).claveMaestra, "9137");
igual("otros formatos: tal cual", paraLote(adm, rt, false).datos, rt.datos);
igual("ofrece revelar: admin con acta", puedeRevelarAlguno(adm, [rt, acta]), true);
igual("no ofrece revelar: sin acta", puedeRevelarAlguno(adm, [rt]), false);
igual("no ofrece revelar: cliente", puedeRevelarAlguno({ ...cli, clienteId: "c-mirador" }, [acta]), false);
igual("no ofrece revelar: técnico que no es el autor", puedeRevelarAlguno(tec1, [acta]), false);

console.log(fallos ? `\n${fallos} de ${casos} casos fallaron` : `✓ exportar: ${casos} casos`);
process.exit(fallos ? 1 : 0);
