"use client";

/**
 * Pantalla de diligenciamiento de un formato (`/app/nuevo/<tipo>`, vía
 * PaginaGenerador): chat guiado (ChatAsistente) a la izquierda y la plantilla
 * editable a la derecha (pestañas en móvil). Guarda borradores en localStorage,
 * avisa antes de salir con cambios y guarda/envía con `useDemo`. El cliente escrito a
 * mano que no está en el directorio se guarda allí al GUARDAR el documento (también
 * desde el técnico, ver @/nucleo/clientes); uno desactivado no se recrea: se ofrece usarlo;
 * uno que solo se parece («…S.A.S.», sin tildes) se pregunta antes de enlazarlo. Cambiar a
 * mano el cliente elegido quita los datos que ese cliente había llenado (y su proyecto y equipos).
 * Requerimiento y Entrega de EPP también registran el cliente nuevo (pedido de Magno: cliente, reporte,
 * cotización y requerimiento relacionados). «＋ Proyecto nuevo» (paso del proyecto o selector «Proyecto u
 * obra») deja un proyecto PENDIENTE en el documento: se crea al GUARDAR, después del cliente (que puede
 * ser nuevo), activo y enlazado (`demo.guardar(doc, { proyectoNuevo })`).
 * La variante de formato (marca: SOTEC, FORTOX…) sale del tipo del proyecto o, sin proyecto, del
 * formato por defecto del cliente (@/nucleo/variantes); se ve en el chip «Formato: …», en la vista
 * previa y en la impresión, y queda guardada en el documento. Un formato PROPIO de un cliente (acta de
 * entrega de Fortox) siempre sale con el de su dueño y, si el cliente o el proyecto no son de ese dueño,
 * se avisa «Este formato es de Fortox» sin impedir seguir. Los datos sensibles (claves del acta) se ven
 * enmascarados con «Mostrar» (`ConClaves`): quien diligencia es el autor.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertTriangle, Cctv, CheckCircle2, ClipboardList, Eye, FilePlus2, FolderKanban, MessageSquare, Printer, Save, SendHorizonal } from "lucide-react";

import { EditorAnexos } from "@/components/docs/EditorAnexos";
import { admiteAnexos, anexosDe } from "@/nucleo/anexos";
import { ChatAsistente, type ValorPaso } from "@/components/chat/ChatAsistente";
import { ConClaves } from "@/components/docs/Claves";
import { FirmaPad } from "@/components/docs/FirmaPad";
import { ChipVariante, ConVariante } from "@/components/docs/VarianteFormato";
import { Button } from "@/components/ui/button";
import { Volver, salirAlDetalle, useOrigen } from "@/components/ui/volver";
import type { Paso } from "@/components/chat/ChatAsistente";
import { CATALOGO_SERVICIOS, etiquetaServicio, type ServicioCatalogo } from "@/modulos/cotizaciones/catalogo";
import { cotizacionDesdeRequerimiento } from "@/modulos/requerimientos/conversion";
import { equiposAtendidos, puedeEditarEquipos } from "@/modulos/equipos/logica";
import { SelectorEquipos } from "@/modulos/equipos/SelectorEquipos";
import type { EquipoMinimo } from "@/modulos/equipos/tipos";
import { clienteDoc, empresaDe, infoDoc, moduloDe, prefijoDe } from "@/modulos/registro";
import { ETIQUETA_ESTADO_PROYECTO } from "@/nucleo/catalogos";
import { ahora, hoy, useDemo } from "@/nucleo/datos/DemoProvider";
import { CLAVE_RETORNO_GENERADOR, abrirImpresion, leerBorradorImpresion, tituloArchivo } from "@/nucleo/impresion";
import { etiquetaDoc, formatoArchivoDoc } from "@/nucleo/exportar";
import { rutaDoc } from "@/nucleo/rutas";
import type { Cliente, Documento, Proyecto, TipoDoc } from "@/nucleo/tipos";
import { cn } from "@/lib/utils";
import { avance, faltantes } from "@/nucleo/validar";
import { puede, puedeEditarDoc } from "@/nucleo/permisos";
import { TIPO_PROYECTO_BASE, VARIANTE_BASE, esDelPropietario, formatoEnVariante, nombreVariante, prefijoVariante, formatosPara, propietarioDe, resolverVariante, tiposProyectoDe, varianteDe } from "@/nucleo/variantes";
import { avisoPlan, buscarCliente, claveNombre, dejarAvisoCliente, mismoNombre, nombreLimpio, planCliente, planProyectoNuevo, preguntaParecido, separarCliente } from "@/nucleo/clientes";
import { unirDatos } from "@/nucleo/personas";
import { unirOpciones } from "@/nucleo/opciones";

interface Props {
  tipo: TipoDoc;
  /** Descarta el borrador sin terminar recuperado del navegador y arranca uno nuevo. */
  onEmpezarNuevo?: () => void;
  /** Documento existente a continuar (borrador, rechazado o en revisión sin revisar). */
  existente?: Documento;
  /** Proyecto preseleccionado (`?proyecto=`): fija también el cliente. */
  proyectoInicial?: string;
  /** Cliente preseleccionado (`?cliente=`). */
  clienteInicial?: string;
  /** Equipo preseleccionado (`?equipo=`, desde su ficha): queda marcado como atendido. */
  equipoInicial?: string;
  /**
   * Requerimiento que se convierte en esta cotización (`?requerimiento=`, ya validado por
   * PaginaGenerador): precarga cliente, proyecto e ítems y la enlaza con `origenId`.
   */
  desde?: Documento;
}

const SIN_PROYECTO = "Sin proyecto";
/** Opción del selector «Proyecto u obra» que abre el proyecto nuevo. */
const PROYECTO_NUEVO = "__nuevo";
const etiquetaProyecto = (p: Proyecto) => `${p.codigo} · ${p.nombre}`;

/**
 * Generador genérico: asistente conversacional + vista previa editable.
 * Lo propio de cada formato (pasos, autollenado, reglas) lo aporta su módulo
 * en src/modulos/<clave>/. El generador intercala dos pasos comunes: el
 * proyecto (justo después del cliente) y, si el formato los registra, los equipos.
 */
