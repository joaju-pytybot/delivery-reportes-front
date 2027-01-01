import { esperaRendicion, plural, saldoPedido } from '@/features/saldos/saldo'
import { formatFecha, formatFechaHora, formatGs, inicioDiaISO, toISODate } from '@/lib/format'
import { metodoCobro, metodosCobro } from './cobro'
import type { CambioEstadoBody } from './api'
import { estadoLabels, etiquetaEstado, type CambioPedido, type Estado, type Pedido } from './types'

/** Lo que el admin puede elegir. "No recibido" es un CANCELADO con el viaje hecho (CU-34): ver `cambioEstadoBody`. */
export type Destino = Estado | 'NO_RECIBIDO'
const DESTINOS: readonly Destino[] = ['INICIADO', 'TOMADO', 'ENTREGADO', 'NO_RECIBIDO', 'CANCELADO']

const destinoActual = (pedido: Pick<Pedido, 'estado' | 'noRecibidoAt'>): Destino => (pedido.noRecibidoAt ? 'NO_RECIBIDO' : pedido.estado)

/** Cómo se pide a la API. `viajeHecho: false` solo hace falta para sacar el viaje de uno ya marcado. */
export function cambioEstadoBody(pedido: Pick<Pedido, 'noRecibidoAt'>, destino: Destino): Pick<CambioEstadoBody, 'estado' | 'viajeHecho'> {
  if (destino === 'NO_RECIBIDO') return { estado: 'CANCELADO', viajeHecho: true }
  return destino === 'CANCELADO' && pedido.noRecibidoAt ? { estado: destino, viajeHecho: false } : { estado: destino }
}

/** Estados a los que el admin puede pasar el pedido (CU-26), con el motivo si hoy no se puede. */
export interface OpcionEstado {
  estado: Destino
  label: string
  /** Por qué no se puede elegir todavía (p. ej., falta el delivery). */
  bloqueo?: string
}

/**
 * Todos menos el actual. Un pedido entregado puede volver a "Entregado" para corregir la fecha.
 * Tomado, Entregado y No recibido necesitan un delivery: el backend responde 409 sin él.
 */
export function opcionesEstado(pedido: Pick<Pedido, 'estado' | 'repartidorId' | 'noRecibidoAt'>): OpcionEstado[] {
  const actual = destinoActual(pedido)
  return DESTINOS.flatMap((estado) => {
    if (estado === actual && estado !== 'ENTREGADO') return []
    const label =
      estado === actual
        ? 'Entregado (corregir la fecha de entrega)'
        : estado === 'NO_RECIBIDO'
          ? 'No recibido (el delivery hizo el viaje)'
          : etiquetaEstado({ estado, repartidorId: pedido.repartidorId })
    const bloqueo = (estado === 'TOMADO' || estado === 'ENTREGADO' || estado === 'NO_RECIBIDO') && !pedido.repartidorId ? 'necesita un delivery' : undefined
    return [{ estado, label, bloqueo }]
  })
}

/** Unidades del catálogo general del pedido: las que el cambio de estado devuelve o vuelve a descontar. */
export function unidadesCatalogo(pedido: Pick<Pedido, 'productos'>) {
  return pedido.productos.reduce((total, producto) => total + (producto.catalogoId ? producto.cantidad : 0), 0)
}

/** CU-32: lo que ya se les pagó a los proveedores del pedido, con su fecha: "20/12/2026 (72.500 Gs)". */
export const pagosProveedores = (pedido: Pick<Pedido, 'proveedores'>) =>
  (pedido.proveedores ?? []).filter((parte) => parte.liquidadoAt).map((parte) => `${formatFecha(parte.liquidadoAt)} (${formatGs(parte.monto - parte.fulfillment)})`)

/** "2026-12-20" → "20/12/2026", tomando el día en Paraguay (no en UTC). */
const formatDia = (fecha: string) => formatFecha(inicioDiaISO(fecha))

/**
 * Qué pasa si el pedido pasa a `estado` (CU-26), en el orden en que conviene leerlo: lo que se deshace,
 * el stock y cómo queda el pedido. `fecha` es la de entrega elegida (YYYY-MM-DD); sin ella, hoy.
 */
