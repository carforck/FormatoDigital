// Pruebas del plano de instalación (pedido de Magno): etiquetas, leyenda, metros de cable, ítems
// sugeridos, cables amarrados a los equipos y que el plano pase del requerimiento a la cotización.
// Uso: npx tsx tests/unit/plano.test.ts
import { admiteAnexos, type Anexo } from "../../src/nucleo/anexos";
import {
  TIPOS_CABLE,
  TIPOS_EQUIPO,
  borrarEquipo,
  enPlano,
  itemsSugeridos,
  leyenda,
  metrosCable,
  moverEquipo,
  nombrePlano,
  planoVacio,
  resumenPlano,
  siguienteEtiqueta,
  type Plano,
} from "../../src/nucleo/plano";
import { CATALOGO_SERVICIOS } from "../../src/modulos/cotizaciones/catalogo";
import { cotizacionDesdeRequerimiento } from "../../src/modulos/requerimientos/conversion";
import { requerimientoVacio } from "../../src/modulos/requerimientos/catalogo";

let fallos = 0;
let casos = 0;
function igual<T>(nombre: string, r: T, esperado: T) {
  casos++;
  if (JSON.stringify(r) !== JSON.stringify(esperado)) {
    fallos++;
    console.log(`✗ ${nombre}: ${JSON.stringify(r)} (esperado ${JSON.stringify(esperado)})`);
  }
}

// Catálogos coherentes
igual("claves de equipo únicas", new Set(TIPOS_EQUIPO.map((t) => t.clave)).size, TIPOS_EQUIPO.length);
igual("claves de cable únicas", new Set(TIPOS_CABLE.map((t) => t.clave)).size, TIPOS_CABLE.length);
const servicios = new Set(CATALOGO_SERVICIOS.map((s) => s.descripcion));
igual("los servicios de los equipos existen en el catálogo", TIPOS_EQUIPO.filter((t) => t.servicio && !servicios.has(t.servicio)).map((t) => t.clave), []);
igual("los servicios de los cables existen en el catálogo", TIPOS_CABLE.filter((t) => t.servicio && !servicios.has(t.servicio)).map((t) => t.clave), []);
igual("solo las cámaras llevan cono de visión", TIPOS_EQUIPO.filter((t) => t.conVision).map((t) => t.clave), ["domo", "bala", "ptz"]);

// Coordenadas dentro del plano
igual("enPlano limita a 0–1", enPlano({ x: -0.2, y: 1.4 }), { x: 0, y: 1 });
igual("enPlano deja los puntos válidos", enPlano({ x: 0.25, y: 0.5 }), { x: 0.25, y: 0.5 });

// Etiquetas
igual("primera cámara C1", siguienteEtiqueta("C", []), "C1");
igual("siguiente C3", siguienteEtiqueta("C", [{ etiqueta: "C1" }, { etiqueta: "C2" }]), "C3");
igual("reutiliza el hueco", siguienteEtiqueta("C", [{ etiqueta: "C1" }, { etiqueta: "C3" }]), "C2");
igual("prefijos distintos no chocan", siguienteEtiqueta("S", [{ etiqueta: "C1" }, { etiqueta: "SW1" }]), "S1");

// Plano de ejemplo: 1000×500 px que miden 20 m de ancho
const base: Plano = {
  ...planoVacio("data:image/jpeg;base64,AAAA", 1000, 500),
  metrosAncho: 20,
  equipos: [
    { id: "e1", tipo: "domo", etiqueta: "C1", x: 0.1, y: 0.1, angulo: 0 },
    { id: "e2", tipo: "domo", etiqueta: "C2", x: 0.5, y: 0.1, angulo: 90 },
    { id: "e3", tipo: "ptz", etiqueta: "C3", x: 0.9, y: 0.9, angulo: 180 },
    { id: "e4", tipo: "grabador", etiqueta: "G1", x: 0.5, y: 0.5 },
    { id: "e5", tipo: "grabador", etiqueta: "G2", x: 0.6, y: 0.5 },
    { id: "e6", tipo: "sensor", etiqueta: "S1", x: 0.3, y: 0.3 },
  ],
  cables: [
    // 0.5 del ancho = 10 m en horizontal
    { id: "c1", tipo: "utp", puntos: [{ x: 0.5, y: 0.5, equipoId: "e4" }, { x: 0.5, y: 0.1, equipoId: "e2" }] }, // 0.4 del alto = 0.4×20×0.5 = 4 m
    { id: "c2", tipo: "utp", puntos: [{ x: 0, y: 0 }, { x: 0.5, y: 0 }] }, // 10 m
    { id: "c3", tipo: "alarma", puntos: [{ x: 0.3, y: 0.3, equipoId: "e6" }, { x: 0.3, y: 0.3 }] }, // 0 m
    { id: "c4", tipo: "fibra", puntos: [{ x: 0.1, y: 0.1 }] }, // un solo punto: no cuenta
  ],
};

// Metros de cable
igual("vertical: 4 m", Math.round(metrosCable(base.cables[0], base)! * 100) / 100, 4);
igual("horizontal: 10 m", metrosCable(base.cables[1], base), 10);
igual("sin escala no hay metros", metrosCable(base.cables[1], { ...base, metrosAncho: undefined }), null);
igual("en diagonal (3-4-5)", metrosCable({ puntos: [{ x: 0, y: 0 }, { x: 0.15, y: 0.4 }] }, { ancho: 1000, alto: 500, metrosAncho: 20 }), 5);

