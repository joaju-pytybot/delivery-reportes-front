import { Link } from 'react-router'
import { Card } from '@/components/ui/Card'
import { cn } from '@/components/ui/cn'
import { Icon } from '@/components/ui/Icon'
import { formatFecha, formatGs } from '@/lib/format'
import { codigoPedido } from '../numero'
import { puedeRendirse } from '../rendicion'
import { esEnvioTercerizado, puedePagarse } from '../tercerizado'
import { VerBoletaButton } from './Boleta'
import type { Pedido } from '../types'
import { EstadoBadge } from './EstadoBadge'
import { MotivoCancelacion } from './MotivoCancelacion'

interface Props {
  pedidos: Pedido[]
  basePath: string
  /** Columna con el nombre del vendedor (vista admin). */
  mostrarVendedor?: boolean
  /** Resolver de nombre de delivery a partir de su id (solo ADMIN puede leer usuarios). */
  nombreRepartidor?: (id: string) => string | undefined
  /** Botón "Asignar / Cambiar delivery" (solo ADMIN, CU-12). */
  onAsignar?: (pedido: Pedido) => void
  /** Selección múltiple para imprimir y marcar la rendición de los entregados (solo ADMIN, CU-18). */
  seleccion?: Seleccion
}

export interface Seleccion {
  ids: ReadonlySet<string>
  onToggle: (pedido: Pedido) => void
  onToggleTodos: (pedidos: Pedido[], marcar: boolean) => void
}

const puedeAsignarse = (pedido: Pedido) => pedido.estado === 'INICIADO' || pedido.estado === 'TOMADO'

function EstadoRendicion({ pedido }: { pedido: Pedido }) {
  if (!puedeRendirse(pedido)) return null
  return pedido.rendidoAt ? (
    <span className="text-xs font-semibold whitespace-nowrap text-exito">Rendido {formatFecha(pedido.rendidoAt)}</span>
  ) : (
    <span className="text-xs font-semibold whitespace-nowrap text-naranja-700">Sin rendir</span>
  )
}

/** CU-28: si ya se le pagó el envío al delivery tercerizado. */
function EstadoPagoEnvio({ pedido }: { pedido: Pedido }) {
  if (!esEnvioTercerizado(pedido)) return null
  if (pedido.pagoDeliveryAt) return <span className="text-xs font-semibold whitespace-nowrap text-exito">Envío pagado {formatFecha(pedido.pagoDeliveryAt)}</span>
  return <span className="text-xs font-semibold whitespace-nowrap text-cafe">{puedePagarse(pedido) ? 'Envío sin pagar' : 'Envío sin tarifa'}</span>
}

