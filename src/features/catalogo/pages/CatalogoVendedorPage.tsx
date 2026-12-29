import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { ButtonLink } from '@/components/ui/Button'
import { Badge, Card, EmptyState, ErrorState, PageHeader } from '@/components/ui/Card'
import { Icon } from '@/components/ui/Icon'
import { cn } from '@/components/ui/cn'
import { Field, Input } from '@/components/ui/Field'
import { Pagination } from '@/components/ui/Pagination'
import { PageLoader } from '@/components/ui/Spinner'
import { Tabs } from '@/components/ui/Tabs'
import { useUsuario } from '@/features/auth/useAuth'
import { esProveedor } from '@/features/usuarios/types'
import { getErrorMessage } from '@/lib/api/client'
import { formatNumero } from '@/lib/format'
import { useDebounced } from '@/lib/useDebounced'
import { useCatalogo } from '../api'
import { FiltroCreador } from '../components/FiltroCreador'
import { FotoPortada } from '../components/FotoPortada'
import { MisProductos } from '../components/MisProductos'
import { creadorDe, formatPrecio } from '../form'
import { BASE_PROPIOS } from '../rutas'
import { VARIANTE_UNICA, type ProductoGeneral } from '../types'

/** CU-21: el vendedor ve qué puede vender, a qué costo y con cuánto stock (nunca el precio de compra). El proveedor suma una pestaña con los suyos (CU-32). */
export function CatalogoVendedorPage() {
  const proveedor = esProveedor(useUsuario())
  const [params, setParams] = useSearchParams()
  const mios = proveedor && params.get('ver') === 'mios'

  return (
    <>
      <PageHeader
        title="Catálogo"
        description={
          mios
            ? 'Los que cargaste vos. Salen a la venta cuando la empresa les pone el precio a vendedores.'
            : 'Productos de la empresa que podés vender. Tu costo es lo que le pagás a la empresa; el precio al cliente lo ponés vos.'
        }
        actions={
          proveedor && (
            <ButtonLink to={`${BASE_PROPIOS}/nuevo`}>
              <Icon name="plus" className="size-4" /> Nuevo producto
            </ButtonLink>
          )
        }
      />
      {proveedor && (
        <div className="mb-5 sm:max-w-sm">
          <Tabs
            label="Productos del catálogo"
            value={mios ? 'mios' : 'venta'}
            onChange={(value) => setParams(value === 'mios' ? { ver: 'mios' } : {}, { replace: true })}
            items={[
              { value: 'venta', label: 'En venta' },
              { value: 'mios', label: 'Mis productos' },
            ]}
          />
        </div>
      )}
      {mios ? <MisProductos /> : <EnVenta />}
    </>
  )
}

function EnVenta() {
  const [busqueda, setBusqueda] = useState('')
  const [creador, setCreador] = useState('')
  const [pagina, setPagina] = useState(1)
  const q = useDebounced(busqueda.trim())
  const query = useCatalogo({ q: q || undefined, proveedorId: creador || undefined, pagina, limite: 24 })

  return (
    <>
      <Card className="mb-5 grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_220px]">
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
        <FiltroCreador
          value={creador}
          onChange={(value) => {
            setCreador(value)
            setPagina(1)
          }}
        />
      </Card>

      {query.isPending ? (
        <PageLoader />
      ) : query.isError ? (
        <ErrorState message={getErrorMessage(query.error)} onRetry={() => query.refetch()} />
      ) : query.data.total === 0 ? (
        <EmptyState
          title={q || creador ? 'Ningún producto coincide' : 'Todavía no hay productos en el catálogo'}
          description={q || creador ? undefined : 'Cuando la empresa cargue productos, los vas a ver acá.'}
        />
      ) : (
        <>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {query.data.datos.map((producto) => (
              <li key={producto._id}>
                <TarjetaProducto producto={producto} />
              </li>
            ))}
          </ul>
          <Pagination pagina={query.data.pagina} limite={query.data.limite} total={query.data.total} onChange={setPagina} />
        </>
      )}
    </>
  )
}

function TarjetaProducto({ producto }: { producto: ProductoGeneral }) {
  const soloUnica = producto.variantes.length === 1 && producto.variantes[0].nombre === VARIANTE_UNICA
  const agotado = producto.stockTotal === 0
  return (
    <Card className="group relative flex h-full flex-col overflow-hidden transition-colors hover:border-celeste">
      <FotoPortada producto={producto} className={cn('aspect-4/3 w-full rounded-none', agotado && 'opacity-60 grayscale')} />
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="space-y-1">
          <h2 className="flex items-start justify-between gap-2 font-bold text-tinta">
            <Link to={`/catalogo/${producto._id}`} className="after:absolute after:inset-0 group-hover:text-azul">
              {producto.nombre}
            </Link>
            {agotado && <Badge className="shrink-0 bg-peligro-50 text-peligro">Sin stock</Badge>}
          </h2>
          <p className="text-xs text-gris">Cargado por {creadorDe(producto)}</p>
          {producto.descripcion && <p className="line-clamp-2 text-sm text-gris">{producto.descripcion}</p>}
        </div>
        <dl className="tabular grid grid-cols-2 gap-2 rounded-xl bg-crema/60 px-3 py-2 text-sm">
          <div>
            <dt className="text-xs text-gris">Tu costo</dt>
            <dd className="font-bold text-tinta">{formatPrecio(producto.precioProveedor)}</dd>
          </div>
          <div>
            <dt className="text-xs text-gris">Precio sugerido</dt>
            <dd className="font-bold text-cafe">{formatPrecio(producto.precioSugerido)}</dd>
          </div>
        </dl>
        {!agotado && (
          // Por encima del enlace de la tarjeta (after:absolute) para que sea su propio destino.
          <ButtonLink to={`/pedidos/nuevo?catalogo=${producto._id}`} size="sm" variant="secondary" className="relative z-10 self-start">
            <Icon name="plus" className="size-4" /> Vender<span className="sr-only"> {producto.nombre}</span>
          </ButtonLink>
        )}
        {soloUnica ? (
          !agotado && <p className="tabular text-xs text-gris">{formatNumero(producto.stockTotal)} {producto.stockTotal === 1 ? 'disponible' : 'disponibles'}</p>
        ) : (
          <ul className="mt-auto flex flex-wrap gap-1.5" aria-label="Variantes">
            {producto.variantes.map((variante) => (
              <li
                key={variante._id}
                className={cn(
                  'tabular rounded-full px-2.5 py-1 text-xs font-semibold',
                  variante.stock === 0 ? 'bg-crema text-gris line-through decoration-gris/50' : 'bg-celeste-50 text-azul',
                )}
              >
                {variante.nombre} · {variante.stock === 0 ? 'agotada' : formatNumero(variante.stock)}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  )
}
