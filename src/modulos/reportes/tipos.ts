import type { Anexo } from "@/nucleo/anexos";

/**
 * Tipos del reporte técnico (FO-GSST-22). El contenido se guarda en
 * `documentos.datos` (jsonb); las fotos del anexo, en `archivos` (Storage).
 */

/** Foto del registro fotográfico (hoja anexa del reporte). */
export interface FotoReporte {
  id: string;
  src: string; // JPEG comprimido (data URL en la demo; ruta de Storage en producción)
  descripcion: string;
  etiqueta: "antes" | "despues" | "";
}

/** FO-GSST-22 · Formato de reporte técnico: contenido del formato. */
export interface DatosReporte {
  fecha: string;
  /** Hora de llegada y de salida del sitio (HH:MM): duración del servicio en el tablero. */
  horaLlegada?: string;
  horaSalida?: string;
  tipoReporte: string;
  cliente: string;
  direccion: string;
  personaContactada: string;
  correo: string;
  telefono: string;
  cargo: string;
  asunto: string;
  /** Proyecto u obra (código y nombre) cuando el reporte pertenece a uno. */
  proyecto?: string;
  descripcion: string;
  recomendaciones: string;
  nombreTecnico: string;
  firmaTecnico: string; // data URL
  firmaCliente: string; // data URL
  /**
   * Quién firma el «recibido a satisfacción» del cliente (en sitio, en el portal o por enlace)
   * y su cargo; se imprimen bajo la firma. Por defecto, la persona contactada.
   */
  nombreRecibe?: string;
  cargoRecibe?: string;
  /** Campos propios del formato de FORTOX (variante «fortox»); en el de SOTEC no salen. */
  ciudad?: string;
  abonado?: string;
  an8?: string;
  valorServicio?: string;
  factura?: string;
  /** Campos propios del formato de SEVIN (variante «sevin»). */
  lugarServicio?: "campo" | "laboratorio" | "";
  ubicacion?: string;
  fechaSolicitud?: string;
  diagnostico?: string;
  empresaTecnico?: string;
  cargoTecnico?: string;
  /** Registro fotográfico: sale en una hoja anexa con el mismo encabezado. */
  fotos?: FotoReporte[];
  /** Documentos anexos (PDF, Word, Excel o imágenes): @/nucleo/anexos. */
  anexos?: Anexo[];
}
