"use client";

/**
 * Ruta /app/calendario: calendario de actividades asignadas a los técnicos (pedido de Magno).
 * Lo ven el técnico (lo suyo), la coordinación y la administración (permiso `agenda`; asignar
 * requiere `asignar_actividades`). La pantalla vive en @/components/calendario/Calendario.
 */
import { Suspense } from "react";

import { Calendario } from "@/components/calendario/Calendario";

/** Suspense requerido por useSearchParams. */
export default function PaginaCalendario() {
  return (
    <Suspense>
      <Calendario />
    </Suspense>
  );
}
