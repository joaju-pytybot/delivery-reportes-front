import type { Pedido } from '@/features/pedidos/types'

/** Saldo de un pedido entregado: lo que hay que rendir menos lo que se le debe a la empresa por el catálogo y el fulfillment. */
export function saldoPedido(pedido: Pick<Pedido, 'montoARendir' | 'totalCostoCatalogo' | 'costoFulfillment'>) {
  return pedido.montoARendir - (pedido.totalCostoCatalogo ?? 0) - (pedido.costoFulfillment ?? 0)
}

export const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

/** Cómo leer un saldo según quién mira: el admin habla del vendedor; el vendedor, de sí mismo. */
export function sentidoSaldo(saldo: number, quien: 'admin' | 'vendedor') {
  if (saldo > 0) return quien === 'admin' ? 'La empresa le debe' : 'La empresa te debe'
  if (saldo < 0) return quien === 'admin' ? 'Le debe a la empresa' : 'Le debés a la empresa'
  return 'Al día'
}

/** El pedido se entregó después del corte del reporte: no entra en "Marcar como pagado". */
export function despuesDelCorte(pedido: Pick<Pedido, 'entregadoAt'>, hasta: string) {
  return Boolean(pedido.entregadoAt) && new Date(pedido.entregadoAt!).getTime() >= new Date(hasta).getTime()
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
