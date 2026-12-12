"use client";

/**
 * Ruta /app/documentos/ver?id=<doc>: detalle de un documento con su plantilla y todas las
 * acciones del flujo (editar, enviar, retirar para corregir, aprobar/rechazar, firmar,
 * tomar la firma del cliente en sitio, cerrar, duplicar, pedir firma por enlace, enviar,
 * cobrar, convertir un requerimiento en cotización, PDF). Retirar o rechazar anula la firma del cliente tomada en sitio (se avisa antes). Cada acción se habilita según @/nucleo/permisos y el `flujo` del módulo
 * (@/modulos/registro); si otro llegó primero (p. ej. el autor retiró lo que se iba a
 * aprobar) se muestra el motivo. Sale con la variante de formato guardada en el documento
 * (`doc.variante`, @/nucleo/variantes; sin ella, SOTEC). Params: ?desde= (regreso), ?ok=guardado|enviado.
 */
import { Anexos } from "@/components/docs/Anexos";
import { EstadoZip, useZipDocumentos } from "@/components/docs/useZipDocumentos";
import { admiteAnexos, anexosDe } from "@/nucleo/anexos";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { AlertTriangle, Cctv, Check, CheckCircle2, ClipboardList, Copy, Download, FileSignature, FolderKanban, Info, Link2, Loader2, Lock, PenLine, Printer, Receipt, Send, SendHorizonal, Signature, Trash2, Undo2, UserPlus, X } from "lucide-react";

import { EnviarDocumento } from "@/components/docs/EnviarDocumento";
import { Volver, marcarEdicion, useAvisoDeRegreso, useOrigen } from "@/components/ui/volver";
import { fondoQueCierra, useModal } from "@/components/ui/useModal";

import { ConClaves } from "@/components/docs/Claves";
import { FirmaPad } from "@/components/docs/FirmaPad";
import { ChipVariante, ConVariante } from "@/components/docs/VarianteFormato";
import { Button } from "@/components/ui/button";
import { EstadoBadge } from "@/components/ui/badges";
import { Input } from "@/components/ui/input";
import { tomarAvisoCliente } from "@/nucleo/clientes";
import { CORRIGIO_EN_REVISION, puede, puedeConvertirRequerimiento, puedeCrearTipo, puedeEditarDoc, puedeFirmaClienteEnSitio, puedeRetirarDoc, puedeRevisarDoc, puedeVerDoc, puedeVerSensibles } from "@/nucleo/permisos";
import { useDemo } from "@/nucleo/datos/DemoProvider";
import { abrirImpresion, tituloArchivo } from "@/nucleo/impresion";
import { rutaCuenta, rutaDoc, rutaEquipo, rutaProyecto, urlPublica } from "@/nucleo/rutas";
import { equiposAtendidos, equiposIdsDe } from "@/modulos/equipos/logica";
import { IconoEquipo } from "@/modulos/equipos/piezas";
import type { DatosPermiso } from "@/nucleo/tipos";
import { faltantes } from "@/nucleo/validar";
import { VARIANTE_BASE, formatoEnVariante, varianteParaTipo } from "@/nucleo/variantes";
import { clienteDoc, datosPara, empresaDe, infoDoc, rutaNuevo } from "@/modulos/registro";
import { cotizacionDe } from "@/modulos/requerimientos/conversion";

/**
 * Contenido del detalle. Reglas clave: solo el autor edita (borrador, rechazado o en revisión
 * mientras nadie lo haya revisado; ahí sigue en revisión al guardar); nadie
 * revisa lo propio; el cierre depende del formato (formulario, firma del cliente o revisor).
 */
