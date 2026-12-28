import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { cn } from '@/components/ui/cn'
import { Dialog } from '@/components/ui/Dialog'
import { Field, Input } from '@/components/ui/Field'
import { Icon } from '@/components/ui/Icon'
import { Spinner } from '@/components/ui/Spinner'
import { useCatalogo, useProductoGeneral } from '@/features/catalogo/api'
import { FotoPortada } from '@/features/catalogo/components/FotoPortada'
import { FotoVariante } from '@/features/catalogo/components/FotoVariante'
import { creadorDe, esperaPrecio, formatPrecio } from '@/features/catalogo/form'
import { algunaConFoto } from '@/features/catalogo/fotos'
import { VARIANTE_UNICA, type ProductoGeneral, type Variante } from '@/features/catalogo/types'
import { getErrorMessage } from '@/lib/api/client'
import { formatNumero } from '@/lib/format'
import { useDebounced } from '@/lib/useDebounced'

interface Props {
  /** Abre directo en ese producto (botón "Vender" del catálogo). */
  productoInicialId?: string
  /** "Tu costo" para el vendedor; el admin ve el precio a vendedores con otra etiqueta. */
  etiquetaCosto?: string
  onElegir: (producto: ProductoGeneral, variante: Variante, cantidad: number) => void
  onClose: () => void
}

/** CU-22: elegir un producto del catálogo general, su variante y cuántas unidades. */
export function CatalogoPicker({ productoInicialId, etiquetaCosto = 'Tu costo', onElegir, onClose }: Props) {
  const [productoId, setProductoId] = useState(productoInicialId ?? '')
  return productoId ? (
    <ElegirVariante productoId={productoId} etiquetaCosto={etiquetaCosto} onVolver={productoInicialId ? undefined : () => setProductoId('')} onElegir={onElegir} onClose={onClose} />
  ) : (
    <ElegirProducto etiquetaCosto={etiquetaCosto} onElegir={(producto) => setProductoId(producto._id)} onClose={onClose} />
  )
}

