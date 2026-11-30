/**
 * Configuración del modo empresa (cuenta real de SOTEC). Parte de la de la demo (prefijos y reglas),
 * pero con los datos reales de SOTEC en lugar de los ficticios: el NIT que pidió corregir Magno
 * («El Nit es 901211578-9») y sin banco ni número de cuenta de ejemplo (los escribe la administración
 * en Configuración). La demo sigue con `CONFIG_SEED`, todo ficticio.
 */
import { nitSinPrefijo } from "@/nucleo/contacto";
import type { Config } from "@/nucleo/tipos";

import { CONFIG_SEED, EMPRESA_DEMO } from "./seed";

/** NIT de SOTEC (confirmado por Magno el 2026-11-26). */
export const NIT_SOTEC = "901.211.578-9";
/** Correo público de SOTEC (sotecse.com). */
export const CORREO_SOTEC = "info@sotecse.com";

/** Configuración con que arranca el espacio de la empresa. */
export const CONFIG_EMPRESA: Config = {
  ...CONFIG_SEED,
  empresa: "SOTEC",
  titularCuenta: "SOTEC",
  nit: NIT_SOTEC,
  correo: CORREO_SOTEC,
  banco: "",
  numeroCuenta: "",
};

/** Solo dígitos: «900.000.000-0», «NIT 9000000000» y «900000000-0» son el mismo valor. */
const digitos = (v?: string | null) => (v ?? "").replace(/\D/g, "");

/**
 * Configuración del espacio guardado, completada con `CONFIG_EMPRESA`. Configuración se guarda
 * completa, así que un espacio pudo quedar con los valores de ejemplo de la demo (NIT 900.000.000-0,
 * «Banco de Ejemplo», cuenta 000-000000-00): esos se reemplazan por los reales (o se vacían);
 * lo que la administración escribió se respeta.
 */
export function configEmpresa(guardada?: Partial<Config>): Config {
  const c: Config = { ...CONFIG_EMPRESA, ...(guardada ?? {}) };
  if (!nitSinPrefijo(c.nit) || digitos(c.nit) === digitos(CONFIG_SEED.nit)) c.nit = NIT_SOTEC;
  // El nombre ficticio de la demo («ControlOne Demo») nunca va en el espacio de SOTEC
  if (!c.empresa?.trim() || c.empresa === EMPRESA_DEMO) c.empresa = CONFIG_EMPRESA.empresa;
  if (c.titularCuenta === EMPRESA_DEMO) c.titularCuenta = CONFIG_EMPRESA.titularCuenta;
  if ((c.banco ?? "").trim() === CONFIG_SEED.banco) c.banco = "";
  if (digitos(c.numeroCuenta) === digitos(CONFIG_SEED.numeroCuenta)) c.numeroCuenta = "";
  return c;
}
