import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { cn } from '@/components/ui/cn'
import { formatNumero } from '@/lib/format'
import type { Agrupacion, PeriodoEstadisticas } from './api'
import { etiquetaCorta, etiquetaLarga, marcasEje } from './periodos'

const SERIES = [
  { campo: 'pedidos', label: 'Pedidos', color: 'bg-grafico-pedidos' },
  { campo: 'entregados', label: 'Entregados', color: 'bg-grafico-entregados' },
] as const

/** Ancho mínimo de cada período, aire a sus costados y cada cuántos se escribe la fecha, para que no se pisen. */
function densidad(cantidad: number) {
  if (cantidad <= 16) return { ancho: 44, aire: 'px-1.5', cada: 1 }
  if (cantidad <= 62) return { ancho: 24, aire: 'px-1', cada: 2 }
  return { ancho: 12, aire: 'px-px', cada: 4 }
}

/**
 * Pedidos y entregados por período, en el mismo eje. Con muchos períodos se desplaza de costado y
 * arranca en lo más reciente. El detalle de cada uno sale arriba al pasar el mouse, tocar o usar las flechas.
 */
export function GraficoPedidos({ datos, agrupar }: { datos: PeriodoEstadisticas[]; agrupar: Agrupacion }) {
  const [indice, setIndice] = useState<number | null>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const activo = indice === null ? undefined : datos[indice]
  const marcas = marcasEje(Math.max(0, ...datos.flatMap((periodo) => [periodo.pedidos, periodo.entregados])))
  const tope = marcas[marcas.length - 1]
  const { ancho, aire, cada } = densidad(datos.length)

  useLayoutEffect(() => {
    if (scroll.current) scroll.current.scrollLeft = scroll.current.scrollWidth
  }, [datos])

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const ultimo = datos.length - 1
    const destino = {
      ArrowLeft: Math.max(0, (indice ?? ultimo + 1) - 1),
      ArrowRight: Math.min(ultimo, (indice ?? ultimo - 1) + 1),
      Home: 0,
      End: ultimo,
    }[event.key]
    if (destino === undefined) return
    event.preventDefault()
    setIndice(destino)
    scroll.current?.querySelectorAll('[data-periodo]')[destino]?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }

  return (
    <div>
      <div className="mb-4 flex min-h-12 flex-wrap items-center justify-between gap-x-6 gap-y-1 text-sm" aria-live="polite">
        <ul className="flex gap-5">
          {SERIES.map(({ campo, label, color }) => (
            <li key={campo} className="flex items-center gap-2 text-gris">
              <span className={cn('size-3 rounded-sm', color)} aria-hidden="true" />
              {label}
              {activo && <strong className="tabular text-base text-tinta">{formatNumero(activo[campo])}</strong>}
            </li>
          ))}
        </ul>
        <p className={activo ? 'font-semibold text-tinta' : 'text-gris'}>
          {activo ? etiquetaLarga(activo, agrupar) : 'Pasá por una barra o tocala para ver el detalle.'}
        </p>
      </div>

      <div className="flex">
        <div className="tabular relative mr-2 h-56 shrink-0 text-right text-[11px] text-gris sm:h-64" aria-hidden="true">
          {/* Reserva el ancho del número más largo: las marcas van posicionadas. */}
          <span className="invisible">{formatNumero(tope)}</span>
          {marcas.map((marca) => (
            <span key={marca} className="absolute right-0 translate-y-1/2 leading-none" style={{ bottom: `${(marca / tope) * 100}%` }}>
              {formatNumero(marca)}
            </span>
          ))}
        </div>

        <div
          ref={scroll}
          role="group"
          tabIndex={0}
          aria-label="Gráfico de pedidos y entregados. Usá las flechas para recorrer las fechas; el detalle completo está en la tabla."
          onKeyDown={onKeyDown}
          onBlur={() => setIndice(null)}
          onPointerLeave={(event) => event.pointerType === 'mouse' && setIndice(null)}
          // El eje de arriba queda justo en el borde: el padding evita que se recorte, y abajo deja lugar a la barra de desplazamiento.
          className="-mt-2 min-w-0 flex-1 overflow-x-auto rounded-lg pt-2 pb-2"
        >
          <div style={{ minWidth: datos.length * ancho }}>
            <div className="relative h-56 sm:h-64">
              {marcas.map((marca) => (
                <div key={marca} className={cn('absolute inset-x-0 h-px', marca ? 'bg-linea/70' : 'bg-gris/50')} style={{ bottom: `${(marca / tope) * 100}%` }} />
              ))}
              <div className="absolute inset-0 flex">
                {datos.map((periodo, index) => (
                  <div
                    key={periodo.desde}
                    data-periodo={periodo.desde}
                    onPointerEnter={() => setIndice(index)}
                    onPointerDown={() => setIndice(index)}
                    className={cn('flex h-full min-w-0 flex-1 items-end justify-center gap-0.5 rounded-t-md', aire, index === indice && 'bg-celeste-50')}
                  >
                    {SERIES.map(({ campo, color }) => (
                      <div key={campo} className={cn('max-w-6 flex-1 rounded-t', color)} style={{ height: `${(periodo[campo] / tope) * 100}%` }} />
                    ))}
                  </div>
                ))}
              </div>
            </div>
            <div className="tabular flex h-6 items-end text-[11px] text-gris" aria-hidden="true">
              {datos.map((periodo, index) => (
                <div key={periodo.desde} className="flex min-w-0 flex-1 justify-center whitespace-nowrap">
                  {/* Contando desde el final: la fecha más reciente siempre lleva etiqueta. */}
                  {(datos.length - 1 - index) % cada === 0 && <span>{etiquetaCorta(periodo, agrupar)}</span>}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
