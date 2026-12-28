import { useState } from 'react'
import { ButtonLink } from '@/components/ui/Button'
import { Card, EmptyState, ErrorState, PageHeader } from '@/components/ui/Card'
import { Field, Input } from '@/components/ui/Field'
import { Icon } from '@/components/ui/Icon'
import { Pagination } from '@/components/ui/Pagination'
import { PageLoader } from '@/components/ui/Spinner'
import { getErrorMessage } from '@/lib/api/client'
import { useDebounced } from '@/lib/useDebounced'
import { useCatalogo } from '../api'
import { TablaProductos } from '../components/TablaProductos'

const BASE = '/mis-productos'

/** CU-32: lo que cargó el proveedor, en cualquier estado. A la venta sale cuando el admin le pone precio. */
export function MisProductosPage() {
  const [busqueda, setBusqueda] = useState('')
  const [pagina, setPagina] = useState(1)
  const q = useDebounced(busqueda.trim())
  const query = useCatalogo({ mios: true, q: q || undefined, pagina, limite: 20 })
  const nuevo = (
    <ButtonLink to={`${BASE}/nuevo`}>
      <Icon name="plus" className="size-4" /> Nuevo producto
    </ButtonLink>
  )

  return (
    <>
      <PageHeader title="Mis productos" description="Los que cargaste en el catálogo. Salen a la venta cuando la empresa les pone el precio a vendedores." actions={nuevo} />

      <Card className="mb-5 p-4">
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
      </Card>

      {query.isPending ? (
        <PageLoader />
      ) : query.isError ? (
        <ErrorState message={getErrorMessage(query.error)} onRetry={() => query.refetch()} />
      ) : query.data.total === 0 ? (
        <EmptyState title={q ? 'Ningún producto coincide' : 'Todavía no cargaste productos'} description={q ? undefined : 'Cargá el primero con tu precio y su stock.'} />
      ) : (
        <>
          <TablaProductos productos={query.data.datos} basePath={BASE} propio />
          <Pagination pagina={query.data.pagina} limite={query.data.limite} total={query.data.total} onChange={setPagina} />
        </>
      )}
    </>
  )
}