function Detalle() {
  const params = useSearchParams();
  const id = params.get("id") ?? "";
  // Aviso de guardado: en la URL (documento nuevo) o al regresar del formulario de edición
  const avisoRegreso = useAvisoDeRegreso();
  const ok = params.get("ok") ?? avisoRegreso;
  const router = useRouter();
  const demo = useDemo();
  const u = demo.usuario!;
  const doc = demo.documentos.find((d) => d.id === id);
  // Abierto desde un proyecto (?desde=proyecto:<id>), «Volver» regresa al proyecto
  const origen = useOrigen({ href: "/app/documentos", label: "Documentos" });
  const conOrigen = (q: string) => (origen.query ? `${q}&${origen.query}` : q);
  const [firma, setFirma] = useState<null | "aprobar" | "cliente" | "cierre" | "sitio">(null);
  // Firma del cliente en sitio desde el detalle: quién firma antes de abrir el pad
  const [enSitio, setEnSitio] = useState<null | { nombre: string; cargo: string }>(null);
  // Resultado de una acción que ya no aplicaba (otro llegó primero) o aviso del directorio de clientes
  const [aviso, setAviso] = useState<{ tipo: "error" | "info"; texto: string } | null>(null);
  useEffect(() => {
    const t = id ? tomarAvisoCliente(id) : null;
    if (t) setAviso({ tipo: "info", texto: t });
  }, [id]);
  /** Muestra el motivo si la acción ya no aplicaba. */
  const resultado = (motivo: string | null) => setAviso(motivo ? { tipo: "error", texto: motivo } : null);
  const [rechazo, setRechazo] = useState<string | null>(null);
  const [cierre, setCierre] = useState<Partial<DatosPermiso>>({ cierreAreaLimpia: "", cierraNombre: u.nombre, firmaCierre: "" });
  const [envio, setEnvio] = useState<null | { enlace?: string }>(null);
  // Un solo duplicado aunque se haga doble clic (el botón sigue en pantalla hasta que cambia la ruta)
  const duplicando = useRef(false);
  // «PDF con anexos»: se genera aquí (hojas del documento + anexos unidos)
  const zip = useZipDocumentos();

  if (!doc || !puedeVerDoc(u, doc)) {
    return (
      <div className="mx-auto mt-16 max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center">
        <p className="font-semibold">Documento no disponible para este perfil</p>
        <Link href="/app/documentos" className="mt-3 inline-block text-sm text-sotec-greenDeep underline">
          Ir a documentos
        </Link>
      </div>
    );
  }

  const info = infoDoc(doc.tipo);
  // Equipos atendidos (módulo Equipos): salen en el formato y enlazan a su ficha
  const atendidos = equiposAtendidos(equiposIdsDe(doc), demo.equiposVisibles);
  const { flujo, Plantilla } = info;
  const f = info.formato;
  const editable = puedeEditarDoc(u, doc);
  // En revisión sin revisar: el autor lo corrige con «Editar» y sigue en revisión (no se reenvía)
  const corrigeEnRevision = editable && doc.estado === "en_revision";
  const pend = faltantes(doc);
  // Nadie aprueba ni rechaza su propio documento (separación de funciones)
  const revisa = puedeRevisarDoc(u, doc);
  // El cierre depende del formato: formulario (permiso), firma del cliente (reporte, cotización) o un revisor (gastos)
  const cierraPermiso = flujo.cierre === "formulario" && doc.estado === "aprobado" && puede(u.rol, "cerrar_permiso");
  const firmaCliente = flujo.cierre === "cliente" && Boolean(flujo.campoFirmaCliente) && doc.estado === "aprobado" && ((u.rol === "cliente" && doc.clienteId === u.clienteId) || puede(u.rol, "revisar"));
  // El autor retira su envío antes de que lo aprueben, o toma en sitio la firma del cliente que faltó
  const retira = puedeRetirarDoc(u, doc);
  const tomaFirmaEnSitio = puedeFirmaClienteEnSitio(u, doc) && !firmaCliente;
  const conFirmaEnSitio = flujo.cierre === "cliente" && Boolean(flujo.campoFirmaCliente) && String((doc.datos as unknown as Record<string, unknown>)[flujo.campoFirmaCliente ?? ""] ?? "").startsWith("data:image/");
  const ultimo = doc.historial[doc.historial.length - 1];
  // El autor lo corrigió después de enviarlo (sigue en revisión): el revisor lo sabe
  const accionesHist = doc.historial.map((e) => e.accion);
  const corregidoEnRevision = doc.estado === "en_revision" && accionesHist.lastIndexOf(CORRIGIO_EN_REVISION) > accionesHist.lastIndexOf("Envió a revisión");
  const cierraRevisor = flujo.cierre === "revisor" && doc.estado === "aprobado" && puede(u.rol, "revisar");
  const proyecto = demo.proyectos.find((p) => p.id === doc.proyectoId);
  const datosLibres = doc.datos as unknown as Record<string, string | undefined>;
  const nombre = (uid: string) => demo.usuarios.find((x) => x.id === uid)?.nombre ?? "Sistema";
  // Datos sensibles (claves del acta): sin permiso llegan ya enmascarados a la plantilla
  const verSensibles = puedeVerSensibles(u, doc);
  const datosVista = doc.tipo === "permiso" && cierraPermiso ? { ...doc.datos, ...cierre } : datosPara(doc, verSensibles);
  const cliente = demo.clientes.find((c) => c.id === doc.clienteId);
  const correoCliente = datosLibres.correo || cliente?.correo || "";
  const telCliente = datosLibres.telefono || cliente?.telefono || "";
  const interno = u.rol !== "cliente";
  // Firma por enlace: solo en la demo. En el modo empresa el enlace vive en el espacio privado de la
  // organización y /firmar (sin sesión) no lo puede leer; allí se usa la firma del cliente en sitio.
  const pedirFirma = demo.modo === "demo" && interno && doc.tipo === "reporte" && doc.estado === "aprobado" && !doc.datos.firmaCliente;
  const cuenta = doc.tipo === "reporte" ? demo.cuentaDeReporte(doc.id) : undefined;
  const puedeCobrar = doc.tipo === "reporte" && (doc.estado === "aprobado" || doc.estado === "cerrado") && !cuenta && puede(u.rol, "cobros");
  const empresa = demo.config.empresa;
  const contacto = datosLibres.personaContactada || cliente?.contacto;
  // Requerimiento → cotización (pedido de Magno): la administración lo convierte una sola vez
  const cotizacionReq = doc.tipo === "requerimiento" ? cotizacionDe(doc.id, demo.documentos) : undefined;
  const convierte = puedeConvertirRequerimiento(u, doc, demo.documentos);
  const origenReq = doc.origenId ? demo.documentos.find((x) => x.id === doc.origenId) : undefined;

  return (
    <div className="space-y-4">
      <Volver href={origen.href} label={origen.label} />

      {ok && (
        <p className="print:hidden flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4" />
          {ok === "enviado"
            ? flujo.aprobarAlEnviar
              ? "Aprobada y enviada: el cliente ya la ve en su portal para aceptarla con su firma."
              : "Enviado a revisión. El Coordinador SST recibió una notificación (cambia a ese perfil para aprobarlo)."
            : ok === "corregido"
              ? "Cambios guardados: sigue en revisión con lo corregido y el revisor recibió un aviso."
              : "Borrador guardado."}
        </p>
      )}

      {aviso && (
        <p
          role={aviso.tipo === "error" ? "alert" : "status"}
          className={
            aviso.tipo === "error"
              ? "print:hidden flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
              : "print:hidden flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900"
          }
        >
          {aviso.tipo === "error" ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> : <UserPlus className="mt-0.5 h-4 w-4 shrink-0" />}
          <span className="min-w-0 flex-1">{aviso.texto}</span>
          <button type="button" aria-label="Cerrar aviso" onClick={() => setAviso(null)} className="shrink-0 rounded p-0.5 hover:bg-black/5">
            <X className="h-4 w-4" />
          </button>
        </p>
      )}

      <div className="print:hidden flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium uppercase tracking-wide text-sotec-greenDeep">
            {formatoEnVariante(f, doc.tipo, doc.variante).codigo} · {f.corto}
          </p>
          <h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold">
            <span className="font-mono">{doc.codigo}</span> <EstadoBadge estado={doc.estado} tipo={doc.tipo} />
            {/* Variante de formato distinta de SOTEC (p. ej. Servicios Fortox), solo para el equipo interno */}
            {u.rol !== "cliente" && varianteParaTipo(doc.tipo, doc.variante).clave !== VARIANTE_BASE && <ChipVariante variante={doc.variante} tipo={doc.tipo} />}
          </h1>
          <p className="text-sm text-slate-500">
            {clienteDoc(doc)} · por {nombre(doc.autorId)}
          </p>
          {proyecto && (
            <Link href={rutaProyecto(proyecto.id)} className="mt-1 block text-sm font-medium text-sotec-greenDeep hover:underline">
              {/* En línea (no flex): en celular el nombre largo se parte como texto y el código no se corta */}
              <FolderKanban className="mr-1 inline h-3.5 w-3.5 align-[-2px]" aria-hidden />
              Proyecto <span className="whitespace-nowrap font-mono">{proyecto.codigo}</span> · {proyecto.nombre}
            </Link>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {editable && (
            <Button
              variant="outline"
              onClick={() => {
                marcarEdicion();
                router.push(rutaNuevo(doc.tipo, conOrigen(`id=${doc.id}`)));
              }}
            >
              <PenLine className="h-4 w-4" /> Editar
            </Button>
          )}
          {editable && !corrigeEnRevision && (
            <Button disabled={pend.length > 0} title={pend.length ? "Completa los pendientes" : ""} onClick={() => demo.enviar(doc.id)}>
              <SendHorizonal className="h-4 w-4" /> {flujo.aprobarAlEnviar ?? "Enviar a revisión"}
            </Button>
          )}
          {retira && (
            <Button
              variant="outline"
              onClick={() => {
                const anula = conFirmaEnSitio ? "\n\nLa firma del cliente tomada en sitio se anula: lo que corrijas tendrá que firmarlo de nuevo." : "";
                if (!confirm(`¿Retirar ${doc.codigo} de revisión para corregirlo?\n\nVuelve a borrador: lo editas y lo envías de nuevo. El revisor recibe un aviso.${anula}`)) return;
                const motivo = demo.retirar(doc.id);
                resultado(motivo);
                if (!motivo) setAviso({ tipo: "info", texto: `${doc.codigo} volvió a borrador. Corrígelo con «Editar» y envíalo de nuevo a revisión.` });
              }}
            >
              <Undo2 className="h-4 w-4" /> Retirar para corregir
            </Button>
          )}
          {tomaFirmaEnSitio && (
            <Button
              variant={doc.estado === "aprobado" ? "default" : "outline"}
              onClick={() => {
                const d = doc.datos as unknown as Record<string, string | undefined>;
                setEnSitio({ nombre: d.nombreRecibe || d.personaContactada || "", cargo: d.cargoRecibe || d.cargo || "" });
              }}
            >
              <Signature className="h-4 w-4" /> Tomar firma del cliente en sitio
            </Button>
          )}
          {revisa && (
            <>
              <Button onClick={() => (flujo.firmaAlAprobar ? setFirma("aprobar") : resultado(demo.aprobar(doc.id)))}>
                <Check className="h-4 w-4" /> {flujo.aprobar}
              </Button>
              <Button variant="outline" className="border-rose-200 text-rose-700 hover:bg-rose-50" onClick={() => setRechazo("")}>
                <X className="h-4 w-4" /> Rechazar
              </Button>
            </>
          )}
          {convierte && (
            <Button
              onClick={() => {
                marcarEdicion();
                router.push(rutaNuevo("cotizacion", `requerimiento=${doc.id}&desde=doc:${doc.id}`));
              }}
            >
              <FileSignature className="h-4 w-4" /> Convertir a cotización
            </Button>
          )}
          {firmaCliente && (
            <Button onClick={() => setFirma("cliente")}>
              <PenLine className="h-4 w-4" /> {flujo.cerrar}
            </Button>
          )}
          {puedeCrearTipo(u.rol, doc.tipo) && (
            <Button
              variant="outline"
              onClick={() => {
                if (duplicando.current) return;
                duplicando.current = true;
                const nid = demo.duplicar(doc.id);
                if (nid) router.push(rutaNuevo(doc.tipo, conOrigen(`id=${nid}`)));
              }}
            >
              <Copy className="h-4 w-4" /> Duplicar
            </Button>
          )}
          {cierraRevisor && (
            <Button onClick={() => demo.cerrar(doc.id, {})}>
              <CheckCircle2 className="h-4 w-4" /> {flujo.cerrar}
            </Button>
          )}
          {pedirFirma && (
            <Button
              variant="outline"
              onClick={() => {
                const token = demo.crearEnlaceFirma(doc.id, correoCliente);
                if (token) setEnvio({ enlace: urlPublica("/firmar", `t=${token}`) });
              }}
            >
              <Link2 className="h-4 w-4" /> Pedir firma al cliente
            </Button>
          )}
          {interno && info.visibleCliente && doc.estado !== "borrador" && (
            <Button variant="outline" onClick={() => setEnvio({})}>
              <Send className="h-4 w-4" /> Enviar
            </Button>
          )}
          {puedeCobrar && (
            <Button
              variant="outline"
              onClick={() => {
                marcarEdicion();
                router.push(`/app/cobros/nueva?cliente=${doc.clienteId}&reporte=${doc.id}&desde=doc:${doc.id}`);
              }}
            >
              <Receipt className="h-4 w-4" /> Crear cuenta de cobro
            </Button>
          )}
          <Button variant="outline" onClick={() => abrirImpresion(router, { doc: doc.id, titulo: tituloArchivo([doc.codigo, infoDoc(doc.tipo).formato.corto, clienteDoc(doc)]) })}>
            <Printer className="h-4 w-4" /> PDF
          </Button>
          {anexosDe(doc).length > 0 && (
            <Button onClick={() => void zip.pdfConAnexos(doc)} disabled={zip.generando} className="bg-sotec text-white hover:bg-black" data-pdf-anexos>
              {zip.generando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />} PDF con anexos ({anexosDe(doc).length})
            </Button>
          )}
          {editable && doc.estado === "borrador" && (
            <Button
              variant="ghost"
              aria-label="Eliminar"
              onClick={() => {
                if (confirm(`¿Eliminar el borrador ${doc.codigo}?`)) {
                  demo.eliminar(doc.id);
                  // El documento borrado no queda en el historial del navegador
                  router.replace(origen.href);
                }
              }}
            >
              <Trash2 className="h-4 w-4 text-rose-600" />
            </Button>
          )}
        </div>
      </div>

      {cuenta && puede(u.rol, "ver_cobros") && (
        <Link href={`${rutaCuenta(cuenta.id)}&desde=doc:${doc.id}`} className="print:hidden flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900 hover:bg-sky-100">
          <Receipt className="h-4 w-4" /> Este reporte ya se cobró en la cuenta de cobro <strong className="font-mono">{cuenta.codigo}</strong> →
        </Link>
      )}

      {cotizacionReq &&
        (puedeVerDoc(u, cotizacionReq) ? (
          <Link href={rutaDoc(cotizacionReq.id, `&desde=doc:${doc.id}`)} className="print:hidden flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900 hover:bg-sky-100">
            <FileSignature className="h-4 w-4 shrink-0" /> Convertido en la cotización <strong className="font-mono">{cotizacionReq.codigo}</strong> →
          </Link>
        ) : (
          <p className="print:hidden flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
            <FileSignature className="h-4 w-4 shrink-0" /> La administración ya lo convirtió en cotización para el cliente.
          </p>
        ))}
      {convierte && doc.estado === "en_revision" && (
        <p className="print:hidden flex items-center gap-2 text-xs text-slate-500">
          <Info className="h-3.5 w-3.5 shrink-0" /> «Convertir a cotización» abre la cotización con el cliente, el proyecto y los ítems; al guardarla, el requerimiento queda aprobado y atendido.
        </p>
      )}
      {origenReq && puedeVerDoc(u, origenReq) && (
        <Link href={rutaDoc(origenReq.id, `&desde=doc:${doc.id}`)} className="print:hidden flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-700 hover:bg-slate-50">
          <ClipboardList className="h-4 w-4 shrink-0" /> Viene del requerimiento <strong className="font-mono">{origenReq.codigo}</strong> →
        </Link>
      )}

      {doc.estado === "rechazado" && doc.motivoRechazo && (
        <p className="print:hidden rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          <strong>Motivo del rechazo:</strong> {doc.motivoRechazo}
        </p>
      )}
      {editable && !corrigeEnRevision && pend.length > 0 && (
        <div className="print:hidden rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <strong>Pendiente para enviar ({pend.length}):</strong> {pend.join(" · ")}
        </div>
      )}
      {revisa && conFirmaEnSitio && (
        <p className="print:hidden flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          <Signature className="h-4 w-4 shrink-0" /> Trae la firma del cliente tomada en sitio: al aprobarlo queda cerrado.
        </p>
      )}
      {doc.estado === "borrador" && !editable && ultimo?.accion === "Retiró el envío para corregir" && (
        <p className="print:hidden flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
          <Info className="h-4 w-4 shrink-0" /> {nombre(ultimo.usuarioId)} retiró el envío para corregirlo. Volverá a la bandeja de revisión cuando lo reenvíe.
        </p>
      )}
      {corrigeEnRevision && (
        <p className="print:hidden flex items-center gap-2 text-xs text-slate-500">
          <PenLine className="h-3.5 w-3.5 shrink-0" />
          En revisión. Puedes corregirlo mientras nadie lo haya revisado: con «Editar» sigue en revisión con lo corregido.
        </p>
      )}
      {revisa && corregidoEnRevision && (
        <p className="print:hidden flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
          <Info className="h-4 w-4 shrink-0" /> {nombre(doc.autorId)} lo corrigió mientras estaba en revisión: lo que ves es la versión corregida.
        </p>
      )}
      {!editable && u.rol !== "cliente" && (doc.estado === "en_revision" || doc.estado === "aprobado" || doc.estado === "cerrado") && (
        <p className="print:hidden flex items-center gap-2 text-xs text-slate-500">
          <Lock className="h-3.5 w-3.5 shrink-0" />
          {retira
            ? "Enviado a revisión: no se edita aquí. Mientras no lo aprueben puedes «Retirar para corregir»."
            : "Documento bloqueado: después de enviarse no se puede modificar, así queda la trazabilidad del SGC."}
        </p>
      )}

      {cierraPermiso && (
        <div className="print:hidden space-y-2 rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
          <p>
            <strong>Cierre del permiso:</strong> marca SI/NO en el formato, confirma el nombre y firma en la casilla de cierre.
          </p>
          <Button
            size="sm"
            disabled={!cierre.cierreAreaLimpia || !cierre.firmaCierre || !cierre.cierraNombre}
            onClick={() => demo.cerrar(doc.id, cierre)}
          >
            <Lock className="h-4 w-4" /> Cerrar permiso
          </Button>
        </div>
      )}

      {zip.fase.tipo === "error" && <EstadoZip fase={zip.fase} />}
      {admiteAnexos(doc.tipo) && <Anexos doc={doc} />}
      {zip.escena}

      {atendidos.length > 0 && (
        <section aria-label="Equipos atendidos" className="print:hidden rounded-lg border border-slate-200 bg-white p-3">
          <h2 className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
            <Cctv className="h-3.5 w-3.5" aria-hidden /> Equipos atendidos · {atendidos.length}
          </h2>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {atendidos.map((e) => (
              <li key={e.id} className="min-w-0 max-w-full">
                <Link href={`${rutaEquipo(e.id)}&desde=doc:${doc.id}`} className="flex min-w-0 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 hover:border-sotec-greenDeep">
                  <IconoEquipo tipo={e.tipo} sistema={e.sistema} className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{e.nombre}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid gap-4 xl:grid-cols-[1fr_280px]">
        <div className="overflow-x-auto rounded-lg bg-slate-100 p-2 sm:p-4">
          <ConVariante variante={doc.variante} tipo={doc.tipo}>
            <ConClaves modo={verSensibles ? "revelables" : "ocultas"}>
            <Plantilla
              datos={datosVista}
              codigoDoc={doc.codigo}
              empresa={empresaDe(demo.config)}
              equipos={atendidos}
              editarCierre={cierraPermiso ? (p) => setCierre((c) => ({ ...c, ...(p as Partial<DatosPermiso>) })) : undefined}
              firmar={cierraPermiso ? () => setFirma("cierre") : undefined}
              resaltar={cierraPermiso ? "cierre" : undefined}
            />
            </ConClaves>
          </ConVariante>
        </div>
        <aside className={u.rol === "cliente" ? "hidden" : "print:hidden h-fit rounded-xl border border-slate-200 bg-white p-4"}>
          <h2 className="text-sm font-semibold">Trazabilidad</h2>
          <ol className="mt-3 space-y-3 border-l border-slate-200 pl-4">
            {doc.historial.map((h, k) => (
              <li key={k} className="relative text-sm">
                <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-sotec-green ring-2 ring-white" />
                <p className="font-medium">{h.accion}</p>
                <p className="text-xs text-slate-500">
                  {nombre(h.usuarioId)} · {h.fecha.replace("T", " ").slice(0, 16)}
                </p>
                {h.detalle && <p className="text-xs italic text-slate-600">“{h.detalle}”</p>}
              </li>
            ))}
          </ol>
        </aside>
      </div>

      {firma && (
        <FirmaPad
          titulo={
            firma === "aprobar"
              ? doc.tipo === "gasto"
                ? "Firma del Vo.Bo."
                : doc.tipo === "epp"
                  ? "Firma de quien entrega"
                  : "Firma de quien autoriza"
              : firma === "cliente" || firma === "sitio"
                ? "Firma del cliente · recibido a satisfacción"
                : "Firma de quien cierra"
          }
          onCerrar={() => setFirma(null)}
          onGuardar={(url) => {
            if (firma === "aprobar") resultado(demo.aprobar(doc.id, url));
            // El módulo decide qué más se llena con la firma (p. ej. la fecha de aceptación de la cotización);
            // en el portal, quien recibe es el usuario del cliente
            if (firma === "cliente" && flujo.campoFirmaCliente) {
              const recibe = doc.tipo === "reporte" && u.rol === "cliente" && !doc.datos.nombreRecibe ? { nombreRecibe: u.nombre } : {};
              demo.cerrar(doc.id, { ...info.aplicarFirma(flujo.campoFirmaCliente, url, doc.datos), ...recibe } as Partial<typeof doc.datos>);
            }
            if (firma === "sitio" && enSitio) {
              const motivo = demo.firmaClienteEnSitio(doc.id, url, enSitio.nombre, enSitio.cargo);
              resultado(motivo);
              if (!motivo) {
                setAviso({
                  tipo: "info",
                  texto: doc.estado === "aprobado" ? `Firma de ${enSitio.nombre.trim()} guardada: ${doc.codigo} quedó cerrado.` : `Firma de ${enSitio.nombre.trim()} guardada: cuando se apruebe, ${doc.codigo} queda cerrado.`,
                });
              }
              setEnSitio(null);
            }
            if (firma === "cierre") setCierre((c) => ({ ...c, firmaCierre: url }));
            setFirma(null);
          }}
        />
      )}

      {envio && (
        <EnviarDocumento
          titulo={envio.enlace ? `Pedir firma de ${doc.codigo}` : `Enviar ${doc.codigo}`}
          correo={correoCliente}
          telefono={telCliente}
          asunto={`${f.corto} ${doc.codigo} · ${empresa}`}
          mensaje={
            envio.enlace
              ? `Cordial saludo${contacto ? `, ${contacto}` : ""}.\n\n${empresa} le comparte ${f.el} ${f.corto.toLowerCase()} ${doc.codigo} del servicio realizado en ${clienteDoc(doc)}. Por favor revíselo y fírmelo desde su celular en el siguiente enlace (válido por 7 días):`
              : `Cordial saludo${contacto ? `, ${contacto}` : ""}.\n\n${empresa} le comparte ${f.el} ${f.corto.toLowerCase()} ${doc.codigo} (${f.codigo}) correspondiente a ${clienteDoc(doc)}. Quedamos atentos a cualquier inquietud.`
          }
          enlace={envio.enlace}
          onEnviado={(canal, destino) => demo.registrarEnvio({ docId: doc.id }, canal, destino)}
          onCerrar={() => setEnvio(null)}
        />
      )}

      {rechazo !== null && <DialogoRechazo codigo={doc.codigo} anulaFirma={conFirmaEnSitio} motivo={rechazo} setMotivo={setRechazo} onRechazar={() => resultado(demo.rechazar(doc.id, rechazo.trim()))} />}

      {enSitio && firma !== "sitio" && <DialogoFirmaEnSitio codigo={doc.codigo} datos={enSitio} setDatos={setEnSitio} onFirmar={() => setFirma("sitio")} />}
    </div>
  );
}

/** Motivo del rechazo: Esc o un toque fuera cierran, el foco queda dentro (useModal). */
function DialogoRechazo({ codigo, anulaFirma, motivo, setMotivo, onRechazar }: { codigo: string; anulaFirma?: boolean; motivo: string; setMotivo: (m: string | null) => void; onRechazar: () => void }) {
  const cerrar = () => setMotivo(null);
  const ref: React.MutableRefObject<HTMLDivElement | null> = useModal<HTMLDivElement>(cerrar, { focoInicial: (): HTMLElement | null => ref.current?.querySelector("textarea") ?? null });
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" {...fondoQueCierra(cerrar)}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={`Rechazar ${codigo}`} className="w-full max-w-md rounded-xl bg-white p-4">
        <p className="font-semibold">Rechazar {codigo}</p>
        <p className="text-sm text-slate-500">El autor recibe el motivo y puede corregirlo.{anulaFirma ? " La firma del cliente tomada en sitio se anula: lo corregido se firma de nuevo." : ""}</p>
        <textarea rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} className="mt-3 w-full rounded-md border border-slate-300 p-2 text-sm" placeholder="Ej: falta la lista de verificación de alturas" />
        <div className="mt-2 flex flex-wrap gap-1">
          {["Falta detallar las recomendaciones", "Firma del ejecutor incompleta", "EPP insuficiente para el riesgo"].map((s) => (
            <button key={s} onClick={() => setMotivo(s)} className="rounded-full border border-slate-200 px-2 py-0.5 text-xs hover:bg-slate-50">
              {s}
            </button>
          ))}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={cerrar}>
            Cancelar
          </Button>
          <Button
            variant="destructive"
            disabled={motivo.trim().length < 5}
            onClick={() => {
              onRechazar();
              cerrar();
            }}
          >
            Rechazar
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Quién recibe el trabajo (nombre y cargo) antes de pasarle el celular para que firme en sitio. */
function DialogoFirmaEnSitio({
  codigo,
  datos,
  setDatos,
  onFirmar,
}: {
  codigo: string;
  datos: { nombre: string; cargo: string };
  setDatos: (d: { nombre: string; cargo: string } | null) => void;
  onFirmar: () => void;
}) {
  const cerrar = () => setDatos(null);
  const ref: React.MutableRefObject<HTMLDivElement | null> = useModal<HTMLDivElement>(cerrar, { focoInicial: (): HTMLElement | null => ref.current?.querySelector("input") ?? null });
  const listo = datos.nombre.trim().length >= 3;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" {...fondoQueCierra(cerrar)}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={`Firma del cliente en sitio: ${codigo}`} className="w-full max-w-md rounded-xl bg-white p-4">
        <p className="font-semibold">Firma del cliente en sitio</p>
        <p className="text-sm text-slate-500">Recibido a satisfacción del servicio de {codigo}. Confirma quién firma y pásale el celular.</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <label className="block text-xs font-medium text-slate-600">
            Nombre de quien firma
            <Input className="mt-1" value={datos.nombre} onChange={(e) => setDatos({ ...datos, nombre: e.target.value })} />
          </label>
          <label className="block text-xs font-medium text-slate-600">
            Cargo
            <Input className="mt-1" value={datos.cargo} onChange={(e) => setDatos({ ...datos, cargo: e.target.value })} />
          </label>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={cerrar}>
            Cancelar
          </Button>
          <Button disabled={!listo} onClick={onFirmar}>
            <PenLine className="h-4 w-4" /> Firmar
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Suspense requerido por useSearchParams. */
export default function Page() {
  return (
    <Suspense>
      <Detalle />
    </Suspense>
  );
}
