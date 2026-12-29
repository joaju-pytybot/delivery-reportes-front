import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { Button } from '@/components/ui/Button'
import { EmptyState, ErrorState, PageHeader } from '@/components/ui/Card'
import { ContadorEntregados } from '@/features/pedidos/components/ContadorEntregados'
import { Pagination } from '@/components/ui/Pagination'
import { PageLoader } from '@/components/ui/Spinner'
import { Tabs } from '@/components/ui/Tabs'
import { useUsuario } from '@/features/auth/useAuth'
import { usePedidos } from '@/features/pedidos/api'
import { useAccionPedido } from '@/features/pedidos/useAccionPedido'
import type { Estado } from '@/features/pedidos/types'
import { getErrorMessage } from '@/lib/api/client'
import { useDebounced } from '@/lib/useDebounced'
import { BuscarPedido } from './BuscarPedido'
import { EntregaCard } from './EntregaCard'
import { soloNumero } from './soloNumero'

type Tab = 'asignados' | 'pendientes' | 'entregados' | 'cancelados'

const tabs: Record<Tab, { label: string; estado: Estado; vacio: string; detalle: string }> = {
  asignados: {
    label: 'Asignados',
    estado: 'INICIADO',
    vacio: 'No tenés pedidos asignados',
    detalle: 'Cuando te asignen un pedido, va a aparecer acá. La lista se actualiza sola.',
  },
  pendientes: {
    label: 'Pendientes',
    estado: 'TOMADO',
    vacio: 'No tenés entregas pendientes',
    detalle: 'Tomá un pedido de la pestaña "Asignados" cuando lo retires.',
  },
  entregados: {
    label: 'Entregados',
    estado: 'ENTREGADO',
    vacio: 'Todavía no entregaste pedidos',
    detalle: 'Los pedidos que marques como entregados quedan registrados acá.',
  },
  cancelados: {
    label: 'Cancelados',
    estado: 'CANCELADO',
    vacio: 'No tenés pedidos cancelados',
    detalle: 'Los pedidos tuyos que el cliente no reciba o que se cancelen (por vos, el vendedor o el admin) quedan registrados acá.',
  },
}

const ORDEN = ['asignados', 'pendientes', 'entregados', 'cancelados'] as const satisfies readonly Tab[]

// Los asignados cambian solos (el admin asigna o reasigna): refresco moderado por el rate limit.
const REFRESCO = 30_000

/** CU-06/07/08: el delivery ve solo los pedidos que le asignaron, los toma al retirarlos y los entrega. */
export function EntregasPage() {
  const usuario = useUsuario()
  const [params, setParams] = useSearchParams()
  // Un enlace viejo (?tab=disponibles) cae en la primera pestaña.
  const tab: Tab = ORDEN.find((value) => value === params.get('tab')) ?? 'asignados'
  const pagina = Math.max(1, Number(params.get('pagina')) || 1)
  const config = tabs[tab]
  // El número queda en la URL para no perder la búsqueda al volver del detalle.
  const [busqueda, setBusqueda] = useState(() => soloNumero(params.get('numero') ?? ''))
  const numero = useDebounced(busqueda)
  // Se busca en todos los estados: el delivery no tiene que saber en qué pestaña está el pedido.
  const query = usePedidos(
    busqueda && numero ? { numero: Number(numero), pagina: 1, limite: 20 } : { estado: config.estado, pagina, limite: 20 },
    { refetchInterval: busqueda || tab === 'asignados' ? REFRESCO : undefined },
  )
  // Mientras escribe o llega la respuesta, lo que hay en pantalla no es de este número.
  const buscando = busqueda !== '' && (busqueda !== numero || query.isPlaceholderData)
  const { pedir, enCurso, dialogo } = useAccionPedido()

  function cambiar(next: { tab?: Tab; pagina?: number }) {
    const nextParams = new URLSearchParams()
    const nextTab = next.tab ?? tab
    if (nextTab !== 'asignados') nextParams.set('tab', nextTab)
    if (next.pagina && next.pagina > 1) nextParams.set('pagina', String(next.pagina))
    setParams(nextParams, { replace: true })
  }

  function buscar(value: string) {
    setBusqueda(value)
    const nextParams = new URLSearchParams(params)
    if (value) nextParams.set('numero', value)
    else nextParams.delete('numero')
    setParams(nextParams, { replace: true })
  }

  return (
    <>
      <PageHeader
        title="Entregas"
        description={`Hola, ${usuario.nombre.split(' ')[0]}. Estos son los pedidos que te asignaron.`}
        actions={<ContadorEntregados />}
      />
      <div className="mb-5 space-y-3">
        <BuscarPedido value={busqueda} onChange={buscar} />
        {!busqueda && (
          <Tabs
            label="Pedidos por estado"
            value={tab}
            onChange={(value) => cambiar({ tab: value })}
            items={ORDEN.map((value) => ({ value, label: tabs[value].label }))}
          />
        )}
      </div>

      {query.isPending || buscando ? (
        <PageLoader />
      ) : query.error || !query.data ? (
        <ErrorState message={getErrorMessage(query.error)} onRetry={() => void query.refetch()} />
      ) : query.data.total === 0 && busqueda ? (
        <EmptyState
          title={`No tenés el pedido #${busqueda}`}
          description="Fijate que el número esté bien. Si es correcto, no está asignado a vos."
          action={
            <Button variant="secondary" onClick={() => buscar('')}>
              Ver todos mis pedidos
            </Button>
          }
        />
      ) : query.data.total === 0 ? (
        <EmptyState title={config.vacio} description={config.detalle} />
      ) : (
        <div className="space-y-3">
          <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {query.data.datos.map((pedido) => (
              <li key={pedido._id}>
                <EntregaCard
                  pedido={pedido}
                  usuario={usuario}
                  onAccion={(accion) => pedir(pedido, accion)}
                  cargando={enCurso?.id === pedido._id}
                />
              </li>
            ))}
          </ul>
          <Pagination pagina={query.data.pagina} limite={query.data.limite} total={query.data.total} onChange={(value) => cambiar({ pagina: value })} />
        </div>
      )}
      {dialogo}
    </>
  )
}
