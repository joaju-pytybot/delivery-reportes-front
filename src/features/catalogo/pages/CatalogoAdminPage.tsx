import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { ButtonLink } from '@/components/ui/Button'
import { cn } from '@/components/ui/cn'
import { Card, EmptyState, ErrorState, PageHeader } from '@/components/ui/Card'
import { Field, Input, Select } from '@/components/ui/Field'
import { Icon } from '@/components/ui/Icon'
import { Pagination } from '@/components/ui/Pagination'
import { PageLoader } from '@/components/ui/Spinner'
import { getErrorMessage } from '@/lib/api/client'
import { useDebounced } from '@/lib/useDebounced'
import { useCatalogo } from '../api'
import { FiltroCreador } from '../components/FiltroCreador'
import { TablaProductos } from '../components/TablaProductos'
import type { CatalogoFiltros } from '../types'

type FiltroEstado = 'activos' | 'archivados' | 'todos'

const estados: Record<FiltroEstado, { label: string; filtro: CatalogoFiltros }> = {
  activos: { label: 'En venta', filtro: { activo: true } },
  archivados: { label: 'Archivados', filtro: { activo: false } },
  todos: { label: 'Todos', filtro: {} },
}

interface Props {
  basePath: string
  /** Lo administra un proveedor (CU-32): la API le devuelve solo los suyos. */
  propio?: boolean
}

/** CU-19/20/21 (ADMIN) y CU-32 (PROVEEDOR): los productos que administra, con los tres precios, el stock y lo archivado. */
export function CatalogoAdminPage({ basePath, propio = false }: Props) {
  const [busqueda, setBusqueda] = useState('')
  const [filtro, setFiltro] = useState<FiltroEstado>('activos')
  // Se puede llegar con el proveedor ya elegido, desde su detalle.
  const [params] = useSearchParams()
  const [creador, setCreador] = useState(() => (propio ? '' : (params.get('proveedorId') ?? '')))
  const [pagina, setPagina] = useState(1)
  const q = useDebounced(busqueda.trim())
  const query = useCatalogo({ q: q || undefined, proveedorId: creador || undefined, ...estados[filtro].filtro, pagina, limite: 20 })
  const filtrando = Boolean(q || creador) || filtro !== 'activos'

  return (
    <>
      <PageHeader
        title={propio ? 'Mis productos' : 'Catálogo'}
        description={
          propio
            ? 'Los que cargaste para que los vendan los vendedores de la plataforma. El precio lo ponés vos.'
            : 'Productos de la empresa y de los proveedores que cualquier vendedor puede vender, con su stock.'
        }
        actions={
          <ButtonLink to={`${basePath}/nuevo`}>
            <Icon name="plus" className="size-4" /> Nuevo producto
          </ButtonLink>
        }
      />

      <Card className="mb-5 p-4">
        <div className={cn('grid gap-3', propio ? 'sm:grid-cols-[minmax(0,1fr)_200px]' : 'sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_200px_200px]')}>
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
          {!propio && (
            <FiltroCreador
              value={creador}
              onChange={(value) => {
                setCreador(value)
                setPagina(1)
              }}
            />
          )}
          <Field label="Mostrar">
            {(a11y) => (
              <Select
                {...a11y}
                value={filtro}
                onChange={(event) => {
                  setFiltro(event.target.value as FiltroEstado)
                  setPagina(1)
                }}
              >
                {Object.entries(estados).map(([value, { label }]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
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
          title={filtrando ? 'Ningún producto coincide' : propio ? 'Todavía no cargaste productos' : 'Todavía no hay productos en el catálogo'}
          description={filtrando ? undefined : propio ? 'Cargá el primero con tu precio y su stock: sale a la venta en el momento.' : 'Cargá los productos de la empresa con sus precios y su stock para que los vendedores puedan venderlos.'}
          action={!filtrando ? <ButtonLink to={`${basePath}/nuevo`}>Cargar producto</ButtonLink> : undefined}
        />
      ) : (
        <>
          <TablaProductos productos={query.data.datos} basePath={basePath} propio={propio} />
          <Pagination pagina={query.data.pagina} limite={query.data.limite} total={query.data.total} onChange={setPagina} />
        </>
      )}
    </>
  )
}
