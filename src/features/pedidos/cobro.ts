import type { Pedido } from './types'

/** Cómo se cobró un pedido entregado (CU-08 / CU-11). En la API es `pagoDirectoVendedor`. */
export type MetodoCobro = 'TRANSFERENCIA_VENDEDOR' | 'CONTRAENTREGA'

export const metodosCobro: Record<MetodoCobro, { label: string; detalle: string; pagoDirectoVendedor: boolean }> = {
  CONTRAENTREGA: {
    label: 'Cobro contraentrega',
    detalle: 'El delivery le cobró al cliente al entregar.',
    pagoDirectoVendedor: false,
  },
  TRANSFERENCIA_VENDEDOR: {
    label: 'Transferencia al vendedor',
    detalle: 'El cliente le pagó directo al vendedor; el delivery no cobró nada.',
    pagoDirectoVendedor: true,
  },
}

export function metodoCobro(pedido: Pick<Pedido, 'pagoDirectoVendedor'>): MetodoCobro {
  return pedido.pagoDirectoVendedor ? 'TRANSFERENCIA_VENDEDOR' : 'CONTRAENTREGA'
}

/** Lo que cobra el delivery si cobra contraentrega (el precio ya incluye el envío), aunque el vendedor haya cargado pago directo. */
export function montoContraentrega(pedido: Pick<Pedido, 'totalVenta'>) {
  return pedido.totalVenta
}
