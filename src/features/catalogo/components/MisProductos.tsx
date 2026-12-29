import { useState } from 'react'
import { Card, EmptyState, ErrorState } from '@/components/ui/Card'
import { Field, Input } from '@/components/ui/Field'
import { Pagination } from '@/components/ui/Pagination'
import { PageLoader } from '@/components/ui/Spinner'
import { getErrorMessage } from '@/lib/api/client'
import { useDebounced } from '@/lib/useDebounced'
import { useCatalogo } from '../api'
import { BASE_PROPIOS } from '../rutas'
import { TablaProductos } from './TablaProductos'

/** CU-32, pestaña del catálogo: lo que cargó el proveedor, en cualquier estado. A la venta sale cuando el admin le pone precio. */
export function MisProductos() {
  const [busqueda, setBusqueda] = useState('')
  const [pagina, setPagina] = useState(1)
  const q = useDebounced(busqueda.trim())
  const query = useCatalogo({ mios: true, q: q || undefined, pagina, limite: 20 })

  return (
    <>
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
          <TablaProductos productos={query.data.datos} basePath={BASE_PROPIOS} propio />
          <Pagination pagina={query.data.pagina} limite={query.data.limite} total={query.data.total} onChange={setPagina} />
        </>
      )}
    </>
  )
}
