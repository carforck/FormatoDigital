"use client";

/**
 * Tarjeta «Avisos en este equipo» del calendario: activa o desactiva las notificaciones push
 * del celular o computador (modo empresa) y explica cómo llegan los avisos. En iPhone/iPad
 * muestra la ayuda para instalar la app (Web Push solo funciona instalada, iOS 16.4+). En la
 * demo los avisos llegan a la campana (no hay servidor que envíe push).
 */
import { useEffect, useState } from "react";
import { BellRing, Smartphone } from "lucide-react";

import { activarPush, desactivarPush, soportePush, suscritoEnEsteEquipo, type SoportePush } from "@/components/pwa/push";
import { Button } from "@/components/ui/button";
import { tokenSesion } from "@/nucleo/datos/actividades-empresa";
import { useDemo } from "@/nucleo/datos/DemoProvider";

export function AvisosEquipo() {
  const demo = useDemo();
  const empresa = demo.modo === "empresa";
  const [soporte, setSoporte] = useState<SoportePush | null>(null);
  const [suscrito, setSuscrito] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    setSoporte(soportePush());
    if (empresa) void suscritoEnEsteEquipo().then(setSuscrito);
  }, [empresa]);

  const iosSinInstalar = Boolean(soporte?.ios && !soporte.instalada);

  return (
    <section aria-labelledby="avisos-equipo" className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 rounded-lg bg-sotec-soft p-2 text-sotec-greenDeep">
          <BellRing className="h-4 w-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="avisos-equipo" className="text-sm font-semibold text-slate-900">
            Avisos de actividades
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            El técnico recibe un aviso el día anterior y el mismo día a las 8:00 a. m. (hora de Colombia), en la campana de la app
            {empresa ? " y, si lo activa, como notificación en su celular." : "."}
          </p>
          {!empresa && <p className="mt-1 text-xs text-slate-500">En la demo los avisos llegan solo a la campana; las notificaciones del celular funcionan en el espacio de la empresa.</p>}
          {iosSinInstalar && (
            <p className="mt-2 flex gap-1.5 rounded-md bg-amber-50 px-2.5 py-2 text-xs text-amber-900" data-ayuda-ios>
              <Smartphone className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>
                En iPhone y iPad las notificaciones solo llegan con la app instalada: en Safari toca <b>Compartir → «Agregar a pantalla de inicio»</b>, ábrela desde el ícono y activa los avisos ahí (iOS 16.4 o posterior).
              </span>
            </p>
          )}
          {empresa && soporte && !iosSinInstalar && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {suscrito ? (
                <>
                  <span className="text-xs font-medium text-emerald-800">Notificaciones activas en este equipo</span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={ocupado}
                    onClick={async () => {
                      setOcupado(true);
                      await desactivarPush(await tokenSesion());
                      setSuscrito(false);
                      setOcupado(false);
                      setMensaje(null);
                    }}
                  >
                    Desactivar
                  </Button>
                </>
              ) : soporte.soportado ? (
                <Button
                  size="sm"
                  disabled={ocupado}
                  onClick={async () => {
                    setOcupado(true);
                    const e = await activarPush(await tokenSesion());
                    setOcupado(false);
                    setMensaje(e);
                    if (!e) setSuscrito(true);
                  }}
                >
                  Activar notificaciones en este equipo
                </Button>
              ) : (
                <span className="text-xs text-slate-500">Este navegador no admite notificaciones push; los avisos siguen llegando a la campana.</span>
              )}
            </div>
          )}
          {mensaje && (
            <p role="alert" className="mt-2 text-xs text-rose-800">
              {mensaje}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
