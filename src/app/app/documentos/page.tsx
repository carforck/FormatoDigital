"use client";

/**
 * Ruta /app/documentos: listado de los documentos visibles para el perfil
 * (demo.visibles, filtrados con puedeVerDoc de @/nucleo/permisos) con búsqueda y filtros
 * por formato, mes, estado, cliente y proyecto. Es también la vista de cada formato: con
 * ?tipo=reporte (o requerimiento, cotizacion…) se titula como ese formato y ofrece «Nuevo».
 *
 * Query params (los usan los botones y las gráficas del tablero): ?q= (búsqueda inicial),
 * ?tipo=, ?mes=AAAA-MM, ?estado=, ?cliente=, ?proyecto=<id> o ?proyecto=ninguno (sin proyecto)
 * y ?pag= (página, `usePaginacion`). Paginado de a 25, ordenable por fecha. Todos los perfiles.
 *
 * Acciones: crear (Nuevo), ver, editar y eliminar (según puedeEditarDoc: el autor, y borrar
 * solo borradores propios), PDF de uno, y selección con casillas para descargar en ZIP
 * (un PDF por documento, @/components/docs/useZipDocumentos) todo lo filtrado o lo
 * seleccionado, o eliminar los borradores seleccionados.
 * «Exportar mes» (@/components/docs/ExportarMes): imprimir o descargar en ZIP los documentos del
 * mes que ve el perfil (el cliente, los suyos).
 */
import Link from "next/link";
import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowDown, ArrowUp, Download, Eye, FileArchive, PenLine, Plus, Printer, Search, Trash2, X } from "lucide-react";

import { ExportarMes } from "@/components/docs/ExportarMes";
import { EstadoZip, useZipDocumentos } from "@/components/docs/useZipDocumentos";
import { EstadoBadge, fechaCorta } from "@/components/ui/badges";
import { PageHeader } from "@/components/ui/corporativo";
import { ETIQUETA_ESTADO } from "@/nucleo/catalogos";
import { rutaDoc } from "@/nucleo/rutas";
import { hoy, useDemo } from "@/nucleo/datos/DemoProvider";
import type { Documento, Estado, TipoDoc } from "@/nucleo/tipos";
import { cn } from "@/lib/utils";
import { avance } from "@/nucleo/validar";
import { TIPOS_DOC, clienteDoc, formatoDe, infoDoc, rutaNuevo, textoBusqueda, tituloDoc } from "@/modulos/registro";
import { puedeCrearTipo, puedeEditarDoc } from "@/nucleo/permisos";
import { anexosDe } from "@/nucleo/anexos";
import { MAXIMO_EXPORTAR, esMes, mesesCon, parteArchivo } from "@/nucleo/exportar";
import { abrirImpresion, tituloArchivo } from "@/nucleo/impresion";
import { IconoDoc } from "@/components/ui/icono-doc";
import { Paginacion, usePaginacion } from "@/components/ui/Paginacion";

/** Suspense requerido por useSearchParams. */
export default function Page() {
  return (
    <Suspense>
      <ConClave />
    </Suspense>
  );
}

/**
 * Remonta el listado cuando cambia la URL (filtros del enlace): los filtros son estado local
 * que solo se inicializa desde la URL, así un enlace nuevo los reinicia.
 */
function ConClave() {
  const p = useSearchParams();
  return <Documentos key={["q", "proyecto", "tipo", "mes", "estado", "cliente"].map((k) => p.get(k) ?? "").join("-")} />;
}

/** «octubre de 2026». */
function nombreMes(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  return new Date(a, m - 1, 1).toLocaleDateString("es-CO", { month: "long", year: "numeric" });
}

const mayuscula = (t: string) => t.replace(/^./, (x) => x.toUpperCase());

