import { Link, useSearchParams } from 'react-router'
import { ButtonLink } from '@/components/ui/Button'
import { Card, EmptyState, ErrorState, PageHeader } from '@/components/ui/Card'
import { Field, Select } from '@/components/ui/Field'
import { Icon } from '@/components/ui/Icon'
import { PageLoader } from '@/components/ui/Spinner'
import { useEnviosPorPagar, useResumenDeliverys } from '@/features/pedidos/api'
import { EstadoBadge } from '@/features/pedidos/components/EstadoBadge'
import { codigoPedido } from '@/features/pedidos/numero'
import { totalesEnvios } from '@/features/pedidos/tercerizado'
import type { Pedido } from '@/features/pedidos/types'
import { getErrorMessage } from '@/lib/api/client'
import { formatFecha, formatGs } from '@/lib/format'

/** CU-28: pedido por pedido, lo que falta pagarles a los tercerizados y lo que se cobró por cada envío. */
export function PagosTercerizadosPage() {
  const [params, setParams] = useSearchParams()
  const repartidorId = params.get('repartidorId') ?? ''
  const envios = useEnviosPorPagar()
  const resumen = useResumenDeliverys()
  const nombres = new Map(resumen.data?.datos.map((delivery) => [delivery.repartidorId, delivery.nombre]))
  // Se puede elegir a los que tienen algo pendiente, y al que vino en el enlace aunque ya no tenga.
  const conPendientes = new Set(envios.data?.map((pedido) => pedido.repartidorId))
  const opciones = [...nombres].filter(([id]) => conPendientes.has(id) || id === repartidorId)
  const pedidos = (envios.data ?? []).filter((pedido) => !repartidorId || pedido.repartidorId === repartidorId)
  const query = envios.isError ? envios : resumen

  return (
    <>
      <Link to="/admin/deliverys" className="mb-4 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-azul hover:underline">
        <Icon name="back" className="size-4" /> Deliverys
      </Link>
      <PageHeader
        title="Pagos a tercerizados"
        description="Lo que falta pagarles por cada envío, de todas las fechas. Incluye los pedidos que el cliente no recibió."
      />
      {envios.isPending || resumen.isPending ? (
        <PageLoader />
      ) : query.isError ? (
        <ErrorState message={getErrorMessage(query.error)} onRetry={() => query.refetch()} />
      ) : (
        <div className="space-y-5">
          <Field label="Delivery" className="max-w-xs">
            {(a11y) => (
              <Select {...a11y} value={repartidorId} onChange={(event) => setParams(event.target.value ? { repartidorId: event.target.value } : {}, { replace: true })}>
                <option value="">Todos</option>
                {opciones.map(([id, nombre]) => (
                  <option key={id} value={id}>
                    {nombre}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {pedidos.length === 0 ? (
            <EmptyState
              title="No hay envíos por pagar"
              description="Cuando un tercerizado haga un envío, aparece acá hasta que marques que se lo pagaste."
              action={<ButtonLink to="/admin/deliverys">Ir a Deliverys</ButtonLink>}
            />
          ) : (
            <Desglose pedidos={pedidos} nombre={(pedido) => nombres.get(pedido.repartidorId ?? '') ?? '—'} />
          )}
        </div>
      )}
    </>
  )
}

const celda = 'px-3 py-3 sm:px-4'

/** En el celular, zona, delivery y fecha van debajo del cliente. */
function Desglose({ pedidos, nombre }: { pedidos: Pedido[]; nombre: (pedido: Pedido) => string }) {
  const { cobrado, pago, sinTarifa } = totalesEnvios(pedidos)
  const fecha = (pedido: Pedido) => formatFecha(pedido.noRecibidoAt ?? pedido.entregadoAt)
  return (
    <>
      <Card className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-linea text-left text-xs font-semibold tracking-wide text-gris uppercase">
            <tr>
              <th scope="col" className={celda}>Pedido</th>
              <th scope="col" className={`${celda} hidden md:table-cell`}>Zona</th>
              <th scope="col" className={`${celda} hidden md:table-cell`}>Delivery</th>
              <th scope="col" className={`${celda} hidden md:table-cell`}>Fecha</th>
              <th scope="col" className={`${celda} text-right`}>Cobrado por delivery</th>
              <th scope="col" className={`${celda} text-right`}>Pago a tercerizado</th>
            </tr>
          </thead>
          <tbody className="tabular divide-y divide-linea">
            {pedidos.map((pedido) => (
              <tr key={pedido._id} className="group relative align-top transition-colors hover:bg-crema/50">
                <td className={celda}>
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <Link to={`/admin/pedidos/${pedido._id}`} className="font-semibold text-tinta after:absolute after:inset-0 group-hover:text-azul">
                      {codigoPedido(pedido)}
                    </Link>
                    <EstadoBadge pedido={pedido} />
                  </p>
                  <p className="text-gris">{pedido.nombreCliente}</p>
                  <p className="text-xs text-gris md:hidden">
                    {pedido.zonaNombre} · {nombre(pedido)} · {fecha(pedido)}
                  </p>
                </td>
                <td className={`${celda} hidden md:table-cell`}>{pedido.zonaNombre}</td>
                <td className={`${celda} hidden md:table-cell`}>{nombre(pedido)}</td>
                <td className={`${celda} hidden md:table-cell`}>{fecha(pedido)}</td>
                <td className={`${celda} text-right whitespace-nowrap`}>{formatGs(pedido.costoDelivery)}</td>
                <td className={`${celda} text-right font-semibold whitespace-nowrap`}>
                  {typeof pedido.pagoDelivery === 'number' ? formatGs(pedido.pagoDelivery) : <span className="text-cafe">Sin tarifa</span>}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="tabular border-t-2 border-linea bg-crema/50 font-extrabold text-azul-900">
            <tr>
              <th scope="row" className={`${celda} text-left`}>
                Total · {pedidos.length === 1 ? '1 pedido' : `${pedidos.length} pedidos`}
              </th>
              <td className="hidden md:table-cell" colSpan={3} />
              <td className={`${celda} text-right whitespace-nowrap`}>{formatGs(cobrado)}</td>
              <td className={`${celda} text-right whitespace-nowrap`}>{formatGs(pago)}</td>
            </tr>
          </tfoot>
        </table>
      </Card>
      {sinTarifa > 0 && (
        <p className="text-sm text-cafe">
          {sinTarifa === 1 ? '1 pedido suma' : `${sinTarifa} pedidos suman`} solo en lo cobrado: su zona no tiene la tarifa de tercerizado. Cargala en{' '}
          <Link to="/admin/zonas" className="font-semibold underline underline-offset-2">
            Zonas
          </Link>{' '}
          y se completa sola.
        </p>
      )}
    </>
  )
}
