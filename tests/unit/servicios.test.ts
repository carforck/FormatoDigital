// Pruebas del servicio que se le carga a cada cliente (pedido de Magno): lectura de datos viejos
// (sin servicio = «ninguno», sin periodicidad = mensual), validación del valor, formato COP y el
// cliente que crea un técnico desde un formato (sin servicio). Datos ficticios. Uso: npx tsx tests/unit/servicios.test.ts
import { planCliente } from "../../src/nucleo/clientes";
import {
  PERIODICIDAD,
  SERVICIOS,
  TIPOS_SERVICIO,
  contarPorServicio,
  leerPesos,
  normalizarServicio,
  periodicidadDe,
  pesosEnCampo,
  servicioDe,
  validarServicio,
  valorServicioTexto,
} from "../../src/nucleo/servicios";
import type { Cliente, Documento } from "../../src/nucleo/tipos";

let fallos = 0;
let casos = 0;
function igual<T>(nombre: string, r: T, esperado: T) {
  casos++;
  if (JSON.stringify(r) !== JSON.stringify(esperado)) {
    fallos++;
    console.log(`✗ ${nombre}: ${JSON.stringify(r)} (esperado ${JSON.stringify(esperado)})`);
  }
}
// Intl usa espacio duro entre «$» y la cifra: se compara con espacio normal
const plano = (t: string) => t.replace(/\s/g, " ");

const viejo: Cliente = { id: "c-1", nombre: "Transportes Inventados S.A.S.", nit: "", direccion: "", contacto: "", cargo: "", correo: "", telefono: "", sitio: "" };

// Etiquetas y orden del selector
igual("cuatro servicios, «ninguno» al final", TIPOS_SERVICIO, ["gps_vehicular", "internet", "asistencia_tecnica", "ninguno"]);
igual("etiquetas", TIPOS_SERVICIO.map((s) => SERVICIOS[s]), ["GPS vehicular", "Internet", "Asistencia técnica", "Ningún servicio"]);

// Datos viejos sin estos campos
igual("sin servicio: ninguno", servicioDe(viejo), "ninguno");
igual("servicio desconocido: ninguno", servicioDe({ servicio: "television" as never }), "ninguno");
igual("sin periodicidad: mensual", periodicidadDe(viejo), "mensual");
igual("periodicidad desconocida: mensual", periodicidadDe({ periodicidadServicio: "semanal" as never }), "mensual");
igual("cliente viejo es válido", validarServicio(viejo), null);
igual("cliente viejo: sin texto de valor", valorServicioTexto(viejo), "");
igual("cliente viejo normalizado: ninguno", normalizarServicio(viejo).servicio, "ninguno");

// Validación: con servicio, valor obligatorio y mayor que 0
igual("GPS sin valor", validarServicio({ servicio: "gps_vehicular" }), "Escribe el valor del servicio de GPS vehicular (mayor que $ 0).");
igual("internet en 0", validarServicio({ servicio: "internet", valorServicio: 0 }), "Escribe el valor del servicio de Internet (mayor que $ 0).");
igual("valor negativo", validarServicio({ servicio: "asistencia_tecnica", valorServicio: -5 }) !== null, true);
igual("valor NaN", validarServicio({ servicio: "internet", valorServicio: NaN }) !== null, true);
igual("valor enorme", validarServicio({ servicio: "internet", valorServicio: 1e13 }), "El valor del servicio es demasiado grande.");
igual("GPS con valor", validarServicio({ servicio: "gps_vehicular", valorServicio: 85000 }), null);
igual("ninguno sin valor es válido", validarServicio({ servicio: "ninguno" }), null);

// Normalizar al guardar
igual("ninguno: quita valor y periodicidad", normalizarServicio({ ...viejo, servicio: "ninguno", valorServicio: 5000, periodicidadServicio: "anual" }), { ...viejo, servicio: "ninguno" });
const n = normalizarServicio({ ...viejo, servicio: "internet", valorServicio: 120000.6 });
igual("con servicio: valor entero y mensual por defecto", [n.servicio, n.valorServicio, n.periodicidadServicio], ["internet", 120001, "mensual"]);
igual("conserva la periodicidad elegida", normalizarServicio({ ...viejo, servicio: "gps_vehicular", valorServicio: 1, periodicidadServicio: "unico" }).periodicidadServicio, "unico");

// Formato COP: leer lo escrito y mostrarlo
igual("leer «$ 1.250.000»", leerPesos("$ 1.250.000"), 1250000);
igual("leer «1250000»", leerPesos("1250000"), 1250000);
igual("leer con centavos «85.000,50»", leerPesos("85.000,50"), 85000);
igual("leer vacío", leerPesos(""), undefined);
igual("leer sin dígitos", leerPesos("abc"), undefined);
igual("campo con puntos de miles", pesosEnCampo(1250000), "1.250.000");
igual("campo con cifra pequeña", pesosEnCampo(950), "950");
igual("campo sin valor", pesosEnCampo(undefined), "");
igual("ida y vuelta", leerPesos(pesosEnCampo(98765432)), 98765432);
igual("texto mensual", plano(valorServicioTexto({ servicio: "gps_vehicular", valorServicio: 85000 })), "$ 85.000 /mes");
igual("texto anual", plano(valorServicioTexto({ servicio: "asistencia_tecnica", valorServicio: 1200000, periodicidadServicio: "anual" })), "$ 1.200.000 /año");
igual("texto pago único", plano(valorServicioTexto({ servicio: "internet", valorServicio: 300000, periodicidadServicio: "unico" })), "$ 300.000 (pago único)");
igual("ninguno: sin texto aunque traiga valor", valorServicioTexto({ servicio: "ninguno", valorServicio: 5 }), "");
igual("etiquetas de periodicidad", Object.values(PERIODICIDAD).map((p) => p.etiqueta), ["Mensual", "Anual", "Pago único"]);

// Conteo para el filtro del directorio
igual(
  "contar por servicio (viejos como ninguno)",
  contarPorServicio([viejo, { servicio: "internet" }, { servicio: "internet" }, { servicio: "gps_vehicular" }]),
  { todos: 4, gps_vehicular: 1, internet: 2, asistencia_tecnica: 0, ninguno: 1 },
);

// El técnico que crea un cliente desde un formato: sin servicio ni valor
const reporte = { id: "d-1", tipo: "reporte", codigo: "RT-001-26", consecutivo: 1, estado: "borrador", autorId: "u", clienteId: "", creado: "", actualizado: "", historial: [], datos: { cliente: "Distribuidora Inventada Cinco", direccion: "", personaContactada: "", correo: "", telefono: "", cargo: "" } } as unknown as Documento;
const plan = planCliente([], reporte, "c-n");
igual("cliente desde un formato: «ninguno» y sin valor", plan.accion === "crear" && [plan.cliente.servicio, plan.cliente.valorServicio], ["ninguno", undefined]);
// Ya existe con servicio: el formato no lo cambia
const conServicio: Cliente = { ...viejo, nombre: "Distribuidora Inventada Cinco", servicio: "internet", valorServicio: 99000 };
const plan2 = planCliente([conServicio], reporte, "c-n");
igual("cliente existente: conserva servicio y valor", plan2.accion === "enlazar" && [plan2.cliente.servicio, plan2.cliente.valorServicio], ["internet", 99000]);

console.log(`${fallos ? "✗" : "✓"} servicios del cliente: ${casos - fallos}/${casos} casos`);
if (fallos) process.exit(1);
