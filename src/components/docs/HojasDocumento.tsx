"use client";

/**
 * Hojas de un documento para imprimir o exportar: la plantilla de su módulo con la variante de
 * formato del documento y las claves del acta según el perfil. La usan /imprimir (un documento o
 * el mes completo) y la exportación a ZIP (@/components/docs/ExportarMes).
 * Quien la usa decide `verSensibles` (ver `puedeVerSensibles` y `paraLote`): sin permiso, la
 * plantilla recibe el contenido ya enmascarado (la clave ni siquiera llega a la página).
 */
import { ConClaves } from "@/components/docs/Claves";
import { ConVariante } from "@/components/docs/VarianteFormato";
import { datosPara, empresaDe, infoDoc } from "@/modulos/registro";
import type { EquipoAtendido } from "@/modulos/equipos/tipos";
import type { Config, Documento } from "@/nucleo/tipos";

interface Props {
  doc: Documento;
  /** Claves del acta tal cual (true) o enmascaradas (false). */
  verSensibles: boolean;
  config: Config;
  /** Equipos atendidos del documento (`equiposAtendidos`). */
  equipos: EquipoAtendido[];
}

export function HojasDocumento({ doc, verSensibles, config, equipos }: Props) {
  const { Plantilla } = infoDoc(doc.tipo);
  return (
    <ConVariante variante={doc.variante} tipo={doc.tipo}>
      <ConClaves modo={verSensibles ? "visibles" : "ocultas"}>
        <Plantilla datos={datosPara(doc, verSensibles)} codigoDoc={doc.codigo} empresa={empresaDe(config)} equipos={equipos} />
      </ConClaves>
    </ConVariante>
  );
}