/** Cards en mobile, tabla desde md. */
export function PedidosLista({ pedidos, basePath, mostrarVendedor, nombreRepartidor, onAsignar, seleccion }: Props) {
  // La vista admin tiene muchas columnas: venta y delivery se ven recién en pantallas anchas (están en el detalle).
  const compacta = Boolean(mostrarVendedor && nombreRepartidor)
  const todos = pedidos.length > 0 && pedidos.every((pedido) => seleccion?.ids.has(pedido._id))
  return (
    <>
      <ul className="space-y-3 md:hidden">
        {pedidos.map((pedido) => (
          <li key={pedido._id}>
            <Link to={`${basePath}/${pedido._id}`} className="block rounded-2xl focus-visible:outline-offset-4">
              <Card className="space-y-3 p-4 transition-colors active:bg-celeste-50">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-bold text-tinta">
                      <span className="tabular mr-1.5 text-sm font-semibold text-gris">{codigoPedido(pedido)}</span>
                      {pedido.nombreCliente}
                    </p>
                    <p className="text-xs text-gris">
                      {formatFecha(pedido.fechaPedido)} · {pedido.zonaNombre}
                      {mostrarVendedor && ` · ${pedido.vendedorNombre}`}
                    </p>
                  </div>
                  <EstadoBadge pedido={pedido} />
                </div>
                <div className="tabular grid grid-cols-3 gap-2 rounded-xl bg-crema/60 px-3 py-2 text-xs">
                  <Monto label="Venta" valor={pedido.totalVenta} />
                  <Monto label="Delivery" valor={pedido.costoDelivery} />
                  <Monto label="A rendir" valor={pedido.montoARendir} destacado />
                </div>
                <MotivoCancelacion pedido={pedido} compacto />
                {nombreRepartidor && pedido.repartidorId && (
                  <p className="flex items-center justify-between gap-1.5 text-xs text-gris">
                    <span className="flex items-center gap-1.5">
                      <Icon name="truck" className="size-3.5" /> {nombreRepartidor(pedido.repartidorId) ?? 'Delivery'}
                    </span>
                    {seleccion && (
                      <span className="flex flex-col items-end">
                        <EstadoRendicion pedido={pedido} />
                        <EstadoPagoEnvio pedido={pedido} />
                      </span>
                    )}
                  </p>
                )}
              </Card>
            </Link>
            {seleccion && (
              <label className="mt-1.5 flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-xl text-sm font-semibold text-tinta hover:bg-crema/60">
                <input type="checkbox" className="size-5 rounded accent-azul" checked={seleccion.ids.has(pedido._id)} onChange={() => seleccion.onToggle(pedido)} />
                Seleccionar<span className="sr-only"> el pedido {codigoPedido(pedido)}</span>
              </label>
            )}
            {pedido.boleta && (
              <div className="mt-1 flex justify-center">
                <VerBoletaButton pedido={pedido} variant="link" />
              </div>
            )}
            {onAsignar && puedeAsignarse(pedido) && (
              <button
                type="button"
                onClick={() => onAsignar(pedido)}
                className="mt-1.5 flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl text-sm font-semibold text-naranja-700 hover:bg-naranja-50"
              >
                <Icon name="truck" className="size-4" /> {pedido.repartidorId ? 'Cambiar delivery' : 'Asignar delivery'}
                <span className="sr-only"> del pedido {codigoPedido(pedido)}</span>
              </button>
            )}
          </li>
        ))}
      </ul>

      <Card className="hidden overflow-x-auto md:block">
        <table className="w-full text-left text-sm">
          <thead className="bg-celeste-50 text-xs font-semibold tracking-wide text-azul-900 uppercase">
            <tr>
              {seleccion && (
                <th scope="col" className="w-10 py-3 pl-4">
                  <input
                    type="checkbox"
                    className="size-4.5 rounded accent-azul"
                    aria-label="Seleccionar todos los pedidos de la página"
                    checked={todos}
                    onChange={() => seleccion.onToggleTodos(pedidos, !todos)}
                  />
                </th>
              )}
              <th scope="col" className="px-4 py-3">N.º</th>
              <th scope="col" className="px-4 py-3">Fecha</th>
              <th scope="col" className="px-4 py-3">Cliente</th>
              {mostrarVendedor && <th scope="col" className="px-4 py-3">Vendedor</th>}
              <th scope="col" className="px-4 py-3">Zona</th>
              {nombreRepartidor && <th scope="col" className="px-4 py-3">Delivery</th>}
              <th scope="col" className={cn('px-4 py-3 text-right', compacta && 'hidden xl:table-cell')}>Venta</th>
              <th scope="col" className={cn('px-4 py-3 text-right', compacta && 'hidden xl:table-cell')}>Delivery</th>
              <th scope="col" className="px-4 py-3 text-right">A rendir</th>
              <th scope="col" className="px-4 py-3">Estado</th>
              {onAsignar && (
                <th scope="col" className="px-4 py-3">
                  <span className="sr-only">Acciones</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-linea">
            {pedidos.map((pedido) => (
              <tr key={pedido._id} className={cn('group relative transition-colors hover:bg-crema/50', seleccion?.ids.has(pedido._id) && 'bg-celeste-50/70')}>
                {seleccion && (
                  <td className="py-3 pl-4">
                    <input
                      type="checkbox"
                      className="relative z-10 size-4.5 rounded accent-azul"
                      aria-label={`Seleccionar el pedido ${codigoPedido(pedido)}`}
                      checked={seleccion.ids.has(pedido._id)}
                      onChange={() => seleccion.onToggle(pedido)}
                    />
                  </td>
                )}
                <td className="tabular px-4 py-3 font-semibold whitespace-nowrap text-gris">{codigoPedido(pedido)}</td>
                <td className="px-4 py-3 whitespace-nowrap text-gris">{formatFecha(pedido.fechaPedido)}</td>
                <td className="max-w-56 px-4 py-3">
                  <Link to={`${basePath}/${pedido._id}`} className="block truncate font-semibold text-tinta after:absolute after:inset-0 group-hover:text-azul">
                    {pedido.nombreCliente}
                  </Link>
                  <MotivoCancelacion pedido={pedido} compacto />
                </td>
                {mostrarVendedor && <td className="max-w-40 truncate px-4 py-3">{pedido.vendedorNombre}</td>}
                <td className="px-4 py-3">{pedido.zonaNombre}</td>
                {nombreRepartidor && (
                  <td className="max-w-40 truncate px-4 py-3 text-gris">{pedido.repartidorId ? (nombreRepartidor(pedido.repartidorId) ?? '—') : '—'}</td>
                )}
                <td className={cn('tabular px-4 py-3 text-right whitespace-nowrap', compacta && 'hidden xl:table-cell')}>{formatGs(pedido.totalVenta)}</td>
                <td className={cn('tabular px-4 py-3 text-right whitespace-nowrap', compacta && 'hidden xl:table-cell')}>{formatGs(pedido.costoDelivery)}</td>
                <td className="tabular px-4 py-3 text-right font-semibold whitespace-nowrap text-cafe">{formatGs(pedido.montoARendir)}</td>
                <td className="px-4 py-3">
                  <span className="flex flex-wrap items-center gap-1">
                    <EstadoBadge pedido={pedido} />
                    <VerBoletaButton pedido={pedido} variant="link" />
                    {seleccion && <EstadoRendicion pedido={pedido} />}
                    {seleccion && <EstadoPagoEnvio pedido={pedido} />}
                  </span>
                </td>
                {onAsignar && (
                  <td className="px-2 py-2 text-right">
                    {puedeAsignarse(pedido) && (
                      <button
                        type="button"
                        onClick={() => onAsignar(pedido)}
                        className="relative z-10 min-h-9 rounded-lg px-2.5 text-xs font-semibold whitespace-nowrap text-naranja-700 hover:bg-naranja-50"
                      >
                        {pedido.repartidorId ? 'Cambiar' : 'Asignar'}
                        <span className="sr-only"> delivery del pedido {codigoPedido(pedido)}</span>
                      </button>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  )
}

function Monto({ label, valor, destacado }: { label: string; valor: number; destacado?: boolean }) {
  return (
    <div>
      <p className="text-gris">{label}</p>
      <p className={destacado ? 'font-bold text-cafe' : 'font-semibold text-tinta'}>{formatGs(valor)}</p>
    </div>
  )
}
