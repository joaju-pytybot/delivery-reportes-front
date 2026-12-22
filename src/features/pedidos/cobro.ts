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

type ConImportes = Pick<Pedido, 'totalVenta' | 'costoDelivery' | 'montoTotal' | 'envioAparte'>

/**
 * Si el delivery se cobra aparte del precio (espejo de `cobraEnvioAparte` en la API). Los pedidos sin el
 * dato son anteriores: si el delivery cobra venta + envío, se sumaba; si no, el precio lo incluía.
 */
export function cobraEnvioAparte(pedido: ConImportes) {
  return pedido.envioAparte ?? (pedido.costoDelivery > 0 && pedido.montoTotal === pedido.totalVenta + pedido.costoDelivery)
}

/** Todo lo que paga el cliente, sin importar a quién: la venta más el delivery si va aparte. */
export function totalCliente(pedido: ConImportes) {
  return pedido.totalVenta + (cobraEnvioAparte(pedido) ? pedido.costoDelivery : 0)
}

/** Etiqueta del delivery en los importes: aclara cuando ya está dentro del precio, para que la suma se entienda. */
export const etiquetaDelivery = (envioAparte: boolean) => (envioAparte ? 'Delivery' : 'Delivery (incluido en el precio)')

/** Lo que el cliente le transfirió al vendedor: todo si pagó directo (espejo de `transferido` en la API). */
export function transferido(pedido: ConCobro & Pick<Pedido, 'totalVenta'>) {
  // Los pagos directos sin monto son anteriores a que se guardara: el precio incluía el envío.
  return pedido.montoTransferencia || (pedido.pagoDirectoVendedor ? pedido.totalVenta : 0)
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

/** Error del monto transferido en un pago mixto, o null si es válido (entre 1 y el total que paga el cliente). */
export function errorTransferencia(monto: number, total: number): string | null {
  if (!Number.isInteger(monto) || monto < 1) return 'Ingresá cuánto transfirió al vendedor'
  if (monto > total) return 'No puede superar el total que paga el cliente'
  return null
}