// Leyenda en el orden de la paleta
const ley = leyenda(base);
igual(
  "leyenda: equipos y cables con cantidades",
  ley.map((f) => [f.clave, f.cantidad, f.metros ?? null]),
  [
    ["domo", 2, null],
    ["ptz", 1, null],
    ["grabador", 2, null],
    ["sensor", 1, null],
    ["utp", 2, 14],
    ["alarma", 1, 0],
  ],
);
igual("el cable de un solo punto no sale en la leyenda", ley.some((f) => f.clave === "fibra"), false);
igual("sin escala, los cables cuentan tramos", leyenda({ ...base, metrosAncho: undefined }).find((f) => f.clave === "utp")?.metros, undefined);
igual("plano vacío: leyenda vacía", leyenda(planoVacio("x", 10, 10)), []);
igual("resumen", resumenPlano(base), "2 × Cámara domo, 1 × Cámara PTZ, 2 × Grabador DVR/NVR, 1 × Sensor de movimiento, 14 m de UTP, 0 m de cable de alarma");
igual("resumen vacío", resumenPlano(planoVacio("x", 10, 10)), "Plano sin equipos ni cables");

// Ítems sugeridos para la cotización
igual(
  "ítems: las cámaras suman, el NVR se configura una vez, UTP en metros",
  itemsSugeridos(base),
  [
    { descripcion: "Instalación de cámara IP", cantidad: 3 },
    { descripcion: "Configuración de NVR y acceso remoto", cantidad: 1 },
    { descripcion: "Cableado UTP categoría 6", cantidad: 14 },
  ],
);
igual("sin escala no sugiere metros de UTP", itemsSugeridos({ ...base, metrosAncho: undefined }).some((i) => i.descripcion.startsWith("Cableado")), false);

// Mover un equipo arrastra los puntos de cable amarrados a él
const movido = moverEquipo(base, "e4", { x: 0.7, y: 0.8 });
igual("el equipo se movió", movido.equipos.find((e) => e.id === "e4"), { id: "e4", tipo: "grabador", etiqueta: "G1", x: 0.7, y: 0.8 });
igual("el cable amarrado lo sigue", movido.cables[0].puntos[0], { x: 0.7, y: 0.8, equipoId: "e4" });
igual("el otro extremo no se mueve", movido.cables[0].puntos[1], { x: 0.5, y: 0.1, equipoId: "e2" });
igual("los cables sin amarre no cambian", movido.cables[1], base.cables[1]);
igual("mover no sale del plano", moverEquipo(base, "e1", { x: 2, y: -1 }).equipos[0], { id: "e1", tipo: "domo", etiqueta: "C1", x: 1, y: 0, angulo: 0 });
igual("no cambia el plano original", base.equipos[3].x, 0.5);

// Borrar un equipo suelta los cables
const sinG1 = borrarEquipo(base, "e4");
igual("se borró el equipo", sinG1.equipos.some((e) => e.id === "e4"), false);
igual("el cable queda, suelto en ese punto", sinG1.cables[0].puntos[0], { x: 0.5, y: 0.5 });
igual("el otro amarre se conserva", sinG1.cables[0].puntos[1], { x: 0.5, y: 0.1, equipoId: "e2" });

// Nombre del anexo sin repetir
igual("primer plano", nombrePlano([]), "Plano de instalación.jpg");
igual("segundo plano", nombrePlano([{ nombre: "Plano de instalación.jpg" }]), "Plano de instalación 2.jpg");
igual("no repite ignorando mayúsculas", nombrePlano([{ nombre: "plano de instalación.JPG" }, { nombre: "Plano de instalación 2.jpg" }]), "Plano de instalación 3.jpg");

// El requerimiento admite anexos y el plano pasa a la cotización al convertirlo
igual("el requerimiento admite anexos", admiteAnexos("requerimiento"), true);
const anexo = (id: string, plano?: Plano): Anexo => ({ id, nombre: `${id}.jpg`, mime: "image/jpeg", bytes: 10, src: "data:image/jpeg;base64,AAAA", fecha: "2026-12-17T10:00", porId: "u-tec", ...(plano ? { plano } : {}) });
const req = { ...requerimientoVacio("2026-12-17"), cliente: "Ladrillera", asunto: "CCTV bodega", items: [{ id: "i1", descripcion: "Instalación de cámara IP", detalle: "", cantidad: 3, unidad: "Unidades", observacion: "" }], anexos: [anexo("plano", base), anexo("foto-interna")] };
const conv = cotizacionDesdeRequerimiento(req as never, { hoy: "2026-12-17", vendedor: "Gerencia" });
igual("solo el plano pasa a la cotización", (conv.datos.anexos ?? []).map((a) => a.id), ["plano"]);
igual("con su dibujo para seguir editándolo", conv.datos.anexos?.[0].plano?.equipos.length, 6);
const sinPlano = cotizacionDesdeRequerimiento({ ...req, anexos: [anexo("foto-interna")] } as never, { hoy: "2026-12-17", vendedor: "Gerencia" });
igual("sin plano, la cotización no trae anexos", sinPlano.datos.anexos ?? [], []);

console.log(fallos ? `✗ plano: ${fallos} de ${casos} casos fallaron` : `✓ plano: ${casos} casos`);
if (fallos) process.exit(1);
