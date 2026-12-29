import type { Usuario } from '@/features/usuarios/types'
import { estadoVisible, type Pedido } from './types'

/** INICIADO con delivery: asignado por un admin o por la zona, pero todavía nadie lo retiró. */
export function estaAsignado(pedido: Pedido) {
  return estadoVisible(pedido) === 'ASIGNADO'
}

/** Qué puede hacer cada rol con el pedido en su estado actual (espejo de las reglas del backend). */
export function accionesDisponibles(pedido: Pedido, usuario: Usuario) {
  const { rol, _id } = usuario
  const iniciado = pedido.estado === 'INICIADO'
  const esDuenio = rol === 'ADMIN' || (rol === 'VENDEDOR' && pedido.vendedorId === _id)
  const esMio = pedido.repartidorId === _id
  const admin = rol === 'ADMIN'
  // CU-33: retenido como posible duplicado. No avanza hasta que un admin decide.
  const enRevision = estadoVisible(pedido) === 'EN_REVISION'
  return {
    // Un pedido asignado sigue siendo editable hasta que el delivery lo toma. El admin corrige cualquiera (CU-26).
    editar: (iniciado && esDuenio) || admin,
    // El delivery cancela solo los suyos: asignados a él o que ya tomó (p. ej. el cliente no atiende).
    cancelar:
      (iniciado && esDuenio) ||
      (rol === 'REPARTIDOR' && esMio && (iniciado || pedido.estado === 'TOMADO')),
    // El delivery solo toma lo que le asignaron (un admin o la zona): los sin asignar esperan al admin.
    tomar: iniciado && !enRevision && rol === 'REPARTIDOR' && esMio,
    entregar: pedido.estado === 'TOMADO' && (rol === 'ADMIN' || (rol === 'REPARTIDOR' && esMio)),
    // CU-12/26: en cualquier estado; un entregado no puede quedar sin delivery (lo cuida el diálogo).
    asignar: admin && !enRevision,
    aprobar: admin && enRevision,
    // CU-26: pasar el pedido a cualquier estado, con el motivo. Cancelar un INICIADO sigue yendo por "cancelar".
    cambiarEstado: admin,
    // CU-17: solo en zonas con transportadora, con el pedido tomado o entregado, por su delivery o un admin.
    subirBoleta:
      pedido.zonaRequiereTransportadora &&
      (pedido.estado === 'TOMADO' || pedido.estado === 'ENTREGADO') &&
      (rol === 'ADMIN' || (rol === 'REPARTIDOR' && esMio)),
  }
}
