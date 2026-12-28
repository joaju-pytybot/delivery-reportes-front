import { useState } from 'react'
import { Button, ButtonLink } from '@/components/ui/Button'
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

type FiltroEstado = 'activos' | 'pendientes' | 'archivados' | 'todos'

const estados: Record<FiltroEstado, { label: string; filtro: CatalogoFiltros }> = {
  activos: { label: 'En venta', filtro: { activo: true, pendiente: false } },
  pendientes: { label: 'Esperando precio', filtro: { activo: true, pendiente: true } },
  archivados: { label: 'Archivados', filtro: { activo: false } },
  todos: { label: 'Todos', filtro: {} },
}

const BASE = '/admin/catalogo'

/** CU-19/20/21 (ADMIN): catálogo general con los tres precios, el stock y lo archivado. */
export function CatalogoAdminPage() {
  const [busqueda, setBusqueda] = useState('')
  const [filtro, setFiltro] = useState<FiltroEstado>('activos')
  const [creador, setCreador] = useState('')
  const [pagina, setPagina] = useState(1)
  const q = useDebounced(busqueda.trim())
  const query = useCatalogo({ q: q || undefined, proveedorId: creador || undefined, ...estados[filtro].filtro, pagina, limite: 20 })
  // Lo que cargaron los proveedores no se vende hasta que un admin le pone precio (CU-32).
  const pendientes = useCatalogo({ ...estados.pendientes.filtro, limite: 1 }).data?.total ?? 0
  const filtrando = Boolean(q || creador) || filtro !== 'activos'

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

      {pendientes > 0 && filtro !== 'pendientes' && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-naranja-50 px-4 py-3 text-sm text-naranja-700">
          <p>
            {pendientes === 1 ? 'Hay 1 producto de un proveedor esperando' : `Hay ${pendientes} productos de proveedores esperando`} tu precio para salir a la venta.
          </p>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setFiltro('pendientes')
              setBusqueda('')
              setCreador('')
              setPagina(1)
            }}
          >
            Ver y poner precio
          </Button>
        </div>
      )}

      <Card className="mb-5 p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_200px_200px]">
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
          title={filtrando ? 'Ningún producto coincide' : 'Todavía no hay productos en el catálogo'}
          description={filtrando ? undefined : 'Cargá los productos de la empresa con sus precios y su stock para que los vendedores puedan venderlos.'}
          action={!filtrando ? <ButtonLink to={`${BASE}/nuevo`}>Cargar producto</ButtonLink> : undefined}
        />
      ) : (
        <>
          <TablaProductos productos={query.data.datos} basePath={BASE} />
          <Pagination pagina={query.data.pagina} limite={query.data.limite} total={query.data.total} onChange={setPagina} />
        </>
      )}
    </>
  )
}
