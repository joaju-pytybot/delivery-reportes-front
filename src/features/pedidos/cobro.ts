import type { Pedido } from './types'

/**
 * Cómo pagó el cliente (CU-08 / CU-11). En la API: `pagoDirectoVendedor` (todo por transferencia
 * al vendedor) o `montoTransferencia` (pago mixto: una parte al vendedor y el resto en efectivo).
 */
export type MetodoCobro = 'CONTRAENTREGA' | 'TRANSFERENCIA_VENDEDOR' | 'MIXTO'

export const metodosCobro: Record<MetodoCobro, { label: string; detalle: string }> = {
  CONTRAENTREGA: {
    label: 'Cobro contraentrega',
    detalle: 'El delivery le cobró todo al cliente al entregar.',
  },
  TRANSFERENCIA_VENDEDOR: {
    label: 'Transferencia al vendedor',
    detalle: 'El cliente le pagó directo al vendedor; el delivery no cobró nada.',
  },
  MIXTO: {
    label: 'Pago mixto',
    detalle: 'Una parte por transferencia al vendedor y el resto en efectivo al delivery.',
  },
}

type ConCobro = Pick<Pedido, 'pagoDirectoVendedor' | 'montoTransferencia'>

/** Lo que el cliente le transfirió al vendedor: todo si pagó directo (espejo de `transferido` en la API). */
export function transferido(pedido: ConCobro & Pick<Pedido, 'totalVenta'>) {
  return pedido.pagoDirectoVendedor ? pedido.totalVenta : (pedido.montoTransferencia ?? 0)
}

export function metodoCobro(pedido: ConCobro): MetodoCobro {
  if (pedido.pagoDirectoVendedor) return 'TRANSFERENCIA_VENDEDOR'
  return (pedido.montoTransferencia ?? 0) > 0 ? 'MIXTO' : 'CONTRAENTREGA'
}

/** Body de cobro para la API: el pago directo como booleano o el monto transferido en un pago mixto. */
export function cobroToPayload(metodo: MetodoCobro, montoTransferencia: number): { pagoDirectoVendedor: boolean } | { montoTransferencia: number } {
  if (metodo === 'MIXTO') return { montoTransferencia }
  return { pagoDirectoVendedor: metodo === 'TRANSFERENCIA_VENDEDOR' }
}

/** Error del monto transferido en un pago mixto, o null si es válido (entre 1 y el total). */
export function errorTransferencia(monto: number, totalVenta: number): string | null {
  if (!Number.isInteger(monto) || monto < 1) return 'Ingresá cuánto transfirió al vendedor'
  if (monto > totalVenta) return 'No puede superar el total de la venta'
  return null
}
