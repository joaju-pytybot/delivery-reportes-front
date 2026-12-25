import { plural, saldoPedido } from '@/features/saldos/saldo'
import { formatFecha, formatFechaHora, formatGs, inicioDiaISO } from '@/lib/format'
import { metodoCobro, metodosCobro } from './cobro'
import { ESTADOS, estadoLabels, etiquetaEstado, type CambioPedido, type Estado, type Pedido } from './types'

/** Estados a los que el admin puede pasar el pedido (CU-26), con el motivo si hoy no se puede. */
export interface OpcionEstado {
  estado: Estado
  label: string
  /** Por qué no se puede elegir todavía (p. ej., falta el delivery). */
  bloqueo?: string
}

/**
 * Todos menos el actual. Un pedido entregado puede volver a "Entregado" para corregir la fecha.
 * Tomado y Entregado necesitan un delivery: el backend responde 409 sin él.
 */
export function opcionesEstado(pedido: Pick<Pedido, 'estado' | 'repartidorId'>): OpcionEstado[] {
  return ESTADOS.flatMap((estado) => {
    if (estado === pedido.estado && estado !== 'ENTREGADO') return []
    const label = estado === pedido.estado ? 'Entregado (corregir la fecha de entrega)' : etiquetaEstado({ estado, repartidorId: pedido.repartidorId })
    const bloqueo = (estado === 'TOMADO' || estado === 'ENTREGADO') && !pedido.repartidorId ? 'necesita un delivery' : undefined
    return [{ estado, label, bloqueo }]
  })
}

/** Unidades del catálogo general del pedido: las que el cambio de estado devuelve o vuelve a descontar. */
export function unidadesCatalogo(pedido: Pick<Pedido, 'productos'>) {
  return pedido.productos.reduce((total, producto) => total + (producto.catalogoId ? producto.cantidad : 0), 0)
}

/** "2026-12-20" → "20/12/2026", tomando el día en Paraguay (no en UTC). */
const formatDia = (fecha: string) => formatFecha(inicioDiaISO(fecha))

/**
 * Qué pasa si el pedido pasa a `estado` (CU-26), en el orden en que conviene leerlo: lo que se deshace,
 * el stock y cómo queda el pedido. `fecha` es la de entrega elegida (YYYY-MM-DD); sin ella, hoy.
 */
export function consecuencias(pedido: Pedido, estado: Estado, fecha?: string): string[] {
  if (estado === 'ENTREGADO' && pedido.estado === 'ENTREGADO') {
    return [
      `Solo cambia la fecha de entrega (hoy figura ${formatFechaHora(pedido.entregadoAt)}). Define en qué período de los reportes y del saldo del vendedor entra el pedido.`,
    ]
  }
  const lista: string[] = []
  if (pedido.estado === 'ENTREGADO') {
    if (pedido.rendidoAt) lista.push(`Se deshace la rendición del delivery del ${formatFecha(pedido.rendidoAt)} (${formatGs(pedido.montoTotal)}).`)
    if (pedido.liquidadoAt) lista.push(`Se deshace el pago al vendedor del ${formatFecha(pedido.liquidadoAt)} (saldo ${formatGs(saldoPedido(pedido))}).`)
    if (pedido.pagoDeliveryAt) lista.push(`Se deshace el pago del envío al delivery del ${formatFecha(pedido.pagoDeliveryAt)} (${formatGs(pedido.pagoDelivery ?? 0)}).`)
    lista.push('Deja de contar en los reportes de entregas, en lo que rinde el delivery y en el saldo del vendedor.')
  }
  const unidades = unidadesCatalogo(pedido)
  if (unidades && estado === 'CANCELADO') lista.push(`Vuelven ${plural(unidades, 'unidad', 'unidades')} al stock del catálogo.`)
  if (unidades && pedido.estado === 'CANCELADO') {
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
      `Queda entregado ${fecha ? `el ${formatDia(fecha)}` : 'ahora'}, con el cobro que tiene cargado (${metodosCobro[metodoCobro(pedido)].label}), y entra en la rendición del delivery y en el saldo del vendedor.`,
    )
  }
  if (estado === 'CANCELADO') lista.push('El motivo queda como motivo de cancelación: lo ven el vendedor y el delivery.')
  return lista
}

/** El historial no guarda si había delivery en ese momento: INICIADO no se puede separar en asignado o no. */
const estadoHistorial = (estado: Estado) => (estado === 'INICIADO' ? 'Pendiente de retiro' : estadoLabels[estado])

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
    titulo = correccion ? 'Corrigió la fecha de entrega' : `Pasó de ${estadoHistorial(cambio.estadoAnterior)} a ${estadoHistorial(cambio.estadoNuevo)}`
    if (cambio.entregadoAtAnterior) detalles.push(`${correccion ? 'Antes' : 'Se había entregado el'} ${formatFechaHora(cambio.entregadoAtAnterior)}.`)
  }
  if (cambio.rendicionDeshecha) {
    detalles.push(`Se deshizo la rendición del ${formatFecha(cambio.rendicionDeshecha.at)} (${formatGs(cambio.rendicionDeshecha.monto)}).`)
  }
  if (cambio.liquidacionDeshecha) {
    detalles.push(`Se deshizo el pago al vendedor del ${formatFecha(cambio.liquidacionDeshecha.at)} (saldo ${formatGs(cambio.liquidacionDeshecha.monto)}).`)
  }
  if (cambio.pagoDeliveryDeshecho) {
    detalles.push(`Se deshizo el pago del envío al delivery del ${formatFecha(cambio.pagoDeliveryDeshecho.at)} (${formatGs(cambio.pagoDeliveryDeshecho.monto)}).`)
  }
  return { titulo, detalles }
}