export function consecuencias(pedido: Pedido, estado: Destino, fecha?: string): string[] {
  if (estado === 'ENTREGADO' && pedido.estado === 'ENTREGADO') {
    return [
      `Solo cambia la fecha de entrega (hoy figura ${formatFechaHora(pedido.entregadoAt)}). Define en qué período de los reportes y del saldo del vendedor entra el pedido.`,
    ]
  }
  const lista: string[] = []
  // El viaje se paga una sola vez, lo hayan recibido o no.
  const siguePagandose = estado === 'ENTREGADO' || estado === 'NO_RECIBIDO'
  if (pedido.estado === 'ENTREGADO' || pedido.noRecibidoAt) {
    if (pedido.rendidoAt) lista.push(`Se deshace la rendición del delivery del ${formatFecha(pedido.rendidoAt)} (${formatGs(pedido.montoTotal)}).`)
    if (pedido.liquidadoAt) lista.push(`Se deshace el pago al vendedor del ${formatFecha(pedido.liquidadoAt)} (saldo ${formatGs(saldoPedido(pedido))}).`)
    lista.push(...pagosProveedores(pedido).map((pago) => `Se deshace el pago a un proveedor del ${pago}.`))
    if (pedido.pagoDeliveryAt && !siguePagandose) lista.push(`Se deshace el pago del envío al delivery del ${formatFecha(pedido.pagoDeliveryAt)} (${formatGs(pedido.pagoDelivery ?? 0)}).`)
    lista.push(
      pedido.noRecibidoAt
        ? `Al vendedor se le deja de cobrar el envío del viaje (${formatGs(pedido.costoDelivery)}).`
        : `Deja de contar en los reportes de entregas${estado === 'NO_RECIBIDO' ? ' y' : ','} en lo que rinde el delivery${estado === 'NO_RECIBIDO' ? '' : ' y en el saldo del vendedor'}.`,
    )
  }
  const unidades = unidadesCatalogo(pedido)
  const cancela = estado === 'CANCELADO' || estado === 'NO_RECIBIDO'
  if (unidades && cancela && pedido.estado !== 'CANCELADO') lista.push(`Vuelven ${plural(unidades, 'unidad', 'unidades')} al stock del catálogo.`)
  if (unidades && !cancela && pedido.estado === 'CANCELADO') {
    lista.push(`Se vuelven a descontar ${plural(unidades, 'unidad', 'unidades')} del stock del catálogo. Si no alcanza, el pedido no cambia.`)
  }
  if (estado === 'INICIADO') {
    lista.push(
      pedido.repartidorId
        ? 'Vuelve a estar en curso, asignado al mismo delivery, que lo tiene que tomar de nuevo.'
        : 'Vuelve a estar en curso, sin delivery: asignalo para que alguien lo lleve.',
    )
  }
  if (estado === 'TOMADO') lista.push('Vuelve a estar en curso, en manos del delivery, que todavía lo tiene que entregar.')
  if (estado === 'ENTREGADO') {
    lista.push(
      `Queda entregado ${fecha ? `el ${formatDia(fecha)}` : 'ahora'}, con el cobro que tiene cargado (${metodosCobro[metodoCobro(pedido)].label}), y entra en la rendición del delivery y${
        esperaRendicion(pedido, fecha ?? toISODate()) ? ', cuando rinda,' : ''
      } en el saldo del vendedor.`,
    )
  }
  if (estado === 'NO_RECIBIDO') {
    lista.push(`El vendedor debe solo el envío (${formatGs(pedido.costoDelivery)}): se descuenta de su saldo. Si el delivery es tercerizado, se le paga el viaje.`)
  }
  if (cancela) lista.push('El motivo queda como motivo de cancelación: lo ven el vendedor y el delivery.')
  return lista
}

/** El historial no guarda si había delivery en ese momento: INICIADO no se puede separar en asignado o no. */
const estadoHistorial = (estado: Estado, noRecibido?: boolean) =>
  estado === 'INICIADO' ? 'Pendiente de retiro' : estadoLabels[noRecibido ? 'NO_RECIBIDO' : estado]

const camposLabels: Record<string, string> = {
  zonaId: 'zona',
  vendedorNombre: 'nombre del vendedor',
  fechaPedido: 'fecha del pedido',
  nombreCliente: 'cliente',
  contactoCliente: 'contacto del cliente',
  ubicacionRetiro: 'retiro',
  ubicacionEntrega: 'entrega',
  productos: 'productos',
  observaciones: 'observaciones',
  pagoDirectoVendedor: 'forma de cobro',
  montoTransferencia: 'transferencia al vendedor',
}

/** Cómo mostrar una entrada del historial de cambios (CU-26). */
export function describirCambio(cambio: CambioPedido): { titulo: string; detalles: string[] } {
  const detalles: string[] = []
  let titulo = 'Cambió el delivery'
  if (cambio.tipo === 'EDICION') {
    titulo = 'Editó el pedido'
    if (cambio.campos?.length) detalles.push(`Cambió: ${cambio.campos.map((campo) => camposLabels[campo] ?? campo).join(', ')}.`)
  }
  if (cambio.tipo === 'ESTADO' && cambio.estadoAnterior && cambio.estadoNuevo) {
    const correccion = cambio.estadoAnterior === 'ENTREGADO' && cambio.estadoNuevo === 'ENTREGADO'
    titulo = correccion ? 'Corrigió la fecha de entrega' : `Pasó de ${estadoHistorial(cambio.estadoAnterior, cambio.noRecibidoAnterior)} a ${estadoHistorial(cambio.estadoNuevo, cambio.noRecibidoNuevo)}`
    if (cambio.motivoAnterior) detalles.push(`El motivo que tenía: ${cambio.motivoAnterior}`)
    if (cambio.entregadoAtAnterior) detalles.push(`${correccion ? 'Antes' : 'Se había entregado el'} ${formatFechaHora(cambio.entregadoAtAnterior)}.`)
  }
  if (cambio.rendicionDeshecha) {
    detalles.push(`Se deshizo la rendición del ${formatFecha(cambio.rendicionDeshecha.at)} (${formatGs(cambio.rendicionDeshecha.monto)}).`)
  }
  if (cambio.liquidacionDeshecha) {
    detalles.push(`Se deshizo el pago al vendedor del ${formatFecha(cambio.liquidacionDeshecha.at)} (saldo ${formatGs(cambio.liquidacionDeshecha.monto)}).`)
  }
  for (const pago of cambio.pagosProveedorDeshechos ?? []) {
    detalles.push(`Se deshizo el pago a un proveedor del ${formatFecha(pago.at)} (${formatGs(pago.monto)}).`)
  }
  if (cambio.pagoDeliveryDeshecho) {
    detalles.push(`Se deshizo el pago del envío al delivery del ${formatFecha(cambio.pagoDeliveryDeshecho.at)} (${formatGs(cambio.pagoDeliveryDeshecho.monto)}).`)
  }
  return { titulo, detalles }
}