/** Tabla (tarjetas en celular) con filtros locales; la búsqueda incluye todo el contenido del documento. */
function Documentos() {
  const demo = useDemo();
  const router = useRouter();
  const u = demo.usuario!;
  const params = useSearchParams();
  const inicial = params.get("q") ?? "";
  const [q, setQ] = useState(inicial);
  const [proyecto, setProyecto] = useState(params.get("proyecto") ?? "");
  const [tipo, setTipo] = useState<TipoDoc | "">(() => {
    const t = params.get("tipo");
    return t && (TIPOS_DOC as readonly string[]).includes(t) ? (t as TipoDoc) : "";
  });
  const [mes, setMes] = useState(() => (esMes(params.get("mes")) ? params.get("mes")! : ""));
  const [estado, setEstado] = useState<Estado | "">(() => {
    const e = params.get("estado");
    return e && e in ETIQUETA_ESTADO ? (e as Estado) : "";
  });
  const [cliente, setCliente] = useState(params.get("cliente") ?? "");
  // Más recientes primero; con un toque en «Fecha», los más antiguos
  const [antiguos, setAntiguos] = useState(false);
  const [exportar, setExportar] = useState(false);
  // Selección (ids); solo cuenta lo que sigue en el listado filtrado
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [aviso, setAviso] = useState<string | null>(null);
  const zip = useZipDocumentos();

  const lista = demo.visibles
    .filter((d) => !tipo || d.tipo === tipo)
    .filter((d) => !mes || d.creado.startsWith(mes))
    .filter((d) => !estado || d.estado === estado)
    .filter((d) => !cliente || d.clienteId === cliente)
    .filter((d) => !proyecto || (proyecto === "ninguno" ? !d.proyectoId : d.proyectoId === proyecto))
    .filter((d) => {
      if (!q.trim()) return true;
      // Sin datos sensibles (claves del acta): una clave escrita no encuentra el documento
      const t = textoBusqueda(d);
      return t.includes(q.toLowerCase());
    })
    .sort((a, b) => (antiguos ? a.creado.localeCompare(b.creado) : b.creado.localeCompare(a.creado)));
  const pag = usePaginacion(lista, 25, [q, tipo, mes, estado, cliente, proyecto, antiguos].join("|"), "pag");

  const elegidos = lista.filter((d) => marcados.has(d.id));
  const borrables = (docs: Documento[]) => docs.filter((d) => d.estado === "borrador" && puedeEditarDoc(u, d));
  const todosMarcados = lista.length > 0 && elegidos.length === lista.length;
  const casillaTodos = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (casillaTodos.current) casillaTodos.current.indeterminate = elegidos.length > 0 && !todosMarcados;
  }, [elegidos.length, todosMarcados]);

  const marcar = (id: string) =>
    setMarcados((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const marcarTodos = () => setMarcados(todosMarcados ? new Set() : new Set(lista.map((d) => d.id)));

  /** ZIP de `docs` en orden de fecha: «ControlOne_reportes_2026-10.zip». */
  const descargar = (docs: Documento[], parte: string) => {
    if (!docs.length || zip.generando) return;
    if (docs.length > MAXIMO_EXPORTAR) {
      setAviso(`Son ${docs.length} documentos; el máximo por ZIP es ${MAXIMO_EXPORTAR}. Filtra por mes, cliente o proyecto, o selecciona menos.`);
      return;
    }
    setAviso(null);
    const orden = [...docs].sort((a, b) => a.creado.localeCompare(b.creado) || a.codigo.localeCompare(b.codigo));
    const nombre = ["ControlOne", parteArchivo(tipo ? formatoDe(tipo).plural : "documentos"), mes || hoy().slice(0, 10), parte].filter(Boolean).join("_");
    void zip.generar(orden, `${nombre}.zip`);
  };

  const eliminar = (docs: Documento[]) => {
    const b = borrables(docs);
    if (!b.length) return;
    const texto = b.length === 1 ? `¿Eliminar el borrador ${b[0].codigo}?` : `¿Eliminar ${b.length} borradores (${b.map((d) => d.codigo).join(", ")})?`;
    if (!window.confirm(texto)) return;
    b.forEach((d) => demo.eliminar(d.id));
    setMarcados((s) => new Set(Array.from(s).filter((id) => !b.some((d) => d.id === id))));
    const omitidos = docs.length - b.length;
    setAviso(`${b.length === 1 ? "Se eliminó 1 borrador" : `Se eliminaron ${b.length} borradores`}.${omitidos ? ` ${omitidos} no se eliminaron: solo se borran tus propios borradores.` : ""}`);
  };

  // Con anexos: PDF generado con los anexos unidos; sin anexos: la impresión (texto seleccionable)
  const pdf = (d: Documento) => (anexosDe(d).length ? void zip.pdfConAnexos(d) : abrirImpresion(router, { doc: d.id, titulo: tituloArchivo([d.codigo, infoDoc(d.tipo).formato.corto, clienteDoc(d)]) }));

  const proyectos = demo.proyectosVisibles.filter((p) => !cliente || p.clienteId === cliente);
  const codigoProyecto = (id?: string) => demo.proyectos.find((p) => p.id === id)?.codigo;
  const tiposVisibles = TIPOS_DOC.filter((t) => demo.visibles.some((d) => d.tipo === t));
  const codigos = tiposVisibles.map((t) => formatoDe(t).codigo).join(" · ");
  const meses = mesesCon(demo.visibles.filter((d) => !tipo || d.tipo === tipo));
  const autor = (id: string) => demo.usuarios.find((x) => x.id === id)?.nombre ?? "—";
  const crear = Boolean(tipo) && puedeCrearTipo(u.rol, tipo as TipoDoc);
  const hayFiltros = Boolean(q || tipo || mes || estado || cliente || proyecto);
  // max-w-full: en el celular los campos usan 16 px (iPhone) y un cliente largo no debe desbordar a 320 px
  const sel = "max-w-full rounded-md border border-slate-200 bg-white px-2 py-2 text-sm";
  const boton = "inline-flex h-10 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50";

  const titulo = tipo ? mayuscula(formatoDe(tipo).plural) : "Documentos";
  const descripcion = tipo
    ? `${formatoDe(tipo).codigo} · ${lista.length} ${lista.length === 1 ? "documento" : "documentos"}${mes ? ` de ${nombreMes(mes)}` : ""}. Crea, consulta, edita y descarga en PDF.`
    : `${tiposVisibles.map((t) => formatoDe(t).plural).join(", ").replace(/^./, (x) => x.toUpperCase())}, con su estado, avance y proyecto.`;

  return (
    <div className="space-y-4">
      <PageHeader
        titulo={titulo}
        descripcion={descripcion}
        etiqueta={tipo ? "Documentos" : codigos}
        acciones={
          <div className="flex flex-wrap gap-2">
            {lista.length > 0 && (
              <button type="button" onClick={() => descargar(lista, "")} disabled={zip.generando} className={boton} data-descargar-todo>
                <Download className="h-4 w-4" aria-hidden /> Descargar todo ({lista.length})
              </button>
            )}
            {demo.visibles.length > 0 && (
              <button type="button" onClick={() => setExportar(true)} className={boton}>
                <FileArchive className="h-4 w-4" aria-hidden /> Exportar mes
              </button>
            )}
            {tipo && crear && (
              <Link href={rutaNuevo(tipo, proyecto && proyecto !== "ninguno" ? `proyecto=${proyecto}` : "")} className="inline-flex h-10 items-center gap-1.5 rounded-md bg-sotec px-3 text-sm font-medium text-white hover:bg-black" data-nuevo>
                <Plus className="h-4 w-4" aria-hidden /> {formatoDe(tipo).nuevo} {formatoDe(tipo).corto.toLowerCase()}
              </Link>
            )}
          </div>
        }
      />
      {exportar && <ExportarMes onCerrar={() => setExportar(false)} inicial={{ tipo, clienteId: cliente, proyectoId: proyecto, mes }} />}

      <div className="flex flex-wrap gap-2">
        <label className="relative min-w-[220px] flex-1">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por código, cliente, asunto o texto…" className="w-full rounded-md border border-slate-200 bg-white py-2 pl-8 pr-2 text-sm" />
        </label>
        <select className={sel} value={tipo} onChange={(e) => setTipo(e.target.value as TipoDoc | "")} aria-label="Tipo">
          <option value="">Todos los formatos</option>
          {tiposVisibles.map((t) => (
            <option key={t} value={t}>
              {formatoDe(t).corto}
            </option>
          ))}
        </select>
        <select className={sel} value={mes} onChange={(e) => setMes(e.target.value)} aria-label="Mes">
          <option value="">Todos los meses</option>
          {mes && !meses.some((m) => m.mes === mes) && <option value={mes}>{mayuscula(nombreMes(mes))} (0)</option>}
          {meses.map((m) => (
            <option key={m.mes} value={m.mes}>
              {mayuscula(nombreMes(m.mes))} ({m.n})
            </option>
          ))}
        </select>
        <select className={sel} value={estado} onChange={(e) => setEstado(e.target.value as Estado | "")} aria-label="Estado">
          <option value="">Todos los estados</option>
          {(Object.keys(ETIQUETA_ESTADO) as Estado[]).map((e) => (
            <option key={e} value={e}>
              {ETIQUETA_ESTADO[e]}
            </option>
          ))}
        </select>
        {u.rol !== "cliente" && (
          <select
            className={sel}
            value={cliente}
            onChange={(e) => {
              setCliente(e.target.value);
              // Un proyecto de otro cliente deja de aplicar
              if (proyecto && proyecto !== "ninguno" && demo.proyectos.find((p) => p.id === proyecto)?.clienteId !== e.target.value && e.target.value) setProyecto("");
            }}
            aria-label="Cliente"
          >
            <option value="">Todos los clientes</option>
            {demo.clientes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        )}
        {proyectos.length > 0 && (
          <select className={cn(sel, "max-w-full")} value={proyecto} onChange={(e) => setProyecto(e.target.value)} aria-label="Proyecto">
            <option value="">Todos los proyectos</option>
            {proyectos.map((p) => (
              <option key={p.id} value={p.id}>
                {p.codigo} · {p.nombre}
              </option>
            ))}
            <option value="ninguno">Sin proyecto</option>
          </select>
        )}
        {hayFiltros && (
          <button type="button" onClick={() => (setQ(""), setTipo(""), setMes(""), setEstado(""), setCliente(""), setProyecto(""))} className="inline-flex items-center gap-1 rounded-md px-2 text-sm font-medium text-slate-600 hover:bg-slate-100">
            <X className="h-4 w-4" aria-hidden /> Limpiar
          </button>
        )}
      </div>

      {/* Barra de la selección */}
      {elegidos.length > 0 && (
        <div className="sticky top-2 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-sotec-greenDeep bg-sotec-soft px-3 py-2 shadow-sm" role="region" aria-label="Selección" data-seleccion={elegidos.length}>
          <span className="text-sm font-medium text-slate-900">
            {elegidos.length} {elegidos.length === 1 ? "seleccionado" : "seleccionados"}
          </span>
          <div className="ml-auto flex flex-wrap gap-2">
            <button type="button" onClick={() => descargar(elegidos, "seleccion")} disabled={zip.generando} className="inline-flex h-9 items-center gap-1.5 rounded-md bg-sotec px-3 text-sm font-medium text-white hover:bg-black disabled:opacity-50" data-descargar-seleccion>
              <Download className="h-4 w-4" aria-hidden /> Descargar selección (ZIP)
            </button>
            {borrables(elegidos).length > 0 && (
              <button type="button" onClick={() => eliminar(elegidos)} className="inline-flex h-9 items-center gap-1.5 rounded-md border border-red-200 bg-white px-3 text-sm font-medium text-red-700 hover:bg-red-50">
                <Trash2 className="h-4 w-4" aria-hidden /> Eliminar {borrables(elegidos).length === 1 ? "borrador" : `${borrables(elegidos).length} borradores`}
              </button>
            )}
            <button type="button" onClick={() => setMarcados(new Set())} className="inline-flex h-9 items-center gap-1 rounded-md px-2 text-sm font-medium text-slate-600 hover:bg-white">
              <X className="h-4 w-4" aria-hidden /> Quitar selección
            </button>
          </div>
        </div>
      )}

      {(zip.fase.tipo !== "listo" || aviso) && (
        <div className="space-y-2">
          {aviso && (
            <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              {aviso}
            </p>
          )}
          <EstadoZip fase={zip.fase} />
          {zip.generando && (
            <button type="button" onClick={zip.cancelar} className="text-sm font-medium text-slate-600 underline">
              Cancelar
            </button>
          )}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        {lista.length > 0 && (
          // En el celular (tarjetas) no hay encabezado: «Seleccionar todo» va aparte
          <label className="flex items-center gap-2 border-b border-slate-100 px-4 py-2 text-sm text-slate-600 md:hidden">
            <input type="checkbox" checked={todosMarcados} onChange={marcarTodos} className="h-4 w-4 accent-[#3F7A12]" />
            Seleccionar los {lista.length}
          </label>
        )}
        {/* En tablet (768–1279 px) se ocultan Autor y Avance; el desplazamiento horizontal es el respaldo para que ninguna acción quede fuera */}
        <div className="md:overflow-x-auto">
        <table className="block w-full text-sm md:table">
          <thead className="hidden bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500 md:table-header-group">
            <tr>
              <th className="w-10 py-2 pl-4">
                <input ref={casillaTodos} type="checkbox" checked={todosMarcados} onChange={marcarTodos} aria-label={`Seleccionar los ${lista.length} documentos`} className="h-4 w-4 accent-[#3F7A12]" />
              </th>
              <th className="px-4 py-2">Documento</th>
              <th className="px-4 py-2">Cliente</th>
              <th className="hidden px-4 py-2 xl:table-cell">Autor</th>
              <th className="px-4 py-2" aria-sort={antiguos ? "ascending" : "descending"}>
                <button type="button" onClick={() => setAntiguos((x) => !x)} className="inline-flex items-center gap-1 uppercase tracking-wide hover:text-slate-800" title="Ordenar por fecha">
                  Fecha {antiguos ? <ArrowUp className="h-3 w-3" aria-hidden /> : <ArrowDown className="h-3 w-3" aria-hidden />}
                </button>
              </th>
              <th className="hidden px-4 py-2 xl:table-cell">Avance</th>
              <th className="px-4 py-2">Estado</th>
              <th className="px-4 py-2 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="block divide-y divide-slate-100 md:table-row-group">
            {pag.visibles.map((d) => {
              const pct = avance(d);
              const marcado = marcados.has(d.id);
              const editable = puedeEditarDoc(u, d);
              const accion = "inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900";
              return (
                <tr key={d.id} className={cn("relative block hover:bg-slate-50 md:table-row", marcado && "bg-sotec-soft/60")}>
                  <td className="absolute left-4 top-3.5 md:static md:table-cell md:w-10 md:py-3 md:pl-4">
                    <input type="checkbox" checked={marcado} onChange={() => marcar(d.id)} aria-label={`Seleccionar ${d.codigo}`} className="h-4 w-4 accent-[#3F7A12]" />
                  </td>
                  <td className="block pl-11 pr-4 pt-3 md:table-cell md:px-4 md:py-3">
                    <Link href={rutaDoc(d.id)} className="flex items-center gap-2 font-medium hover:underline">
                      <IconoDoc tipo={d.tipo} className="h-4 w-4 text-slate-500" />
                      <span className="font-mono">{d.codigo}</span>
                    </Link>
                    <p className="truncate text-xs text-slate-500 md:max-w-[14rem] xl:max-w-xs">{tituloDoc(d)}</p>
                    {codigoProyecto(d.proyectoId) && (
                      <Link href={`/app/proyectos/ver?id=${d.proyectoId}`} className="mt-0.5 inline-block rounded bg-slate-100 px-1.5 font-mono text-[10px] text-slate-600 hover:underline">
                        {codigoProyecto(d.proyectoId)}
                      </Link>
                    )}
                  </td>
                  <td className="block pl-11 pr-4 md:table-cell md:px-4">{clienteDoc(d)}</td>
                  <td className="block pl-11 pr-4 text-slate-600 md:hidden xl:table-cell xl:px-4">{autor(d.autorId)}</td>
                  <td className="inline-block pl-11 pr-4 text-slate-600 md:table-cell md:px-4">{fechaCorta(d.creado)}</td>
                  <td className="hidden px-4 xl:table-cell">
                    <div className="h-1.5 w-20 rounded bg-slate-200">
                      <div className={cn("h-1.5 rounded", pct === 100 ? "bg-emerald-500" : "bg-amber-400")} style={{ width: `${pct}%` }} />
                    </div>
                  </td>
                  <td className="inline-block px-4 md:table-cell md:py-3">
                    <EstadoBadge estado={d.estado} tipo={d.tipo} />
                  </td>
                  <td className="block px-4 pb-2 pl-9 md:table-cell md:py-2 md:pl-4">
                    <div className="flex items-center gap-0.5 md:justify-end">
                      <Link href={rutaDoc(d.id)} className={accion} title="Ver" aria-label={`Ver ${d.codigo}`}>
                        <Eye className="h-4 w-4" />
                      </Link>
                      {editable && (
                        <Link href={rutaNuevo(d.tipo, `id=${d.id}`)} className={accion} title="Editar" aria-label={`Editar ${d.codigo}`}>
                          <PenLine className="h-4 w-4" />
                        </Link>
                      )}
                      <button type="button" onClick={() => pdf(d)} className={accion} title={anexosDe(d).length ? `PDF con ${anexosDe(d).length} anexo(s)` : "PDF"} aria-label={`PDF de ${d.codigo}`}>
                        <Printer className="h-4 w-4" />
                      </button>
                      {editable && d.estado === "borrador" && (
                        <button type="button" onClick={() => eliminar([d])} className={cn(accion, "hover:bg-red-50 hover:text-red-700")} title="Eliminar borrador" aria-label={`Eliminar ${d.codigo}`}>
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
        {lista.length === 0 && (
          <div className="p-6 text-center text-sm text-slate-500">
            <p>No hay documentos con esos filtros.</p>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              {hayFiltros && (
                <button onClick={() => (setQ(""), setTipo(""), setMes(""), setEstado(""), setCliente(""), setProyecto(""))} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50">
                  Limpiar filtros
                </button>
              )}
              {puedeCrearTipo(u.rol, tipo || "reporte") && (
                <Link href={rutaNuevo(tipo || "reporte", proyecto && proyecto !== "ninguno" ? `proyecto=${proyecto}` : "")} className="rounded-lg bg-sotec px-3 py-1.5 font-medium text-white hover:bg-black">
                  {formatoDe(tipo || "reporte").nuevo} {formatoDe(tipo || "reporte").corto.toLowerCase()}
                </Link>
              )}
            </div>
          </div>
        )}
      </div>
      <Paginacion p={pag} nombre="documentos" />
      <p className="text-xs text-slate-500">
        {lista.length} de {demo.visibles.length} documentos visibles para tu perfil · {codigos}
      </p>
      {zip.escena}
    </div>
  );
}