export function Generador({ tipo, existente, proyectoInicial, clienteInicial, equipoInicial, desde, onEmpezarNuevo }: Props) {
  const demo = useDemo();
  const router = useRouter();
  const usuario = demo.usuario!;
  const modulo = moduloDe(tipo);
  const info = infoDoc(tipo);
  // Desde un proyecto (?proyecto= o ?desde=proyecto:) se vuelve al proyecto; si no, a Documentos
  const origenLista = useOrigen({ href: "/app/documentos", label: "Documentos" });
  // Continuar un documento existente: «Volver» regresa a su detalle (que conserva su propio origen)
  const origen = existente
    ? { href: rutaDoc(existente.id, origenLista.query ? `&${origenLista.query}` : ""), label: `Volver al documento ${existente.codigo}`, query: origenLista.query }
    : origenLista;
  // Lo que se va diligenciando en un documento nuevo se guarda en el navegador:
  // si se recarga o se cambia de perfil a mitad, se recupera al volver.
  // La conversión de un requerimiento tiene su propia copia (no se mezcla con otra cotización a medias)
  const claveCache = `fd-generador-${tipo}-${usuario.id}${desde ? `-${desde.id}` : ""}`;
  const recuperado = useRef(false);
  // Proyecto nuevo pendiente («＋ Proyecto nuevo»): se crea al guardar; se guarda aparte en el navegador
  const claveProyectoNuevo = `${claveCache}-proyecto`;
  const pendienteRef = useRef<Proyecto | null>(null);
  const [proyectoNuevo, setProyectoNuevoState] = useState<Proyecto | null>(() => {
    if (existente) return null;
    try {
      const p = JSON.parse(localStorage.getItem(claveProyectoNuevo) ?? "null") as Proyecto | null;
      pendienteRef.current = p && typeof p.id === "string" && typeof p.nombre === "string" ? p : null;
      return pendienteRef.current;
    } catch {
      return null;
    }
  });
  const setProyectoNuevo = (p: Proyecto | null) => {
    pendienteRef.current = p;
    setProyectoNuevoState(p);
  };
  // Los módulos están tipados por formato; el generador los trata de forma uniforme.
  const mod = modulo as unknown as {
    pasos: (c: { datos: unknown; clientes: typeof demo.clientes; usuarioNombre: string; hoy: string; serviciosPropios?: ServicioCatalogo[]; variante?: string }) => Paso[];
    aplicar: (id: string, v: ValorPaso, d: unknown, extras?: { serviciosPropios?: ServicioCatalogo[] }) => { cambio: Record<string, unknown>; mensaje?: string };
    alElegirCliente: (c: Cliente) => { cambio: Record<string, unknown>; mensaje: string };
    vacio: (hoy: string, u: typeof usuario) => Documento["datos"];
  };

  /** Autollenado del cliente y, si hay, del proyecto (los dos van al formato). */
  const conCliente = (d: Documento, c: Cliente): Documento => ({ ...d, clienteId: c.id, datos: { ...d.datos, ...mod.alElegirCliente(c).cambio } }) as Documento;
  const conProyecto = (d: Documento, p: Proyecto): Documento => {
    const c = demo.clientes.find((x) => x.id === p.clienteId);
    const base = c && d.clienteId !== c.id ? conCliente(d, c) : d;
    const r = info.alElegirProyecto?.(p, c);
    return { ...base, clienteId: p.clienteId, proyectoId: p.id, datos: { ...base.datos, ...(r?.cambio ?? {}) } } as Documento;
  };
  const preseleccion = (d0: Documento): Documento => {
    const p = demo.proyectosVisibles.find((x) => x.id === proyectoInicial);
    const c = demo.clientes.find((x) => x.id === clienteInicial);
    const d = p ? conProyecto(d0, p) : c ? conCliente(d0, c) : d0;
    // Desde la ficha de un equipo: queda marcado (si es del cliente del documento y el formato registra equipos)
    const eq = info.equipos && demo.equiposVisibles.find((e) => e.id === equipoInicial && e.clienteId === d.clienteId && e.estado !== "retirado");
    return eq ? ({ ...d, equiposIds: Array.from(new Set([...(d.equiposIds ?? []), eq.id])) } as Documento) : d;
  };

  // Contenido de la cotización a partir del requerimiento (precios de referencia del catálogo si coinciden)
  const [conversion] = useState(() =>
    desde?.tipo === "requerimiento"
      ? cotizacionDesdeRequerimiento(desde.datos, {
          hoy: hoy(),
          vendedor: usuario.nombre,
          cliente: demo.clientes.find((c) => c.id === desde.clienteId),
          proyecto: demo.proyectos.find((p) => p.id === desde.proyectoId),
          catalogo: [...CATALOGO_SERVICIOS, ...(demo.config.serviciosPropios ?? [])],
        })
      : null,
  );
  const [doc, setDoc] = useState<Documento>(() => {
    if (existente) {
      // De vuelta de «Imprimir / PDF»: se recupera lo que no se había guardado
      try {
        const r = JSON.parse(sessionStorage.getItem(CLAVE_RETORNO_GENERADOR) ?? "null") as { id: string; clave: string; t: number } | null;
        sessionStorage.removeItem(CLAVE_RETORNO_GENERADOR);
        const d = r && r.id === existente.id && Date.now() - r.t < 2 * 3600e3 ? leerBorradorImpresion(r.clave) : null;
        if (d && d.id === existente.id && d.tipo === existente.tipo) return { ...existente, datos: d.datos, clienteId: d.clienteId, proyectoId: d.proyectoId, equiposIds: d.equiposIds } as Documento;
      } catch {
        /* sin almacenamiento */
      }
      return existente;
    }
    try {
      const cache = localStorage.getItem(claveCache);
      if (cache) {
        const d = JSON.parse(cache) as Documento;
        if (d.tipo === tipo && d.autorId === usuario.id && !demo.documentos.some((x) => x.id === d.id)) {
          recuperado.current = true;
          return preseleccion({ ...d, ...demo.nuevoId(tipo), id: d.id });
        }
      }
    } catch {
      /* sin almacenamiento */
    }
    const n = demo.nuevoId(tipo);
    const base = { ...n, estado: "borrador" as const, autorId: usuario.id, clienteId: "", creado: hoy(), actualizado: hoy(), historial: [] };
    if (desde?.tipo === "requerimiento") return { ...base, tipo, clienteId: desde.clienteId, proyectoId: desde.proyectoId, origenId: desde.id, datos: conversion!.datos } as Documento;
    return preseleccion({ ...base, tipo, datos: mod.vacio(hoy(), usuario) } as Documento);
  });
  const [resaltar, setResaltar] = useState<string | undefined>();
  const [firmando, setFirmando] = useState<string | null>(null);
  const [vista, setVista] = useState<"chat" | "doc">("chat");
  const [aviso, setAviso] = useState<string | null>(null);
  // Aviso del cliente escrito a mano en el formato (p. ej. «se quitaron los datos de X»)
  const [avisoCliente, setAvisoCliente] = useState<string | null>(null);
  // Formulario «＋ Proyecto nuevo…» del selector «Proyecto u obra»
  const [formProyecto, setFormProyecto] = useState<{ nombre: string; sitio: string; error: string | null } | null>(null);
  // Nombres que el usuario dijo que NO son el cliente parecido del directorio (no se vuelve a preguntar)
  const noEsElMismo = useRef(new Set<string>());
  /** Cliente activo con ese nombre; si solo se parece, pregunta (y recuerda el «no»). */
  const confirmarCliente = (escrito: string): Cliente | undefined => {
    // Lo que el formato toma como nombre del cliente («Cliente · sitio» en la Entrega de EPP)
    const texto = nombreDelCliente(escrito);
    const c = buscarCliente(demo.clientesActivos, texto);
    if (!c || mismoNombre(c.nombre, texto)) return c;
    if (noEsElMismo.current.has(claveNombre(texto) + "|" + c.id)) return undefined;
    if (confirm(preguntaParecido(texto, c))) return c;
    noEsElMismo.current.add(claveNombre(texto) + "|" + c.id);
    return undefined;
  };
  /** Nombre del cliente que el formato registraría (el texto tal cual si el formato no registra clientes). */
  function nombreDelCliente(texto: string): string {
    if (!info.datosCliente) return texto;
    return nombreLimpio(info.datosCliente({ ...(doc.datos as unknown as Record<string, unknown>), [info.campoCliente]: texto })?.nombre ?? "");
  }
  const [guardando, setGuardando] = useState(false);
  // Lo preseleccionado desde un proyecto no cuenta como cambio sin guardar
  const contenido = (d: Documento) => JSON.stringify([d.datos, d.equiposIds ?? []]);
  const inicialJson = useRef(contenido(existente ?? doc));
  const sucio = contenido(doc) !== inicialJson.current;

  // Guardado local continuo del documento nuevo
  useEffect(() => {
    if (existente || guardando) return;
    try {
      if (sucio || recuperado.current) localStorage.setItem(claveCache, JSON.stringify(doc));
      if (proyectoNuevo && doc.proyectoId === proyectoNuevo.id) localStorage.setItem(claveProyectoNuevo, JSON.stringify(proyectoNuevo));
      else localStorage.removeItem(claveProyectoNuevo);
    } catch {
      /* sin almacenamiento */
    }
  }, [doc, existente, guardando, sucio, claveCache, proyectoNuevo, claveProyectoNuevo]);

  // Aviso del navegador si se intenta salir con cambios sin guardar
  useEffect(() => {
    if (!sucio || guardando) return;
    const avisar = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [sucio, guardando]);

  const pendientes = useMemo(() => faltantes(doc), [doc]);
  const pct = avance(doc);

  /** Mezcla un cambio parcial en el contenido del formato (o calculado sobre los datos más recientes). */
  const editar = (cambio: object | ((datos: never) => object)) =>
    setDoc((d) => ({ ...d, datos: { ...d.datos, ...(typeof cambio === "function" ? cambio(d.datos as never) : cambio) } }) as Documento);

  /**
   * Edición en línea del formato. Si se escribe el cliente a mano: uno del directorio (activo)
   * autollena sus datos; uno distinto del elegido deja el documento sin cliente del directorio
   * (se registrará al guardar).
   */
  const editarFormato = (cambio: object | ((datos: never) => object), separado = false) => {
    const c = cambio as Record<string, unknown>;
    // Nombre pegado con su NIT u otros datos: primero se separa y se sigue con el nombre limpio
    if (!separado && typeof cambio !== "function" && typeof c[info.campoCliente] === "string") {
      const s = separarNombreCliente(c[info.campoCliente] as string);
      if (s.aviso) {
        setAvisoCliente(null);
        editarFormato({ ...c, [info.campoCliente]: s.nombre }, true);
        s.ponerNit();
        setAvisoCliente((a) => [s.aviso, a].filter(Boolean).join(" "));
        return;
      }
    }
    if (typeof cambio !== "function" && info.campoCliente in c && typeof c[info.campoCliente] === "string") {
      const texto = c[info.campoCliente] as string;
      const elegido = demo.clientes.find((x) => x.id === doc.clienteId);
      const otro = elegido && claveNombre(texto) === claveNombre(elegido.nombre) ? elegido : confirmarCliente(texto);
      if (otro && otro.id !== doc.clienteId) {
        setAvisoCliente(elegirCliente(otro) ?? null);
        return;
      }
      if (elegido && texto.trim() && !otro) {
        setAvisoCliente(elegirCliente(undefined, texto) ?? null);
        return;
      }
    }
    editar(cambio);
  };

  /**
   * Nombre de cliente pegado con su NIT u otros datos (caso típico: «* Razón social: FARO ANDINO S.A.S.
   * * NIT: 900123456»): queda solo el nombre y `ponerNit` pasa el NIT al campo del formato que
   * lo tenga (cotización), sin pisar uno ya escrito. Un nombre normal no cambia (aviso null).
   */
  const separarNombreCliente = (texto: string) => {
    const s = separarCliente(texto);
    const campoNit = info.campoNit;
    if (!s.cambio || !s.nombre) return { nombre: texto, aviso: null, ponerNit: () => {} };
    const ponerNit = () => {
      if (s.nit && campoNit) editar((d: never) => (String((d as Record<string, unknown>)[campoNit] ?? "").trim() ? {} : { [campoNit]: s.nit }));
    };
    return { nombre: s.nombre, aviso: `${s.aviso}${s.nit && !campoNit ? " Este formato no lleva NIT: anótalo en Clientes." : ""}`, ponerNit };
  };

  // Proyectos que se pueden elegir: los visibles, no cerrados, del cliente elegido (o todos si aún no hay cliente).
  // Un cliente escrito a mano que no está en el directorio es nuevo: no tiene proyectos (se le crea uno)
  const clienteEscrito = !doc.clienteId && Boolean(clienteDoc(doc).trim());
  const proyectosElegibles = clienteEscrito ? [] : demo.proyectosVisibles.filter((p) => (p.estado !== "cerrado" || p.id === doc.proyectoId) && (!doc.clienteId || p.clienteId === doc.clienteId));
  // El proyecto nuevo pendiente cuenta como el proyecto del documento mientras siga elegido
  const pendiente = proyectoNuevo && doc.proyectoId === proyectoNuevo.id ? proyectoNuevo : null;
  const proyecto = demo.proyectos.find((p) => p.id === doc.proyectoId) ?? pendiente ?? undefined;
  // Variante de formato: la del tipo del proyecto; sin proyecto, la elegida («Sin proyecto · Servicios
  // Fortox», guardada en doc.variante) o la del cliente; si no, SOTEC
  const varianteDel = (p: Proyecto | undefined, clienteId: string, elegida?: string) =>
    resolverVariante({
      tipo,
      proyecto: p,
      // Cliente escrito a mano (aún no en el directorio): cuenta su nombre («Sevin Ltda.» → formato Sevin)
      cliente: demo.clientes.find((c) => c.id === clienteId) ?? { nombre: String((doc.datos as unknown as Record<string, unknown>)[info.campoCliente] ?? "") },
      config: demo.config,
      elegida,
    });
  const variante = varianteDel(proyecto, doc.clienteId, doc.variante);
  /** Formatos que se pueden elegir (SOTEC, Fortox, Sevin) y el sugerido por el proyecto o el cliente. */
  const formatos = formatosPara(tipo);
  const sugerida = varianteDel(proyecto, doc.clienteId);
  const razonSugerida = proyecto && sugerida !== VARIANTE_BASE ? ` por el tipo del proyecto (${proyecto.tipo})` : doc.clienteId || clienteDoc(doc) ? ` para ${demo.clientes.find((c) => c.id === doc.clienteId)?.nombre ?? clienteDoc(doc)}` : "";
  /** El documento con su variante: así se guarda y se imprime. */
  const docV = { ...doc, variante } as Documento;
  /** Dueño del formato si es propio de un cliente (acta de entrega de Fortox); undefined si es de SOTEC. */
  const dueño = propietarioDe(tipo);
  /**
   * Formato propio de un cliente: aviso si el cliente (o su proyecto) no es del dueño. No impide seguir:
   * SOTEC puede diligenciar el acta de Fortox para un sitio que aún no está marcado como de Fortox.
   */
  const avisoDueño = (p: Proyecto | undefined, clienteId: string, nombre = clienteDoc(doc)): string => {
    if (!dueño) return "";
    const c = demo.clientes.find((x) => x.id === clienteId) ?? (nombre.trim() ? { nombre } : null);
    if (!c) return "";
    if (esDelPropietario({ tipo, proyecto: p, cliente: c, config: demo.config }).coincide) return "";
    const n = nombreVariante(dueño);
    return `⚠️ Este formato es de ${n}: «${c.nombre}» no aparece como cliente de ${n}${p ? ` ni el proyecto es de un tipo de ${n}` : ""}. Puedes seguir si el trabajo es para ${n}.`;
  };
  /** Aviso del asistente cuando el formato no es el de SOTEC (en un formato propio no hace falta: siempre es el del dueño). */
  const avisoFormato = (clave: string) =>
    clave === VARIANTE_BASE || dueño ? "" : `Formato: ${varianteDe(clave).etiqueta}. ${info.formato.el === "la" ? "La" : "El"} ${info.formato.corto.toLowerCase()} sale con el encabezado de ${varianteDe(clave).marca}.`;

  // El cliente escrito a mano se registra en el directorio al guardar (si el formato lo registra y el perfil puede)
  const registraClientes = Boolean(info.datosCliente) && (puede(usuario.rol, "registrar_clientes") || puede(usuario.rol, "clientes"));

  /** Elige un cliente del directorio (o lo deja escrito a mano); un proyecto de otro cliente se quita. */
  function elegirCliente(c: Cliente | undefined, texto = ""): string | undefined {
    if (!c) {
      // Lo que llenó el cliente anterior (y su proyecto) se quita si sigue igual: no pasa al cliente nuevo
      const anterior = demo.clientes.find((x) => x.id === doc.clienteId);
      const proyAnterior = demo.proyectos.find((p) => p.id === doc.proyectoId);
      const quitar = (d: Documento): Record<string, unknown> => {
        const datos = d.datos as unknown as Record<string, unknown>;
        const llenado = {
          ...(anterior ? mod.alElegirCliente(anterior).cambio : {}),
          ...(proyAnterior ? info.alElegirProyecto?.(proyAnterior, anterior)?.cambio ?? {} : {}),
        } as Record<string, unknown>;
        return Object.fromEntries(Object.entries(llenado).filter(([k, v]) => k !== info.campoCliente && typeof v === "string" && datos[k] === v).map(([k]) => [k, ""]));
      };
      setDoc((d) => ({ ...d, clienteId: "", proyectoId: undefined, equiposIds: undefined, datos: { ...d.datos, ...quitar(d), [info.campoCliente]: texto } }) as Documento);
      const quitado = anterior ? `Quité los datos de «${anterior.nombre}»${proyAnterior || doc.equiposIds?.length ? ", su proyecto y sus equipos" : ""}: completa los del cliente nuevo. ` : "";
      // Cliente nuevo escrito en el chat: se guarda en el directorio cuando se guarde el documento (no en cada tecla)
      const nombre = nombreDelCliente(texto);
      if (!nombre || !registraClientes) return quitado || undefined;
      const existente = buscarCliente(demo.clientes, nombre);
      if (existente?.activo === false) return `${quitado}«${existente.nombre}» está desactivado en el directorio de clientes. Al guardar te pregunto si quieres usarlo (no se crea otro).`;
      if (existente && mismoNombre(existente.nombre, nombre)) return `${quitado}Al guardar queda enlazado con «${existente.nombre}» del directorio (mismo nombre).`;
      if (existente) return `${quitado}«${nombre}» queda escrito a mano: no lo agrego al directorio porque se parece a «${existente.nombre}». Si es otro cliente, escribe un nombre que lo distinga.`;
      return `${quitado}«${nombre}» es un cliente nuevo: al guardar ${info.formato.el} ${info.formato.corto.toLowerCase()} lo dejo en el directorio con los datos que escribas, para que la próxima vez se autocomplete.`;
    }
    const r = mod.alElegirCliente(c);
    // Sin proyecto (o con uno de otro cliente), manda el formato por defecto del cliente
    const proyActual = demo.proyectos.find((p) => p.id === doc.proyectoId && p.clienteId === c.id);
    const formato = avisoFormato(varianteDel(proyActual, c.id));
    setDoc((d) => {
      const otro = d.proyectoId && demo.proyectos.find((p) => p.id === d.proyectoId)?.clienteId !== c.id;
      // Los equipos son de cada cliente: al cambiarlo se quitan los del anterior
      const equiposIds = (d.equiposIds ?? []).filter((id) => demo.equipos.some((e) => e.id === id && e.clienteId === c.id));
      return { ...conCliente(d, c), proyectoId: otro ? undefined : d.proyectoId, equiposIds, variante: undefined } as Documento;
    });
    return [r.mensaje, formato].filter(Boolean).join(" ");
  }

  /**
   * Elige el proyecto: fija el cliente y llena los campos de proyecto u obra del formato.
   * Olvida el formato elegido a mano: el del proyecto (su tipo) vuelve a ser el sugerido.
   */
  function elegirProyecto(p: Proyecto | undefined): string | undefined {
    if (!p) {
      setDoc((d) => ({ ...d, proyectoId: undefined, variante: undefined }) as Documento);
      return ["Sin proyecto: el documento queda solo asociado al cliente.", avisoFormato(varianteDel(undefined, doc.clienteId)), avisoDueño(undefined, doc.clienteId)].filter(Boolean).join(" ");
    }
    setDoc((d) => ({ ...conProyecto(d, p), variante: undefined }) as Documento);
    const c = demo.clientes.find((x) => x.id === p.clienteId);
    const r = info.alElegirProyecto?.(p, c);
    const nuevo = pendienteRef.current?.id === p.id;
    const cual = nuevo
      ? `Proyecto nuevo «${p.nombre}»${c ? ` de ${c.nombre}` : clienteDoc(doc) ? ` de ${clienteDoc(doc)}` : ""}: se crea activo al guardar ${info.formato.el} ${info.formato.corto.toLowerCase()}${c ? "" : ", junto con el cliente nuevo"}, y el documento queda en él.`
      : `Proyecto ${etiquetaProyecto(p)}${c ? ` de ${c.nombre}` : ""}.`;
    return [cual, nuevo ? undefined : r?.mensaje, avisoFormato(varianteDel(p, p.clienteId)), avisoDueño(nuevo ? undefined : p, p.clienteId || doc.clienteId)].filter(Boolean).join(" ");
  }

  /**
   * «＋ Proyecto nuevo» (asistente o formulario): queda pendiente en el documento y se crea al guardar,
   * después del cliente (que puede ser nuevo). Lo puede hacer quien diligencia el documento. Devuelve la
   * opción del paso, o el motivo si no se puede (sin cliente, o uno escrito a mano que no se registraría).
   */
  function nuevoProyecto(nombre: string, sitio: string): { opcion: string; mensaje: string } | { error: string } {
    const n = nombreLimpio(nombre);
    if (n.length < 3) return { error: "Escribe el nombre del proyecto u obra (al menos 3 letras)." };
    const escrito = nombreDelCliente(clienteDoc(doc));
    if (!doc.clienteId && !escrito) return { error: "Primero indica el cliente: el proyecto es de un cliente." };
    if (!doc.clienteId) {
      // Cliente escrito a mano: solo si al guardar queda en el directorio (si no, el proyecto no tendría cliente)
      const plan = registraClientes ? planCliente(demo.clientes, doc, "nuevo") : null;
      if (!plan || plan.accion === "nada" || plan.accion === "inactivo")
        return { error: `«${escrito || clienteDoc(doc)}» no se registra en el directorio de clientes: elige un cliente del directorio para crearle un proyecto.` };
    }
    // Ya hay uno abierto de este cliente con ese nombre: se usa ese
    const repetido = doc.clienteId ? planProyectoNuevo(demo.proyectos, { id: "", nombre: n, sitio }, doc.clienteId) : null;
    if (repetido?.accion === "enlazar" && demo.proyectosVisibles.some((p) => p.id === repetido.proyecto.id)) {
      return { opcion: etiquetaProyecto(repetido.proyecto), mensaje: elegirProyecto(repetido.proyecto) ?? "" };
    }
    // Tipo: el que da el formato que ya tiene el documento sin proyecto (el del cliente), para no cambiarlo
    const sinProyecto = varianteDel(undefined, doc.clienteId);
    const tipoP = tiposProyectoDe(demo.config).find((t) => t.variante === sinProyecto)?.nombre ?? TIPO_PROYECTO_BASE;
    const c = demo.clientes.find((x) => x.id === doc.clienteId);
    const previo = pendienteRef.current;
    const base = previo ?? { ...demo.nuevoCodigoProyecto(), descripcion: "", historial: [], creado: ahora(), actualizado: ahora() };
    const p: Proyecto = {
      ...base,
      codigo: "Nuevo",
      nombre: n,
      sitio: nombreLimpio(sitio) || c?.sitio || "",
      clienteId: doc.clienteId,
      tipo: tipoP,
      responsableId: usuario.id,
      fechaInicio: hoy(),
      estado: "activo",
    } as Proyecto;
    setProyectoNuevo(p);
    return { opcion: etiquetaProyecto(p), mensaje: elegirProyecto(p) ?? "" };
  }

  // Mensaje del asistente del último «＋ Proyecto nuevo» (lo muestra el paso al avanzar)
  const mensajeNuevo = useRef<string | null>(null);

  /** Aplica la respuesta de un paso del chat; devuelve el mensaje de confirmación del asistente. */
  function aplicar(id: string, v: ValorPaso): string | void {
    if (id.startsWith("firma")) {
      // Firma de un tercero (cliente): el asistente entrega quién firma; la imagen ya está en el formato
      if (Array.isArray(v)) {
        const r = mod.aplicar(id, v, doc.datos);
        editar(r.cambio);
        return r.mensaje;
      }
      const campoCliente = info.flujo.campoFirmaCliente;
      if (id === campoCliente && !(doc.datos as unknown as Record<string, string>)[id]) {
        return `Sin firma del cliente por ahora. Cuando ${info.formato.el} ${info.formato.corto.toLowerCase()} se apruebe, el cliente podrá firmarlo en su portal o con el enlace de firma; también puedes tomarla en sitio desde el documento.`;
      }
      return;
    }
    // Sin importar mayúsculas, tildes ni espacios: «ladrillera arcillas…» autollena como la del directorio
    if (id === "cliente") {
      // Pegado con su NIT («* Razón social: FARO ANDINO S.A.S. * NIT: …»): se usa solo el nombre
      const s = separarNombreCliente(v as string);
      const r = elegirCliente(confirmarCliente(s.nombre), s.nombre);
      s.ponerNit();
      return [s.aviso, r].filter(Boolean).join(" ") || undefined;
    }
    if (id === "proyecto") {
      // «＋ Proyecto nuevo» ya lo dejó elegido (y respondió en onAgregarProyecto)
      if (pendienteRef.current && etiquetaProyecto(pendienteRef.current) === v) return mensajeNuevo.current ?? undefined;
      return elegirProyecto(demo.proyectosVisibles.find((p) => etiquetaProyecto(p) === v));
    }
    // Formato elegido en el asistente (SOTEC, Fortox, Sevin): manda sobre el del proyecto y el cliente
    if (id === "formato") {
      const f = formatos.find((x) => x.etiqueta === v);
      if (!f) return;
      setDoc((d) => ({ ...d, variante: f.clave }) as Documento);
      return avisoFormato(f.clave) || `Formato: ${f.etiqueta}.`;
    }
    // Los equipos ya quedaron marcados en el documento desde el selector
    if (id === "equipos") {
      const n = (doc.equiposIds ?? []).length;
      return n ? `Quedan ${n} equipo(s) en «Equipos atendidos»: el reporte aparecerá en el historial de cada uno.` : undefined;
    }
    const r = mod.aplicar(id, v, doc.datos, { serviciosPropios: demo.config.serviciosPropios });
    editar(r.cambio);
    return r.mensaje;
  }

  // Pasos del módulo + la pregunta del proyecto justo después del cliente
  // Las listas suman lo que el equipo agregó con «＋ Agregar otro» (Configuración · opciones por «formato.paso»)
  const propias = demo.config.opcionesPropias ?? {};
  const pasosModulo = mod
    .pasos({ datos: doc.datos, clientes: demo.clientesActivos, usuarioNombre: usuario.nombre, hoy: hoy(), serviciosPropios: demo.config.serviciosPropios, variante })
    .map((p) => {
      const extra = propias[`${tipo}.${p.id}`];
      if (!extra?.length || !p.opciones || (p.tipo !== "select" && p.tipo !== "multi" && p.tipo !== "gastos")) return p;
      // Lo agregado va antes de «Otro» (si la lista lo tiene) y sin repetir (ni por mayúsculas ni tildes)
      return { ...p, opciones: unirOpciones(p.opciones, extra) };
    });
  // Hay cliente (del directorio o escrito a mano): se puede crear un proyecto nuevo para él
  const hayCliente = Boolean(doc.clienteId || clienteDoc(doc).trim());
  const pasoProyecto: Paso = {
    id: "proyecto",
    tipo: "select",
    opcional: true,
    resaltar: "proyecto",
    pregunta: "¿A qué proyecto u obra pertenece?",
    agregar: hayCliente ? "proyecto" : false,
    // Cliente sin proyectos: crear uno es lo primero que se ofrece
    agregarDestacado: hayCliente && !proyectosElegibles.length,
    ayudaAgregar: "El proyecto se crea activo para este cliente al guardar el documento, y el documento queda en él.",
    ayuda: proyectosElegibles.length
      ? "Al elegirlo, el documento aparece en el proyecto y se llenan los campos de obra del formato. Si es otro, créalo con «＋ Proyecto nuevo»."
      : hayCliente
        ? "Este cliente aún no tiene proyectos abiertos: créale uno con «＋ Proyecto nuevo» o sigue sin proyecto."
        : "No hay proyectos abiertos; puedes seguir sin proyecto.",
    opciones: [...proyectosElegibles.map(etiquetaProyecto), ...(pendiente ? [etiquetaProyecto(pendiente)] : []), SIN_PROYECTO],
  };
  // Formato del documento (si hay más de uno para este tipo): el sugerido va primero
  const pasoFormato: Paso | null = formatos.length
    ? {
        id: "formato",
        tipo: "select",
        opcional: true,
        agregar: false,
        pregunta: `¿Con qué formato sale ${info.formato.el} ${info.formato.corto.toLowerCase()}?`,
        ayuda: `Sugerido${razonSugerida}: ${varianteDe(sugerida).etiqueta}. Cambia el encabezado, el diseño y el PDF.`,
        opciones: [...formatos].sort((a, b) => Number(b.clave === sugerida) - Number(a.clave === sugerida)).map((f) => f.etiqueta),
      }
    : null;
  const iCliente = pasosModulo.findIndex((p) => p.id === "cliente");
  const pasos = [...pasosModulo.slice(0, iCliente + 1), pasoProyecto, ...(pasoFormato ? [pasoFormato] : []), ...pasosModulo.slice(iCliente + 1)];

  // Equipos atendidos (módulo Equipos), si el formato los registra: se preguntan después del paso que indique el módulo
  const equiposIds = doc.equiposIds ?? [];
  const equiposCliente = doc.clienteId ? demo.equiposVisibles.filter((e) => e.clienteId === doc.clienteId) : [];
  const marcarEquipos = (ids: string[]) => setDoc((d) => ({ ...d, equiposIds: ids }) as Documento);
  const crearEquipo = (m: Omit<EquipoMinimo, "clienteId" | "proyectoId">) => demo.crearEquipo({ ...m, clienteId: doc.clienteId, proyectoId: doc.proyectoId });
  const selector = (compacto: boolean) => (
    <SelectorEquipos
      equipos={equiposCliente}
      seleccion={equiposIds}
      onCambiar={marcarEquipos}
      crear={puedeEditarEquipos(usuario.rol) ? crearEquipo : undefined}
      proyectoId={doc.proyectoId}
      sinCliente={!doc.clienteId}
      compacto={compacto}
    />
  );
  if (info.equipos) {
    const pasoEquipos: Paso = {
      id: "equipos",
      tipo: "componente",
      opcional: true,
      resaltar: "equipos",
      pregunta: "¿Qué equipos atendiste? Márcalos; si alguno no está, créalo con «Nuevo equipo».",
      ayuda: "Cada equipo marcado tendrá este reporte en su historial. Marca, modelo y serial se completan después en Equipos.",
      render: (avanzar) => (
        <div className="space-y-2">
          {selector(true)}
          <Button size="sm" className="w-full" onClick={() => avanzar(equiposIds, equiposIds.length ? `${equiposIds.length} equipo(s) atendido(s)` : "Sin equipos")}>
            {equiposIds.length ? `Continuar con ${equiposIds.length}` : "Continuar sin equipos"}
          </Button>
        </div>
      ),
    };
    const k = pasos.findIndex((p) => p.id === info.equipos!.despuesDe);
    pasos.splice(k < 0 ? pasos.length : k + 1, 0, pasoEquipos);
  }

  function guardarFirma(url: string) {
    const campo = firmando!;
    setFirmando(null);
    editar(info.aplicarFirma(campo, url, doc.datos));
    // Firma del cliente tomada desde el formato (no el asistente): quién recibe sale del contacto y se corrige con un toque
    const d = doc.datos as unknown as Record<string, string | undefined>;
    // (en el paso «Firma del cliente» del asistente, quién firma lo pregunta el asistente)
    if (doc.tipo === "reporte" && campo === info.flujo.campoFirmaCliente && resaltar !== campo && !d.nombreRecibe?.trim()) {
      const nombreRecibe = d.personaContactada?.trim() ?? "";
      editar({ nombreRecibe, cargoRecibe: d.cargoRecibe?.trim() || d.cargo?.trim() || "" });
      setAvisoCliente(
        nombreRecibe
          ? `Firma del cliente guardada a nombre de ${nombreRecibe}. Si firmó otra persona, toca su nombre bajo la firma para cambiarlo.`
          : "Firma del cliente guardada. Escribe bajo la firma el nombre y el cargo de quien recibe.",
      );
    }
  }

  // En revisión sin revisar (pedido de Magno): se corrige y sigue en revisión («Guardar cambios», sin reenviar)
  const enRevision = existente?.estado === "en_revision";

  /** Guarda (y con `enviar`, envía a revisión o aprueba según el flujo del formato) y abre el detalle. */
  function guardar(enviar: boolean) {
    if (guardando) return; // un solo envío aunque se haga doble clic
    // Lo que está en revisión debe seguir completo
    if ((enviar || enRevision) && pendientes.length) {
      setAviso(`Faltan ${pendientes.length} punto(s) por completar antes de ${enRevision ? "guardar los cambios" : "enviar"}.`);
      setVista("doc");
      return;
    }
    if (existente) {
      // Mientras se editaba, el revisor pudo aprobarlo o rechazarlo (otra pestaña, otro equipo)
      const actual = demo.documentos.find((d) => d.id === existente.id);
      if (!actual || !puedeEditarDoc(usuario, actual)) {
        setAvisoCliente(`${existente.codigo} ya no se puede modificar: el revisor ya lo revisó. Tus cambios no se guardaron.`);
        return;
      }
      const campoFirma = info.flujo.campoFirmaCliente;
      const firmado = enRevision && campoFirma && String((existente.datos as unknown as Record<string, unknown>)[campoFirma] ?? "").startsWith("data:image/");
      // Sin cambios no hay nada que corregir: vuelve al detalle sin registrar nada
      const huella = (d: Documento) => JSON.stringify([d.datos, d.clienteId || "", d.proyectoId || "", d.equiposIds ?? []]);
      if (enRevision && huella(docV) === huella(existente)) {
        salirAlDetalle(router, rutaDoc(existente.id, `${origen.query ? `&${origen.query}` : ""}`));
        return;
      }
      if (firmado && sucio && !confirm("La firma del cliente tomada en sitio respalda el contenido anterior: al guardar los cambios se anula y habrá que tomarla de nuevo.\n\n¿Guardar los cambios?")) return;
    }
    let clienteId = doc.clienteId;
    // Directorio: un cliente desactivado no se vuelve a crear; se ofrece usarlo
    let plan = registraClientes ? planCliente(demo.clientes, doc, "nuevo") : null;
    // Se parece a uno del directorio sin ser el mismo nombre: se pregunta (salvo que ya dijo que no)
    if (plan?.accion === "parecido") {
      const elegido = confirmarCliente(clienteDoc(doc));
      if (elegido) {
        clienteId = elegido.id;
        plan = planCliente(demo.clientes, { ...doc, clienteId }, "nuevo");
      }
    }
    if (plan?.accion === "inactivo") {
      const usar = confirm(`«${plan.cliente.nombre}» está desactivado en el directorio de clientes.\n\n¿Usarlo para este documento? (Si no, queda escrito a mano y no se crea otro cliente.)`);
      if (usar) {
        clienteId = plan.cliente.id;
        plan = planCliente(demo.clientes, { ...doc, clienteId }, "nuevo");
      }
    }
    // Proyecto nuevo: se crea con el cliente ya resuelto (elegido, enlazado o el que se crea ahora)
    const clienteQueda = clienteId || (plan && (plan.accion === "crear" || plan.accion === "enlazar") ? plan.cliente.id : "");
    const planPry = pendiente ? planProyectoNuevo(demo.proyectos, pendiente, clienteQueda) : null;
    setGuardando(true);
    const g = demo.guardar({ ...docV, clienteId }, { proyectoNuevo: pendiente ?? undefined });
    if (enviar) demo.enviar(g.id);
    const avisoDirectorio = [
      plan && avisoPlan(plan),
      planPry?.accion === "crear" ? `Creé el proyecto «${pendiente!.nombre}» (activo) y ${info.formato.el} ${info.formato.corto.toLowerCase()} quedó en él.` : planPry?.accion === "nada" ? planPry.motivo : null,
    ]
      .filter(Boolean)
      .join(" ");
    if (avisoDirectorio) dejarAvisoCliente(g.id, avisoDirectorio);
    try {
      localStorage.removeItem(claveCache);
      localStorage.removeItem(claveProyectoNuevo);
    } catch {
      /* sin almacenamiento */
    }
    // replace: «atrás» desde el detalle vuelve a donde se abrió el generador, no a un formulario vacío.
    // Abierto con «Editar» desde el detalle: se regresa a esa entrada (sin duplicarla en el historial)
    const destino = rutaDoc(g.id, `${origen.query ? `&${origen.query}` : ""}`);
    if (existente) salirAlDetalle(router, destino, enviar ? "enviado" : enRevision ? "corregido" : "guardado");
    else router.replace(rutaDoc(g.id, `&ok=${enviar ? "enviado" : "guardado"}${origen.query ? `&${origen.query}` : ""}`));
  }

  /** Imprime lo que hay en pantalla, guardado o no (la página de impresión lo recibe en memoria). */
  function imprimir() {
    // Nombre del PDF: el consecutivo (sin guardar, uno provisional como en la página de impresión)
    const codigo = existente ? doc.codigo : `${prefijoVariante(tipo, variante) ?? prefijoDe(demo.config, doc.tipo)}-borrador-${hoy()}`;
    const titulo = tituloArchivo([formatoArchivoDoc({ tipo, variante }), codigo, info.formato.corto, clienteDoc(doc)]);
    if (existente && !sucio && existente.variante === variante) return abrirImpresion(router, { doc: existente.id, titulo });
    const clave = abrirImpresion(router, { borrador: docV, titulo });
    // Un documento ya guardado no tiene guardado automático: al volver se recupera de aquí
    if (existente && clave) {
      try {
        sessionStorage.setItem(CLAVE_RETORNO_GENERADOR, JSON.stringify({ id: existente.id, clave, t: Date.now() }));
      } catch {
        /* sin almacenamiento */
      }
    }
  }

  // Formato propio de un cliente: aviso fijo mientras el cliente o el proyecto no sean del dueño
  const avisoDueñoActual = hayCliente ? avisoDueño(proyecto, doc.clienteId) : "";
  // Código y versión del formato según la variante (FORTOX trae los suyos)
  const f = formatoEnVariante(info.formato, tipo, variante);
  // Con prefijo propio de la variante, el código provisional es el de su serie
  const codigoVista = existente || !prefijoVariante(tipo, variante) ? doc.codigo : demo.nuevoId(tipo, variante).codigo;
  const Plantilla = info.Plantilla;
  const clienteSel = demo.clientes.find((c) => c.id === doc.clienteId);
  const sel = "h-10 w-full rounded-md border border-slate-200 bg-white px-2 text-sm text-slate-800";
  const nombreAutor = (id: string) => demo.usuarios.find((x) => x.id === id)?.nombre ?? "el equipo";
  const acciones = enRevision ? (
    <div className="grid grid-cols-1 gap-2">
      <Button disabled={guardando} onClick={() => guardar(false)}>
        <Save className="h-4 w-4" /> Guardar cambios
      </Button>
    </div>
  ) : (
    <div className="grid grid-cols-2 gap-2">
      <Button variant="outline" disabled={guardando} onClick={() => guardar(false)}>
        <Save className="h-4 w-4" /> Guardar borrador
      </Button>
      <Button disabled={guardando} onClick={() => guardar(true)}>
        <SendHorizonal className="h-4 w-4" /> {info.flujo.aprobarAlEnviar ?? "Enviar a revisión"}
      </Button>
    </div>
  );

  return (
    <div className="space-y-4">
      <Volver href={origen.href} label={origen.label} />
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium uppercase tracking-wide text-sotec-greenDeep">
            {/* Una variante puede no manejar versión (FORTOX: «—») */}
            {f.codigo}
            {/^\d/.test(f.version) ? ` · v${f.version}` : f.version && f.version !== "—" ? ` · versión ${f.version}` : ""}
          </p>
          <h1 className="text-xl font-semibold">
            {existente ? "Continuar" : f.nuevo} {f.corto.toLowerCase()} <span className="font-mono text-base text-slate-500">{codigoVista}</span>
          </h1>
          <ChipVariante variante={variante} tipo={tipo} className="mt-1" />
          {avisoDueñoActual && (
            <p role="note" data-aviso-dueno className="mt-1.5 flex items-start gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-xs text-amber-900 print:hidden">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> {avisoDueñoActual.replace(/^⚠️ /, "")}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <div className="hidden w-40 sm:block">
            <div className="flex justify-between text-[11px] text-slate-500">
              <span>Diligenciado</span>
              <span>{pct}%</span>
            </div>
            <div className="h-1.5 rounded bg-slate-200">
              <div className="h-1.5 rounded bg-sotec-green transition-all" style={{ width: `${pct}%` }} />
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={imprimir}>
            <Printer className="h-4 w-4" /> Imprimir / PDF
          </Button>
        </div>
      </div>

      {desde && (
        <Link href={rutaDoc(desde.id)} className="print:hidden flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900 hover:bg-sky-100">
          <ClipboardList className="h-4 w-4 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1">
            Desde el requerimiento <strong className="font-mono">{desde.codigo}</strong> de {nombreAutor(desde.autorId)}: al guardar la cotización, el requerimiento queda atendido y enlazado a ella.
          </span>
        </Link>
      )}

      {recuperado.current && !existente && (
        <div role="status" className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 print:hidden">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <p className="min-w-0 flex-1">
            Se abrió {f.el} {f.corto.toLowerCase()} que dejaste sin terminar{clienteDoc(doc) ? ` (${clienteDoc(doc)})` : ""}. ¿Lo sigues o empiezas uno nuevo?
          </p>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              if (!confirm(`¿Descartar ${f.el} ${f.corto.toLowerCase()} sin terminar y empezar uno nuevo? Lo que tenía se borra.`)) return;
              try {
                localStorage.removeItem(claveCache);
              } catch {
                /* sin almacenamiento */
              }
              onEmpezarNuevo?.();
            }}
          >
            <FilePlus2 className="h-4 w-4" /> Empezar uno nuevo
          </Button>
        </div>
      )}

      <div className="flex rounded-lg bg-slate-100 p-1 lg:hidden print:hidden">
        {(["chat", "doc"] as const).map((v) => (
          <button key={v} onClick={() => setVista(v)} className={cn("flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 text-sm font-medium", vista === v && "bg-white shadow-sm")}>
            {v === "chat" ? <MessageSquare className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            {v === "chat" ? "Asistente" : "Formato"}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[400px_1fr] [&>*]:min-w-0">
        <div className={cn("lg:sticky lg:top-20 lg:h-[calc(100vh-7rem)] print:hidden", vista !== "chat" && "hidden lg:block")}>
          <ChatAsistente
            titulo="Asistente SOTEC"
            subtitulo={`${f.corto} · ${f.codigo}`}
            pasos={pasos}
            aplicar={aplicar}
            onPaso={(p) => setResaltar(p?.resaltar)}
            onFirmar={(id) => setFirmando(id)}
            firmado={(id) => Boolean((doc.datos as unknown as Record<string, string>)[id])}
            ejecutoresIniciales={doc.tipo === "permiso" ? doc.datos.ejecutores : []}
            retomando={Boolean(existente) || recuperado.current || Boolean(conversion)}
            bienvenida={
              conversion && desde && !recuperado.current
                ? `Convierto el requerimiento ${desde.codigo} en cotización: cargué el cliente${desde.proyectoId ? ", el proyecto" : ""} y ${conversion.datos.items.length} ítem(s)${conversion.conPrecio ? `, ${conversion.conPrecio} con el precio de referencia del catálogo` : ""}.${conversion.sinPrecio ? `\n\nFalta el precio de ${conversion.sinPrecio} ítem(s): ponlo en la tabla del formato o con «Volver a una pregunta» → ítems.` : ""}\n\nRevisa vencimiento y condiciones; al guardar, el requerimiento queda atendido y enlazado.`
                : existente
                ? `Retomamos ${doc.codigo}. Edita lo que necesites directamente en el formato.${enRevision ? "\n\nEstá en revisión: al guardar los cambios sigue en revisión con lo corregido." : ""}${doc.motivoRechazo ? `\n\nMotivo del rechazo: ${doc.motivoRechazo}` : ""}`
                : recuperado.current
                  ? `Recuperé lo que estabas diligenciando en ${f.el} ${f.corto.toLowerCase()}. Revisa el formato y continúa donde quedaste.`
                  : `Hola, ${usuario.nombre.split(" ")[0]}. Te guío para diligenciar ${f.el} ${f.corto.toLowerCase()}${formatos.length ? "" : ` (${f.codigo})`}.${dueño ? ` Es un formato de ${nombreVariante(dueño)}: sale con su encabezado.` : ""} Lo que respondas aparece al instante en el formato.${proyecto ? `\n\nQueda en el proyecto ${etiquetaProyecto(proyecto)}${clienteSel ? ` de ${clienteSel.nombre}` : ""}.` : ""}`
            }
            acciones={acciones}
            onAgregarOpcion={(pasoId, valor) => demo.agregarOpcion(`${tipo}.${pasoId}`, valor)}
            onAgregarServicio={(sv) => etiquetaServicio(demo.agregarServicio(sv))}
            onAgregarProyecto={({ nombre, sitio }) => {
              const r = nuevoProyecto(nombre, sitio);
              if ("error" in r) return r;
              mensajeNuevo.current = r.mensaje;
              return r.opcion;
            }}
          />
        </div>

        <div className={cn("min-w-0 space-y-3", vista !== "doc" && "hidden lg:block")}>
          {aviso && pendientes.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 print:hidden">
              <p className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="h-4 w-4" /> {aviso}
              </p>
              <ul className="mt-1 list-disc pl-6 text-xs">
                {pendientes.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </div>
          )}
          {aviso && pendientes.length === 0 && (
            <p className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 print:hidden">
              <CheckCircle2 className="h-4 w-4" /> Todo completo: ya puedes {enRevision ? "guardar los cambios" : info.flujo.aprobarAlEnviar ? "aprobarlo y enviarlo al cliente" : "enviarlo a revisión"}.
            </p>
          )}
          {avisoCliente && (
            <p role="status" className="flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900 print:hidden">
              <span className="min-w-0 flex-1">{avisoCliente}</span>
              <button type="button" aria-label="Cerrar aviso" onClick={() => setAvisoCliente(null)} className="shrink-0 rounded px-1 hover:bg-black/5">
                ×
              </button>
            </p>
          )}
          {/* Cliente y proyecto también desde el formulario: autollenan el formato igual que el asistente */}
          <section aria-label="Cliente y proyecto" className="grid gap-3 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-2 print:hidden">
            <label className="block text-sm">
              <span className="text-xs font-medium text-slate-600">Cliente del directorio</span>
              <select
                className={sel}
                value={doc.clienteId}
                onChange={(e) => {
                  const c = demo.clientes.find((x) => x.id === e.target.value);
                  setAvisoCliente((c ? null : elegirCliente(undefined, clienteDoc(doc))) ?? null);
                  if (c) elegirCliente(c, "");
                }}
              >
                <option value="">{doc.clienteId ? "Sin cliente del directorio" : clienteDoc(doc) ? `Escrito a mano: ${clienteDoc(doc)}` : "Selecciona…"}</option>
                {/* Solo clientes activos; el ya elegido se conserva aunque se haya desactivado */}
                {demo.clientes
                  .filter((c) => c.activo !== false || c.id === doc.clienteId)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                      {c.activo === false ? " (inactivo)" : ""}
                    </option>
                  ))}
              </select>
            </label>
            <label className="block text-sm">
              <span className="flex items-center gap-1 text-xs font-medium text-slate-600">
                <FolderKanban className="h-3.5 w-3.5" aria-hidden /> Proyecto u obra
              </span>
              <select
                className={sel}
                aria-label="Proyecto u obra"
                value={formProyecto ? PROYECTO_NUEVO : doc.proyectoId ?? ""}
                onChange={(e) => {
                  if (e.target.value === PROYECTO_NUEVO) {
                    setFormProyecto({ nombre: pendiente?.nombre ?? "", sitio: pendiente?.sitio ?? "", error: null });
                    return;
                  }
                  setFormProyecto(null);
                  elegirProyecto(pendiente?.id === e.target.value ? pendiente : demo.proyectosVisibles.find((p) => p.id === e.target.value));
                }}
              >
                <option value="">{SIN_PROYECTO}</option>
                {proyectosElegibles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {etiquetaProyecto(p)}
                    {p.estado !== "activo" ? ` (${ETIQUETA_ESTADO_PROYECTO[p.estado].toLowerCase()})` : ""}
                  </option>
                ))}
                {pendiente && <option value={pendiente.id}>Nuevo: {pendiente.nombre} (se crea al guardar)</option>}
                {hayCliente && <option value={PROYECTO_NUEVO}>＋ Proyecto nuevo…</option>}
              </select>
            </label>
            {formProyecto && (
              <form
                aria-label="Proyecto nuevo"
                className="grid gap-2 rounded-md border border-dashed border-sotec-greenDeep/50 bg-sotec-soft/50 p-2.5 sm:col-span-2 sm:grid-cols-[1fr_1fr_auto]"
                onSubmit={(e) => {
                  e.preventDefault();
                  const r = nuevoProyecto(formProyecto.nombre, formProyecto.sitio);
                  if ("error" in r) return setFormProyecto({ ...formProyecto, error: r.error });
                  setFormProyecto(null);
                  setAvisoCliente(r.mensaje || null);
                }}
              >
                <input autoFocus className={sel} value={formProyecto.nombre} onChange={(e) => setFormProyecto({ ...formProyecto, nombre: e.target.value })} placeholder="Nombre del proyecto u obra" aria-label="Nombre del proyecto nuevo" />
                <input className={sel} value={formProyecto.sitio} onChange={(e) => setFormProyecto({ ...formProyecto, sitio: e.target.value })} placeholder="Sitio o área (opcional)" aria-label="Sitio del proyecto nuevo" />
                <div className="flex gap-2">
                  <Button type="submit" size="sm" disabled={!formProyecto.nombre.trim()}>
                    Crear proyecto
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setFormProyecto(null)}>
                    Cancelar
                  </Button>
                </div>
                <p className="text-[11px] text-slate-600 sm:col-span-3">{formProyecto.error ?? "Se crea activo para este cliente al guardar el documento, y el documento queda en él."}</p>
              </form>
            )}
            {formatos.length > 0 && (
              <label className="block text-sm sm:col-span-2">
                <span className="text-xs font-medium text-slate-600">Formato</span>
                <select
                  className={sel}
                  aria-label="Formato del documento"
                  value={variante}
                  onChange={(e) => setDoc((d) => ({ ...d, variante: e.target.value === sugerida ? undefined : e.target.value }) as Documento)}
                >
                  {formatos.map((f) => (
                    <option key={f.clave} value={f.clave}>
                      {f.etiqueta}
                      {f.clave === sugerida ? " (sugerido)" : ""}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {clienteSel && (
              <p className="text-xs text-slate-500 sm:col-span-2">
                {unirDatos([clienteSel.contacto, clienteSel.cargo, clienteSel.correo, clienteSel.telefono, proyecto?.sitio || clienteSel.sitio ? `Sitio: ${proyecto?.sitio || clienteSel.sitio}` : ""])}
              </p>
            )}
          </section>
          {info.equipos && (
            <section aria-labelledby="titulo-equipos" className="space-y-2 rounded-lg border border-slate-200 bg-white p-3 print:hidden">
              <h2 id="titulo-equipos" className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
                <Cctv className="h-3.5 w-3.5" aria-hidden /> Equipos atendidos
              </h2>
              {selector(false)}
            </section>
          )}
          {admiteAnexos(tipo) && (
            <EditorAnexos
              anexos={anexosDe(doc)}
              guardados={new Set(anexosDe(demo.documentos.find((x) => x.id === doc.id) ?? { datos: {} }).map((x) => x.id))}
              onCambiar={(anexos) => setDoc((d) => ({ ...d, datos: { ...d.datos, anexos } }) as Documento)}
              titulo={[existente ? etiquetaDoc({ tipo, variante, codigo: doc.codigo }) : "", clienteSel?.nombre || (doc.datos as { cliente?: string }).cliente].filter(Boolean).join(" · ") || undefined}
            />
          )}
          <p className="text-xs text-slate-500 print:hidden">Clic sobre cualquier campo del formato para editarlo. Los campos resaltados en verde son los que el asistente está preguntando.</p>
          <div className="overflow-x-auto rounded-lg bg-slate-100 p-2 sm:p-4">
            <ConVariante variante={variante} tipo={tipo}>
              {/* Quien diligencia es el autor: ve sus claves con «Mostrar» */}
              <ConClaves modo="revelables">
                <Plantilla datos={doc.datos} codigoDoc={codigoVista} empresa={empresaDe(demo.config)} equipos={equiposAtendidos(equiposIds, demo.equipos)} editar={editarFormato} firmar={(c) => setFirmando(c)} resaltar={resaltar} />
              </ConClaves>
            </ConVariante>
          </div>
          <div className="lg:hidden print:hidden">{acciones}</div>
        </div>
      </div>

      {firmando && (
        <FirmaPad
          titulo={firmando === info.flujo.campoFirmaCliente ? "Firma del cliente · recibido a satisfacción" : "Firma"}
          onCerrar={() => setFirmando(null)}
          onGuardar={guardarFirma}
        />
      )}
    </div>
  );
}
