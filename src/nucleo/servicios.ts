/**
 * Servicio que se le carga a cada cliente (pedido de Magno): GPS vehicular, internet, asistencia
 * técnica o ningún servicio, con su valor en pesos (COP) y su periodicidad (mensual por defecto,
 * anual o pago único). Los clientes de antes y los que crea un técnico desde un formato no tienen
 * servicio: se leen como «ninguno» (igual que el valor por defecto de public.clientes.servicio, 0018).
 * Lo edita solo quien gestiona clientes (permiso `clientes`: administración y Coordinador SST).
 */
import { cop } from "@/nucleo/letras";
import type { Cliente, PeriodicidadServicio, TipoServicio } from "@/nucleo/tipos";

/** Servicios en el orden del selector («Ningún servicio» al final). */
export const TIPOS_SERVICIO: TipoServicio[] = ["gps_vehicular", "internet", "asistencia_tecnica", "ninguno"];

/** Etiqueta de cada servicio. */
export const SERVICIOS: Record<TipoServicio, string> = {
  gps_vehicular: "GPS vehicular",
  internet: "Internet",
  asistencia_tecnica: "Asistencia técnica",
  ninguno: "Ningún servicio",
};

/** Periodicidades en el orden del selector (mensual primero: es la de por defecto). */
export const PERIODICIDADES: PeriodicidadServicio[] = ["mensual", "anual", "unico"];

/** Etiqueta de la periodicidad y cómo acompaña al valor («$ 85.000 /mes»). */
export const PERIODICIDAD: Record<PeriodicidadServicio, { etiqueta: string; sufijo: string }> = {
  mensual: { etiqueta: "Mensual", sufijo: "/mes" },
  anual: { etiqueta: "Anual", sufijo: "/año" },
  unico: { etiqueta: "Pago único", sufijo: "(pago único)" },
};

/** Valor máximo admitido (el mismo tope que la cifra en letras de la cuenta de cobro). */
export const VALOR_MAXIMO = 999_999_999_999;

/** El servicio del cliente; sin valor o con uno desconocido, «ninguno». */
export function servicioDe(c: Pick<Cliente, "servicio">): TipoServicio {
  return TIPOS_SERVICIO.includes(c.servicio as TipoServicio) ? (c.servicio as TipoServicio) : "ninguno";
}

/** La periodicidad del servicio; sin valor o desconocida, mensual. */
export function periodicidadDe(c: Pick<Cliente, "periodicidadServicio">): PeriodicidadServicio {
  return PERIODICIDADES.includes(c.periodicidadServicio as PeriodicidadServicio) ? (c.periodicidadServicio as PeriodicidadServicio) : "mensual";
}

/**
 * Lee el valor escrito en pesos: «$ 1.250.000», «1250000» o «1.250.000,00» → 1250000. Los
 * centavos (después de la coma) se ignoran. Vacío o sin dígitos → undefined.
 */
export function leerPesos(texto: string): number | undefined {
  const entero = (texto ?? "").split(",")[0].replace(/\D/g, "");
  return entero ? Number(entero) : undefined;
}

/** Cifra con puntos de miles para el campo («1.250.000»); sin valor, vacío. */
export function pesosEnCampo(valor?: number): string {
  if (valor === undefined || !Number.isFinite(valor)) return "";
  return String(Math.round(Math.abs(valor))).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/** Mensaje de validación del servicio, o null si está bien. */
export function validarServicio(c: Pick<Cliente, "servicio" | "valorServicio">): string | null {
  if (servicioDe(c) === "ninguno") return null;
  const v = c.valorServicio;
  if (v === undefined || v === null || !Number.isFinite(v) || v <= 0) return `Escribe el valor del servicio de ${SERVICIOS[servicioDe(c)]} (mayor que $ 0).`;
  if (v > VALOR_MAXIMO) return "El valor del servicio es demasiado grande.";
  return null;
}

/**
 * El cliente listo para guardar: servicio conocido; sin servicio, sin valor ni periodicidad; con
 * servicio, el valor en pesos enteros y la periodicidad (mensual si no se eligió).
 */
export function normalizarServicio<T extends Partial<Cliente>>(c: T): T {
  const servicio = servicioDe(c);
  const { valorServicio, periodicidadServicio, ...resto } = c;
  void periodicidadServicio;
  if (servicio === "ninguno") return { ...resto, servicio } as T;
  return { ...resto, servicio, valorServicio: Math.round(Number(valorServicio)), periodicidadServicio: periodicidadDe(c) } as T;
}

/** Valor con su periodicidad («$ 85.000 /mes»); sin servicio o sin valor, vacío. */
export function valorServicioTexto(c: Pick<Cliente, "servicio" | "valorServicio" | "periodicidadServicio">): string {
  if (servicioDe(c) === "ninguno" || !c.valorServicio) return "";
  return `${cop(c.valorServicio)} ${PERIODICIDAD[periodicidadDe(c)].sufijo}`;
}

/** Cuántos clientes hay con cada servicio (y en total). */
export function contarPorServicio(clientes: Pick<Cliente, "servicio">[]): Record<TipoServicio | "todos", number> {
  const cuenta = { todos: clientes.length, gps_vehicular: 0, internet: 0, asistencia_tecnica: 0, ninguno: 0 };
  for (const c of clientes) cuenta[servicioDe(c)]++;
  return cuenta;
}
