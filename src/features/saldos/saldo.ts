import type { Pedido } from '@/features/pedidos/types'
import { toISODate } from '@/lib/format'

/**
 * Saldo de un pedido entregado: lo que hay que rendir menos lo que se le debe a la empresa por el catálogo y el fulfillment.
 * De uno no recibido (CU-34) el vendedor debe solo el envío.
 */
export function saldoPedido(pedido: Pick<Pedido, 'montoARendir' | 'totalCostoCatalogo' | 'costoFulfillment' | 'costoDelivery' | 'noRecibidoAt'>) {
  if (pedido.noRecibidoAt) return -pedido.costoDelivery
  return pedido.montoARendir - (pedido.totalCostoCatalogo ?? 0) - (pedido.costoFulfillment ?? 0)
}

export const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

/** Cuántos pedidos forman un saldo: "2 pedidos entregados" o, si alguno no se recibió, "3 pedidos (1 no recibido)". */
export function pedidosDelSaldo({ pedidos, noRecibidos = 0 }: { pedidos: number; noRecibidos?: number }) {
  if (!noRecibidos) return plural(pedidos, 'pedido entregado', 'pedidos entregados')
  return `${plural(pedidos, 'pedido', 'pedidos')} (${plural(noRecibidos, 'no recibido', 'no recibidos')})`
}

/** Cómo leer un saldo según quién mira: el admin habla del vendedor; el vendedor, de sí mismo. */
export function sentidoSaldo(saldo: number, quien: 'admin' | 'vendedor') {
  if (saldo > 0) return quien === 'admin' ? 'La empresa le debe' : 'La empresa te debe'
  if (saldo < 0) return quien === 'admin' ? 'Le debe a la empresa' : 'Le debés a la empresa'
  return 'Al día'
}

/** Desde este día de entrega (en Paraguay), la plata del pedido entra en el saldo recién cuando el delivery la rinde. */
const ESPERA_RENDICION_DESDE = '2027-01-01'

/** Un pedido entregado ese día (YYYY-MM-DD) espera la rendición para entrar en el saldo; si el delivery no cobró nada, no hay qué esperar. */
export const esperaRendicion = (pedido: Pick<Pedido, 'montoTotal'>, dia: string) => pedido.montoTotal > 0 && dia >= ESPERA_RENDICION_DESDE

/** El pedido se entregó, se rindió o volvió sin recibirse después del corte del reporte: no entra en "Marcar como pagado". */
export function despuesDelCorte(pedido: Pick<Pedido, 'entregadoAt' | 'noRecibidoAt' | 'montoTotal' | 'rendicionRegistradaAt'>, hasta: string) {
  const corte = new Date(hasta).getTime()
  const despues = (fecha?: string | null) => Boolean(fecha) && new Date(fecha!).getTime() >= corte
  if (pedido.noRecibidoAt) return despues(pedido.noRecibidoAt)
  if (despues(pedido.entregadoAt)) return true
  return Boolean(pedido.entregadoAt) && esperaRendicion(pedido, toISODate(new Date(pedido.entregadoAt!))) && despues(pedido.rendicionRegistradaAt)
}

export interface Pago {
  liquidadoAt: string
  pedidos: Pedido[]
  saldo: number
}

/** Agrupa los pedidos liquidados por pago (mismo liquidadoAt), del más reciente al más viejo. */
export function agruparPorPago(pedidos: Pedido[]): Pago[] {
  const grupos = new Map<string, Pedido[]>()
  for (const pedido of pedidos) {
    if (!pedido.liquidadoAt) continue
    grupos.set(pedido.liquidadoAt, [...(grupos.get(pedido.liquidadoAt) ?? []), pedido])
  }
  return [...grupos.entries()]
    .map(([liquidadoAt, lista]) => ({ liquidadoAt, pedidos: lista, saldo: lista.reduce((total, pedido) => total + saldoPedido(pedido), 0) }))
    .sort((a, b) => b.liquidadoAt.localeCompare(a.liquidadoAt))
}
