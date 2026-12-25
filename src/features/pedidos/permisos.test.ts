import { describe, expect, it } from 'vitest'
import { makePedido, makeUsuario } from '@/test/fixtures'
import { codigoPedido } from './numero'
import { accionesDisponibles, estaAsignado } from './permisos'

const vendedor = makeUsuario('VENDEDOR')
const delivery = makeUsuario('REPARTIDOR')
const otroDelivery = makeUsuario('REPARTIDOR', { _id: '6737a1f0c2b4e8a1d4f00099' })
const admin = makeUsuario('ADMIN')

describe('accionesDisponibles con pedidos asignados (CU-12/13)', () => {
  const asignado = makePedido({ repartidorId: delivery._id, asignadoPor: 'ZONA' })

  it('el vendedor puede editar y cancelar mientras nadie lo tomó', () => {
    expect(estaAsignado(asignado)).toBe(true)
    expect(accionesDisponibles(asignado, vendedor)).toMatchObject({ editar: true, cancelar: true })
  })

  it('solo el delivery asignado puede tomarlo', () => {
    expect(accionesDisponibles(asignado, delivery).tomar).toBe(true)
    expect(accionesDisponibles(asignado, otroDelivery).tomar).toBe(false)
    // Sin asignar, ningún delivery lo toma: lo distribuye el admin.
    expect(accionesDisponibles(makePedido(), otroDelivery).tomar).toBe(false)
    expect(accionesDisponibles(makePedido(), delivery).tomar).toBe(false)
  })

  it('el admin asigna, edita y cambia el estado en cualquier estado (CU-26); el vendedor no', () => {
    for (const estado of ['INICIADO', 'TOMADO', 'ENTREGADO', 'CANCELADO'] as const) {
      const pedido = makePedido({ estado, repartidorId: delivery._id })
      expect(accionesDisponibles(pedido, admin)).toMatchObject({ asignar: true, editar: true, cambiarEstado: true })
      expect(accionesDisponibles(pedido, vendedor)).toMatchObject({ asignar: false, cambiarEstado: false })
    }
    expect(accionesDisponibles(asignado, delivery)).toMatchObject({ asignar: false, editar: false, cambiarEstado: false })
  })

  it('el vendedor ya no edita un pedido tomado', () => {
    const tomado = makePedido({ estado: 'TOMADO', repartidorId: delivery._id })
    expect(accionesDisponibles(tomado, vendedor)).toMatchObject({ editar: false, cancelar: false })
    expect(accionesDisponibles(tomado, delivery).entregar).toBe(true)
    expect(accionesDisponibles(tomado, otroDelivery).entregar).toBe(false)
  })
})

describe('el delivery cancela sus pedidos', () => {
  it('puede cancelar los asignados a él y los que tomó, no los de otros ni los disponibles', () => {
    const asignado = makePedido({ repartidorId: delivery._id, asignadoPor: 'ADMIN' })
    const tomado = makePedido({ estado: 'TOMADO', repartidorId: delivery._id })
    expect(accionesDisponibles(asignado, delivery).cancelar).toBe(true)
    expect(accionesDisponibles(tomado, delivery).cancelar).toBe(true)
    expect(accionesDisponibles(tomado, otroDelivery).cancelar).toBe(false)
    expect(accionesDisponibles(makePedido(), delivery).cancelar).toBe(false)
    expect(accionesDisponibles(makePedido({ estado: 'ENTREGADO', repartidorId: delivery._id }), delivery).cancelar).toBe(false)
    // Ni editar: eso sigue siendo del vendedor y del admin.
    expect(accionesDisponibles(asignado, delivery).editar).toBe(false)
  })

  it('"Cancelar" sigue siendo solo para INICIADO: el admin cancela un tomado con "Cambiar estado"', () => {
    const tomado = makePedido({ estado: 'TOMADO', repartidorId: delivery._id })
    expect(accionesDisponibles(tomado, admin)).toMatchObject({ cancelar: false, cambiarEstado: true })
    expect(accionesDisponibles(tomado, vendedor).cancelar).toBe(false)
  })
})

describe('codigoPedido', () => {
  it('usa el número correlativo, o un código corto si el pedido no tiene número', () => {
    expect(codigoPedido(makePedido({ numero: 57 }))).toBe('#57')
    expect(codigoPedido(makePedido({ numero: undefined, _id: '6737c000c2b4e8a1d4f0abcd' }))).toBe('#F0ABCD')
  })
})
