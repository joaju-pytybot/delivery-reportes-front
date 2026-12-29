import { useState } from 'react'
import { ButtonLink } from '@/components/ui/Button'
import { EmptyState, ErrorState, PageHeader } from '@/components/ui/Card'
import { ContadorEntregados } from '@/features/pedidos/components/ContadorEntregados'
import { Icon } from '@/components/ui/Icon'
import { Pagination } from '@/components/ui/Pagination'
import { PageLoader } from '@/components/ui/Spinner'
import { usePedidos } from '@/features/pedidos/api'
import { AsignarDeliveryDialog } from '@/features/pedidos/components/AsignarDeliveryDialog'
import { PedidoFiltrosBar } from '@/features/pedidos/components/PedidoFiltrosBar'
import type { Pedido } from '@/features/pedidos/types'
import { PedidosLista, type Seleccion } from '@/features/pedidos/components/PedidosLista'
import { SeleccionBar } from '@/features/pedidos/components/SeleccionBar'
import { useFiltrosURL } from '@/features/pedidos/useFiltrosURL'
import { useUsuariosPorRol } from '@/features/usuarios/api'
import { useZonas } from '@/features/zonas/api'
import { getErrorMessage } from '@/lib/api/client'
import { AvisoDuplicados } from './AvisoDuplicados'

/** El admin ve todos los pedidos, con filtros por vendedor y delivery. */
export function AdminPedidosPage() {
  const { filtros, setFiltros, limpiar, activos } = useFiltrosURL()
  const rangoInvalido = Boolean(filtros.desde && filtros.hasta && filtros.desde > filtros.hasta)
  const query = usePedidos(rangoInvalido ? { ...filtros, desde: undefined, hasta: undefined } : filtros)
  const vendedores = useUsuariosPorRol('VENDEDOR')
  const repartidores = useUsuariosPorRol('REPARTIDOR')
  const [asignando, setAsignando] = useState<Pedido | null>(null)
  // Pedidos elegidos para imprimir o, los entregados, marcar la rendición (CU-18); se conservan al cambiar de página o filtro.
  const [seleccionados, setSeleccionados] = useState<ReadonlyMap<string, Pedido>>(new Map())
  const seleccion: Seleccion = {
    ids: new Set(seleccionados.keys()),
    onToggle: (pedido) =>
      setSeleccionados((previos) => {
        const next = new Map(previos)
        if (next.has(pedido._id)) next.delete(pedido._id)
        else next.set(pedido._id, pedido)
        return next
      }),
    onToggleTodos: (pedidos, marcar) =>
      setSeleccionados((previos) => {
        const next = new Map(previos)
        for (const pedido of pedidos) {
          if (marcar) next.set(pedido._id, pedido)
          else next.delete(pedido._id)
        }
        return next
      }),
  }
  // Todas las zonas (también las inactivas, que pueden tener pedidos en curso).
  const zonas = useZonas({ limite: 100 })

  return (
    <>
      <PageHeader
        title="Pedidos"
        description="Todos los pedidos del sistema."
        actions={
          <div className="flex flex-wrap items-end gap-x-3 gap-y-4">
            <ContadorEntregados className="w-full sm:mr-3 sm:w-auto" />
            <ButtonLink to="/admin/estadisticas" variant="secondary">
              <Icon name="chart" className="size-4" /> Estadísticas
            </ButtonLink>
            <ButtonLink to="/admin/pedidos/nuevo">
              <Icon name="plus" className="size-4" /> Nuevo pedido
            </ButtonLink>
          </div>
        }
      />
      <AvisoDuplicados />
      <PedidoFiltrosBar
        filtros={filtros}
        onChange={setFiltros}
        onLimpiar={limpiar}
        activos={activos}
        vendedores={vendedores.data ?? []}
        repartidores={repartidores.data ?? []}
        zonas={zonas.data?.datos ?? []}
      />

      {query.isPending ? (
        <PageLoader />
      ) : query.isError ? (
        <ErrorState message={getErrorMessage(query.error)} onRetry={() => query.refetch()} />
      ) : query.data.total === 0 ? (
        <EmptyState title={activos ? 'Ningún pedido coincide con los filtros' : 'Todavía no hay pedidos'} />
      ) : (
        <>
          <PedidosLista
            pedidos={query.data.datos}
            basePath="/admin/pedidos"
            mostrarVendedor
            nombreRepartidor={(id) => repartidores.porId.get(id)?.nombre}
            onAsignar={setAsignando}
            seleccion={seleccion}
          />
          <Pagination pagina={query.data.pagina} limite={query.data.limite} total={query.data.total} onChange={(pagina) => setFiltros({ pagina })} />
        </>
      )}
      {seleccionados.size > 0 && (
        <SeleccionBar
          // La copia guardada puede ser vieja (p. ej. se asignó el delivery después): manda la del listado.
          seleccionados={[...seleccionados.values()].map((pedido) => query.data?.datos.find(({ _id }) => _id === pedido._id) ?? pedido)}
          onLimpiar={() => setSeleccionados(new Map())}
          repartidorPorId={(id) => repartidores.porId.get(id)}
        />
      )}
      {asignando && (
        <AsignarDeliveryDialog
          pedido={asignando}
          repartidores={repartidores.data ?? []}
          // Con un filtro puesto, el pedido asignado puede salir del listado: se actualiza también en la selección.
          onAsignado={(pedido) => setSeleccionados((previos) => (previos.has(pedido._id) ? new Map(previos).set(pedido._id, pedido) : previos))}
          onClose={() => setAsignando(null)}
        />
      )}
    </>
  )
}
