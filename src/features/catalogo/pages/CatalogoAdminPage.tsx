import { useState } from 'react'
import { Link } from 'react-router'
import { ButtonLink } from '@/components/ui/Button'
import { Badge, Card, EmptyState, ErrorState, PageHeader } from '@/components/ui/Card'
import { cn } from '@/components/ui/cn'
import { Field, Input, Select } from '@/components/ui/Field'
import { Icon } from '@/components/ui/Icon'
import { Pagination } from '@/components/ui/Pagination'
import { PageLoader } from '@/components/ui/Spinner'
import { getErrorMessage } from '@/lib/api/client'
import { formatNumero } from '@/lib/format'
import { useDebounced } from '@/lib/useDebounced'
import { useCatalogo } from '../api'
import { FotoPortada } from '../components/FotoPortada'
import { formatPrecio } from '../form'
import type { ProductoGeneral } from '../types'

type FiltroActivo = 'activos' | 'archivados' | 'todos'

const BASE = '/admin/catalogo'

/** CU-19/20/21 (ADMIN): catálogo general con los tres precios, el stock y lo archivado. */
export function CatalogoAdminPage() {
  const [busqueda, setBusqueda] = useState('')
  const [filtro, setFiltro] = useState<FiltroActivo>('activos')
  const [pagina, setPagina] = useState(1)
  const q = useDebounced(busqueda.trim())
  const query = useCatalogo({ q: q || undefined, activo: filtro === 'todos' ? undefined : filtro === 'activos', pagina, limite: 20 })

  return (
    <>
      <PageHeader
        title="Catálogo"
        description="Productos de la empresa que cualquier vendedor puede vender, con su stock."
        actions={
          <ButtonLink to={`${BASE}/nuevo`}>
            <Icon name="plus" className="size-4" /> Nuevo producto
          </ButtonLink>
        }
      />

      <Card className="mb-5 p-4">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_200px]">
          <Field label="Buscar">
            {(a11y) => (
              <Input
                {...a11y}
                type="search"
                placeholder="Nombre del producto"
                value={busqueda}
                onChange={(event) => {
                  setBusqueda(event.target.value)
                  setPagina(1)
                }}
              />
            )}
          </Field>
          <Field label="Mostrar">
            {(a11y) => (
              <Select
                {...a11y}
                value={filtro}
                onChange={(event) => {
                  setFiltro(event.target.value as FiltroActivo)
                  setPagina(1)
                }}
              >
                <option value="activos">En venta</option>
                <option value="archivados">Archivados</option>
                <option value="todos">Todos</option>
              </Select>
            )}
          </Field>
        </div>
      </Card>

      {query.isPending ? (
        <PageLoader />
      ) : query.isError ? (
        <ErrorState message={getErrorMessage(query.error)} onRetry={() => query.refetch()} />
      ) : query.data.total === 0 ? (
        <EmptyState
          title={q || filtro !== 'activos' ? 'Ningún producto coincide' : 'Todavía no hay productos en el catálogo'}
          description={q || filtro !== 'activos' ? undefined : 'Cargá los productos de la empresa con sus precios y su stock para que los vendedores puedan venderlos.'}
          action={!q && filtro === 'activos' ? <ButtonLink to={`${BASE}/nuevo`}>Cargar producto</ButtonLink> : undefined}
        />
      ) : (
        <>
          <ul className="space-y-3 md:hidden">
            {query.data.datos.map((producto) => (
              <li key={producto._id}>
                <Link to={`${BASE}/${producto._id}`} className="block rounded-2xl focus-visible:outline-offset-4">
                  <Card className={cn('flex gap-3 p-3 transition-colors active:bg-celeste-50', !producto.activo && 'opacity-75')}>
                    <FotoPortada producto={producto} className="size-16" />
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="flex items-start justify-between gap-2 font-bold text-tinta">
                        <span className="truncate">{producto.nombre}</span>
                        <EstadoProducto producto={producto} />
                      </p>
                      <p className="tabular text-xs text-gris">
                        Compra {formatPrecio(producto.precioCompra)} · Vendedor {formatPrecio(producto.precioProveedor)} · Sugerido {formatPrecio(producto.precioSugerido)}
                      </p>
                      <Stock producto={producto} />
                    </div>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>

          <Card className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead className="border-b border-linea text-left text-xs font-semibold tracking-wide text-gris uppercase">
                <tr>
                  <th scope="col" className="px-4 py-3">
                    <span className="sr-only">Foto</span>
                  </th>
                  <th scope="col" className="px-4 py-3">Producto</th>
                  <th scope="col" className="px-4 py-3 text-right">Compra</th>
                  <th scope="col" className="px-4 py-3 text-right">A vendedores</th>
                  <th scope="col" className="px-4 py-3 text-right">Sugerido</th>
                  <th scope="col" className="px-4 py-3 text-right">Stock</th>
                  <th scope="col" className="px-4 py-3">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-linea">
                {query.data.datos.map((producto) => (
                  <tr key={producto._id} className={cn('group relative hover:bg-celeste-50/60', !producto.activo && 'opacity-75')}>
                    <td className="px-4 py-2">
                      <FotoPortada producto={producto} className="size-11" />
                    </td>
                    <td className="max-w-64 px-4 py-3">
                      <Link to={`${BASE}/${producto._id}`} className="block truncate font-semibold text-tinta after:absolute after:inset-0 group-hover:text-azul">
                        {producto.nombre}
                      </Link>
                      <p className="text-xs text-gris">{variantesTexto(producto)}</p>
                    </td>
                    <td className="tabular px-4 py-3 text-right whitespace-nowrap">{formatPrecio(producto.precioCompra)}</td>
                    <td className="tabular px-4 py-3 text-right whitespace-nowrap">{formatPrecio(producto.precioProveedor)}</td>
                    <td className="tabular px-4 py-3 text-right whitespace-nowrap">{formatPrecio(producto.precioSugerido)}</td>
                    <td className={cn('tabular px-4 py-3 text-right font-semibold whitespace-nowrap', producto.stockTotal === 0 && 'text-peligro')}>
                      {formatNumero(producto.stockTotal)}
                    </td>
                    <td className="px-4 py-3">
                      <EstadoProducto producto={producto} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <Pagination pagina={query.data.pagina} limite={query.data.limite} total={query.data.total} onChange={setPagina} />
        </>
      )}
    </>
  )
}

function variantesTexto(producto: ProductoGeneral) {
  const activas = producto.variantes.filter((variante) => variante.activo).length
  if (producto.variantes.length <= 1) return 'Sin variantes'
  return activas === 1 ? '1 variante' : `${activas} variantes`
}

function Stock({ producto }: { producto: ProductoGeneral }) {
  return (
    <p className={cn('tabular text-xs font-semibold', producto.stockTotal === 0 ? 'text-peligro' : 'text-tinta')}>
      {producto.stockTotal === 0 ? 'Sin stock' : `${formatNumero(producto.stockTotal)} en stock`} · {variantesTexto(producto)}
    </p>
  )
}

function EstadoProducto({ producto }: { producto: ProductoGeneral }) {
  return producto.activo ? (
    <Badge className="shrink-0 bg-exito-50 text-exito">En venta</Badge>
  ) : (
    <Badge className="shrink-0 bg-apagado-50 text-apagado">Archivado</Badge>
  )
}
