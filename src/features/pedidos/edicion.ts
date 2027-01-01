import { formatFecha } from '@/lib/format'
import { pagosProveedores, unidadesCatalogo } from './cambioEstado'
import type { Pedido } from './types'

/**
 * CU-26: lo que el admin tiene que saber antes de editar un pedido que ya no está INICIADO. Editar
 * lo que cobra el delivery deshace la rendición; editar el saldo del vendedor, su pago.
 */
export function avisosEdicion(pedido: Pedido): string[] {
  const avisos: string[] = []
  const catalogo = unidadesCatalogo(pedido) > 0
  if (pedido.estado === 'TOMADO' || pedido.estado === 'ENTREGADO') {
    avisos.push('Cambiar la zona no le cambia el delivery: para eso usá "Cambiar delivery".')
  }
  if (pedido.estado === 'TOMADO') avisos.push('El delivery ya retiró el pedido: avisale si cambiás algo de la entrega.')
  if (pedido.rendidoAt) {
    avisos.push(
      `El delivery lo rindió el ${formatFecha(pedido.rendidoAt)}. Si cambiás lo que cobra (productos, precios, zona o forma de cobro), la rendición se deshace y queda pendiente por el monto nuevo.`,
    )
  }
  if (pedido.liquidadoAt) {
    avisos.push(
      `Al vendedor se le pagó el ${formatFecha(pedido.liquidadoAt)}. Si cambia su saldo (lo que hay que rendir menos el catálogo), el pago se deshace y queda pendiente.`,
    )
  }
  for (const pago of pagosProveedores(pedido)) {
    avisos.push(`A un proveedor se le pagó el ${pago}. Si cambiás sus productos en el pedido, el pago se deshace y queda pendiente por el monto nuevo.`)
  }
  if (pedido.pagoDeliveryAt) {
    avisos.push(`El envío ya se le pagó al delivery el ${formatFecha(pedido.pagoDeliveryAt)}. Si cambiás a una zona con otra tarifa de tercerizado, ese pago se deshace.`)
  }
  if (pedido.noRecibidoAt) avisos.push('El vendedor debe el envío de este viaje: si cambiás la zona, debe el de la zona nueva.')
  if (pedido.estado === 'CANCELADO') {
    avisos.push(
      catalogo
        ? 'Está cancelado: editar los productos del catálogo no mueve el stock. Se descuenta si después lo reactivás.'
        : 'Está cancelado: los cambios no lo reactivan. Para eso usá "Cambiar estado".',
    )
  } else if (pedido.estado !== 'INICIADO' && catalogo) {
    avisos.push('Cambiar los productos del catálogo ajusta el stock.')
  }
  return avisos
}
