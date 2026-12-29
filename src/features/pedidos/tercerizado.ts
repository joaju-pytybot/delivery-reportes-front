import type { Pedido } from './types'

type Envio = Pick<Pedido, 'estado' | 'noRecibidoAt' | 'tercerizado' | 'pagoDelivery' | 'costoDelivery'>

/** CU-28: lo llevó un delivery tercerizado, a quien la empresa le paga el viaje aparte de la rendición, lo hayan recibido o no (CU-34). */
export const esEnvioTercerizado = (pedido: Envio) =>
  (pedido.estado === 'ENTREGADO' || Boolean(pedido.noRecibidoAt)) && Boolean(pedido.tercerizado)

/** Tiene un monto para pagar: sin tarifa en la zona, la API no lo deja marcar como pagado. */
export const puedePagarse = (pedido: Envio) => esEnvioTercerizado(pedido) && typeof pedido.pagoDelivery === 'number'

/** Lo que le queda a la empresa del envío después de pagarle al tercerizado; null sin tarifa. Puede ser negativa. */
export const gananciaEnvio = (pedido: Envio) =>
  esEnvioTercerizado(pedido) && typeof pedido.pagoDelivery === 'number' ? pedido.costoDelivery - pedido.pagoDelivery : null