function ElegirProducto({ etiquetaCosto, onElegir, onClose }: { etiquetaCosto: string; onElegir: (producto: ProductoGeneral) => void; onClose: () => void }) {
  const [busqueda, setBusqueda] = useState('')
  const q = useDebounced(busqueda.trim(), 250)
  const query = useCatalogo({ q: q || undefined, activo: true, pendiente: false, limite: 20 })

  return (
    <Dialog
      open
      title="Agregar del catálogo"
      description="Productos de la empresa. El precio de venta arranca en el sugerido y lo podés cambiar."
      onClose={onClose}
      footer={
        <Button variant="secondary" onClick={onClose}>
          Volver
        </Button>
      }
    >
      <div className="space-y-3">
        <Field label="Buscar">
          {(a11y) => <Input {...a11y} type="search" placeholder="Nombre del producto" autoFocus value={busqueda} onChange={(event) => setBusqueda(event.target.value)} />}
        </Field>
        {query.isPending ? (
          <div className="grid place-items-center py-6">
            <Spinner />
          </div>
        ) : query.isError ? (
          <p className="text-sm text-peligro">{getErrorMessage(query.error)}</p>
        ) : query.data.datos.length === 0 ? (
          <p className="py-4 text-center text-sm text-gris">{q ? 'Ningún producto coincide.' : 'El catálogo todavía no tiene productos.'}</p>
        ) : (
          <ul className="divide-y divide-linea" aria-label="Productos del catálogo">
            {query.data.datos.map((producto) => {
              const agotado = producto.stockTotal === 0
              return (
                <li key={producto._id}>
                  <button
                    type="button"
                    disabled={agotado}
                    onClick={() => onElegir(producto)}
                    className="flex w-full items-center gap-3 rounded-lg px-1 py-2.5 text-left hover:bg-crema disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-transparent"
                  >
                    <FotoPortada producto={producto} className="size-12" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{producto.nombre}</span>
                      <span className="tabular block text-xs text-gris">
                        {etiquetaCosto} {formatPrecio(producto.precioProveedor)} · Sugerido {formatPrecio(producto.precioSugerido)}
                      </span>
                      <span className="block truncate text-xs text-gris">Cargado por {creadorDe(producto)}</span>
                    </span>
                    <span className={cn('tabular shrink-0 text-xs font-semibold', agotado ? 'text-peligro' : 'text-gris')}>
                      {agotado ? 'Sin stock' : `${formatNumero(producto.stockTotal)} en stock`}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </Dialog>
  )
}

function ElegirVariante({
  productoId,
  etiquetaCosto,
  onVolver,
  onElegir,
  onClose,
}: {
  productoId: string
  etiquetaCosto: string
  onVolver?: () => void
  onElegir: Props['onElegir']
  onClose: () => void
}) {
  const query = useProductoGeneral(productoId)
  const producto = query.data
  const sinPrecio = producto !== undefined && esperaPrecio(producto)
  const disponibles = (sinPrecio ? [] : producto?.variantes)?.filter((variante) => variante.activo && variante.stock > 0) ?? []
  const [varianteId, setVarianteId] = useState('')
  const [cantidad, setCantidad] = useState('1')
  // Si hay una sola variante con stock (p. ej. "Único"), queda elegida.
  const elegida = producto?.variantes.find((variante) => variante._id === varianteId) ?? (disponibles.length === 1 ? disponibles[0] : undefined)
  const unidades = Number(cantidad)
  const errorCantidad = !elegida
    ? null
    : !Number.isInteger(unidades) || unidades < 1
      ? 'Ingresá una cantidad'
      : unidades > elegida.stock
        ? `Quedan ${formatNumero(elegida.stock)}`
        : null
  const soloUnica = producto?.variantes.length === 1 && producto.variantes[0].nombre === VARIANTE_UNICA

  return (
    <Dialog
      open
      title={producto ? `Agregar ${producto.nombre}` : 'Agregar del catálogo'}
      description={producto ? `${etiquetaCosto} ${formatPrecio(producto.precioProveedor)} · Precio sugerido ${formatPrecio(producto.precioSugerido)} · Cargado por ${creadorDe(producto)}` : undefined}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onVolver ?? onClose}>
            {onVolver ? (
              <>
                <Icon name="back" className="size-4" /> Otro producto
              </>
            ) : (
              'Volver'
            )}
          </Button>
          <Button disabled={!producto || sinPrecio || !elegida || Boolean(errorCantidad)} onClick={() => producto && elegida && onElegir(producto, elegida, unidades)}>
            Agregar al pedido
          </Button>
        </>
      }
    >
      {query.isPending ? (
        <div className="grid place-items-center py-6">
          <Spinner />
        </div>
      ) : query.isError || !producto ? (
        <p className="text-sm text-peligro">{query.isError ? getErrorMessage(query.error) : 'Producto no encontrado.'}</p>
      ) : (
        <div className="space-y-4">
          {disponibles.length === 0 && <p className="rounded-xl bg-peligro-50 px-3 py-2 text-sm text-peligro">{sinPrecio ? 'Este producto todavía no está a la venta.' : 'Este producto no tiene stock.'}</p>}
          {!soloUnica && (
            <fieldset>
              <legend className="mb-2 text-sm font-semibold text-tinta">Variante</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {producto.variantes
                  .filter((variante) => variante.activo)
                  .map((variante) => {
                    const agotada = variante.stock === 0
                    return (
                      <label
                        key={variante._id}
                        className={cn(
                          'flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-linea px-3 py-2.5 text-sm has-checked:border-azul has-checked:bg-celeste-50',
                          agotada && 'cursor-not-allowed opacity-55',
                        )}
                      >
                        <span className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="variante"
                            className="size-4 accent-azul"
                            disabled={agotada}
                            checked={elegida?._id === variante._id}
                            onChange={() => setVarianteId(variante._id)}
                          />
                          {algunaConFoto(producto) && <FotoVariante variante={variante} className="size-11 rounded-lg" />}
                          <span className={cn('font-semibold', agotada && 'line-through')}>{variante.nombre}</span>
                        </span>
                        <span className="tabular text-xs text-gris">{agotada ? 'agotada' : `${formatNumero(variante.stock)} disp.`}</span>
                      </label>
                    )
                  })}
              </div>
            </fieldset>
          )}
          {elegida && (
            <Field
              label="Cantidad"
              hint={soloUnica ? `${formatNumero(elegida.stock)} disponibles` : undefined}
              error={errorCantidad ?? undefined}
              className="max-w-40"
            >
              {(a11y) => (
                <Input {...a11y} type="number" inputMode="numeric" min={1} max={elegida.stock} step={1} className="tabular" value={cantidad} onChange={(event) => setCantidad(event.target.value)} />
              )}
            </Field>
          )}
        </div>
      )}
    </Dialog>
  )
}
