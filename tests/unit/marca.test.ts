// Pruebas de la marca según el modo (pedido de Magno: «quitar el logo de SOTEC al entrar a la cuenta demo»):
// en la empresa va el logo de SOTEC; en la demo solo ControlOne. El modo empresa necesita Supabase y no
// se prueba en el e2e, por eso la bifurcación se revisa aquí. Uso: npx tsx tests/unit/marca.test.ts
import fs from "node:fs";
import path from "node:path";

import { LOGO_CONTROLONE, LOGO_SOTEC, LOGO_SOTEC_OSCURO, logoBarra, logoFormato, nombreMarca } from "../../src/nucleo/marca";
import { CONFIG_EMPRESA, configEmpresa } from "../../src/nucleo/datos/configEmpresa";
import { CONFIG_SEED } from "../../src/nucleo/datos/seed";
import { empresaDe } from "../../src/modulos/registro";

let fallos = 0;
let casos = 0;
function igual<T>(nombre: string, r: T, esperado: T) {
  casos++;
  if (JSON.stringify(r) !== JSON.stringify(esperado)) {
    fallos++;
    console.log(`✗ ${nombre}: ${JSON.stringify(r)} (esperado ${JSON.stringify(esperado)})`);
  }
}

igual("empresa: barra lateral con el logo oscuro de SOTEC", logoBarra("empresa"), LOGO_SOTEC_OSCURO);
igual("demo: barra lateral sin logo raster (marca ControlOne en texto)", logoBarra("demo"), null);
igual("empresa: formatos con el logo de SOTEC", logoFormato("empresa"), LOGO_SOTEC);
igual("demo: formatos con la marca ControlOne", logoFormato("demo"), LOGO_CONTROLONE);
igual("demo: el logo de los formatos no es de SOTEC", /sotec/i.test(logoFormato("demo")), false);
igual("empresa: nombre de la marca", nombreMarca("empresa"), "SOTEC");
igual("demo: nombre de la marca", nombreMarca("demo"), "ControlOne");

// Los archivos existen en public/
const pub = path.join(__dirname, "../../public");
for (const f of [LOGO_SOTEC, LOGO_SOTEC_OSCURO, LOGO_CONTROLONE]) igual(`existe public${f}`, fs.existsSync(path.join(pub, f)), true);

// Las piezas de la app no vuelven a escribir a mano el logo de SOTEC (deben pasar por @/nucleo/marca)
const raiz = path.join(__dirname, "../../src");
for (const f of ["components/shell/AppShell.tsx", "components/docs/Encabezado.tsx", "components/landing/ChatEnVivo.tsx", "app/firmar/page.tsx", "app/imprimir/ImprimirCliente.tsx"]) {
  const s = fs.readFileSync(path.join(raiz, f), "utf8");
  igual(`${f}: sin «sotec-logo» escrito a mano`, s.includes("sotec-logo"), false);
}
// El logo de los formatos de la demo no lleva «by SOTEC» debajo (el crédito va en el pie)
const enc = fs.readFileSync(path.join(raiz, "components/docs/Encabezado.tsx"), "utf8");
igual("Encabezado: el logo no lleva «by SOTEC»", />\s*by SOTEC\s*</.test(enc), false);

// Datos de la empresa en el pie (Magno, 2026-11-26: «El Nit es 901211578-9»): la empresa usa los reales
// de SOTEC; la demo sigue con NIT y banco ficticios. Un espacio que guardó los de ejemplo se corrige al cargar.
igual("demo: NIT ficticio", CONFIG_SEED.nit, "900.000.000-0");
igual("demo: banco ficticio", CONFIG_SEED.banco, "Banco de Ejemplo");
igual("empresa: NIT de SOTEC", CONFIG_EMPRESA.nit, "901.211.578-9");
igual("empresa: sin banco ni cuenta de ejemplo", [CONFIG_EMPRESA.banco, CONFIG_EMPRESA.numeroCuenta], ["", ""]);
igual("empresa: correo de SOTEC", CONFIG_EMPRESA.correo, "info@sotecse.com");
igual("empresa: el pie dice el NIT de SOTEC", empresaDe(configEmpresa(undefined)).nit, "NIT 901.211.578-9");
const viejo = configEmpresa({ ...CONFIG_SEED, telefono: "300 111 2233" });
igual("espacio con el NIT de ejemplo guardado → NIT de SOTEC", empresaDe(viejo).nit, "NIT 901.211.578-9");
igual("espacio con el NIT de ejemplo escrito distinto → NIT de SOTEC", configEmpresa({ nit: "NIT 9000000000" }).nit, "901.211.578-9");
igual("espacio con el banco de ejemplo guardado → vacío", [viejo.banco, viejo.numeroCuenta], ["", ""]);
igual("espacio viejo: lo demás se respeta (celular)", viejo.telefono, "300 111 2233");
igual("NIT escrito por la administración se respeta", configEmpresa({ nit: "901211578-9" }).nit, "901211578-9");
igual("banco escrito por la administración se respeta", configEmpresa({ banco: "Bancolombia", numeroCuenta: "123-456789-01" }).banco, "Bancolombia");

console.log(`${casos - fallos}/${casos} casos de marca correctos`);
if (fallos) process.exit(1);
