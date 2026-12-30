import { describe, expect, it } from 'vitest'
import { ids, makePedido } from '@/test/fixtures'
import { cambioEstadoBody, consecuencias, describirCambio, opcionesEstado } from './cambioEstado'
import { avisosEdicion } from './edicion'
import { toListQuery } from './api'
import { etiquetaEstado, fechaAsignacion } from './types'

const catalogo = { nombre: 'Remera - Rojo / M', cantidad: 3, precioUnitario: 90000, catalogoId: 'c1', varianteId: 'v1' }
const entregado = makePedido({
  estado: 'ENTREGADO',
  repartidorId: ids.REPARTIDOR,
  entregadoAt: '2026-12-20T15:00:00.000Z',
  rendidoAt: '2026-12-20T20:00:00.000Z',
  liquidadoAt: '2026-12-21T12:00:00.000Z',
  montoTotal: 350000,
  montoARendir: 270000,
  totalCostoCatalogo: 120000,
})

describe('estado visible', () => {
  it('un INICIADO se muestra según tenga delivery o no', () => {
    expect(etiquetaEstado({ estado: 'INICIADO', repartidorId: null })).toBe('Sin asignar')
    expect(etiquetaEstado({ estado: 'INICIADO', repartidorId: ids.REPARTIDOR })).toBe('Asignado')
    expect(etiquetaEstado({ estado: 'TOMADO', repartidorId: ids.REPARTIDOR })).toBe('Tomado')
  })

  it('los filtros se traducen al contrato de la API', () => {
    expect(toListQuery({ estado: 'SIN_ASIGNAR' })).toMatchObject({ estado: 'INICIADO', sinAsignar: true })
    expect(toListQuery({ estado: 'ASIGNADO' })).toMatchObject({ estado: 'INICIADO', sinAsignar: false })
    expect(toListQuery({ estado: 'TOMADO', sinAsignar: true })).toMatchObject({ estado: 'TOMADO', sinAsignar: true })
    // Las entregas del delivery piden INICIADO directo, sin sinAsignar.
    expect(toListQuery({ estado: 'INICIADO' })).not.toHaveProperty('sinAsignar')
  })
})

describe('fechaAsignacion', () => {
  const entrada = (repartidorId: string | null, dia: number) => ({ repartidorId, por: ids.ADMIN, at: `2026-12-${dia}T15:00:00.000Z` })

  it('es la del delivery actual, aunque haya tenido otro o se lo hayan vuelto a elegir', () => {
    const historialAsignaciones = [entrada(ids.REPARTIDOR, 10), entrada('otro', 11), entrada(ids.REPARTIDOR, 12), entrada(ids.REPARTIDOR, 13)]
    expect(fechaAsignacion({ repartidorId: ids.REPARTIDOR, historialAsignaciones })).toBe('2026-12-12T15:00:00.000Z')
  })

  it('no hay fecha sin delivery ni sin historial', () => {
    expect(fechaAsignacion({ repartidorId: null, historialAsignaciones: [entrada(ids.REPARTIDOR, 10), entrada(null, 11)] })).toBeUndefined()
    expect(fechaAsignacion({ repartidorId: ids.REPARTIDOR })).toBeUndefined()
    expect(fechaAsignacion({ repartidorId: ids.REPARTIDOR, historialAsignaciones: [entrada('otro', 10)] })).toBeUndefined()
  })
})

describe('opcionesEstado (CU-26)', () => {
  it('ofrece los otros estados; un entregado también "Entregado" para corregir la fecha', () => {
    expect(opcionesEstado(entregado).map((opcion) => opcion.label)).toEqual([
      'Asignado',
      'Tomado',
      'Entregado (corregir la fecha de entrega)',
      'No recibido (el delivery hizo el viaje)',
      'Cancelado',
    ])
    expect(opcionesEstado(makePedido({ estado: 'TOMADO', repartidorId: ids.REPARTIDOR })).map((opcion) => opcion.estado)).toEqual([
      'INICIADO',
      'ENTREGADO',
      'NO_RECIBIDO',
      'CANCELADO',
    ])
  })

  it('sin delivery, Tomado, Entregado y No recibido quedan bloqueados', () => {
    const opciones = opcionesEstado(makePedido({ estado: 'CANCELADO', repartidorId: null }))
    expect(opciones[0]?.label).toBe('Sin asignar')
    expect(opciones.filter((opcion) => opcion.bloqueo).map((opcion) => opcion.estado)).toEqual(['TOMADO', 'ENTREGADO', 'NO_RECIBIDO'])
  })

  it('un cancelado puede pasar a No recibido y al revés (CU-34)', () => {
    const cancelado = makePedido({ estado: 'CANCELADO', repartidorId: ids.REPARTIDOR })
    const noRecibido = { ...cancelado, noRecibidoAt: '2026-12-20T15:00:00.000Z' }
    expect(opcionesEstado(cancelado).map((opcion) => opcion.estado)).toEqual(['INICIADO', 'TOMADO', 'ENTREGADO', 'NO_RECIBIDO'])
    expect(opcionesEstado(noRecibido).map((opcion) => opcion.estado)).toEqual(['INICIADO', 'TOMADO', 'ENTREGADO', 'CANCELADO'])
    expect(cambioEstadoBody(cancelado, 'NO_RECIBIDO')).toEqual({ estado: 'CANCELADO', viajeHecho: true })
    expect(cambioEstadoBody(noRecibido, 'CANCELADO')).toEqual({ estado: 'CANCELADO', viajeHecho: false })
    expect(cambioEstadoBody(entregado, 'CANCELADO')).toEqual({ estado: 'CANCELADO' })
  })
})

describe('consecuencias (CU-26)', () => {
  it('sacar un pedido de Entregado deshace la rendición y el pago al vendedor', () => {
    const textos = consecuencias(entregado, 'TOMADO')
    expect(textos[0]).toBe('Se deshace la rendición del delivery del 20/12/2026 (350.000 Gs).')
    expect(textos[1]).toBe('Se deshace el pago al vendedor del 21/12/2026 (saldo 150.000 Gs).')
    expect(textos).toContain('Vuelve a estar en curso, en manos del delivery, que todavía lo tiene que entregar.')
  })

  it('cancelar devuelve el stock del catálogo y reactivar lo vuelve a descontar', () => {
    const conCatalogo = makePedido({ repartidorId: ids.REPARTIDOR, productos: [catalogo, { nombre: 'Router', cantidad: 1, precioUnitario: 1 }] })
    expect(consecuencias(conCatalogo, 'CANCELADO')).toContain('Vuelven 3 unidades al stock del catálogo.')
    const cancelado = { ...conCatalogo, estado: 'CANCELADO' as const }
    expect(consecuencias(cancelado, 'INICIADO')[0]).toBe('Se vuelven a descontar 3 unidades del stock del catálogo. Si no alcanza, el pedido no cambia.')
  })

  it('a No recibido: el vendedor debe el envío, y el viaje ya pagado al delivery no se deshace (CU-34)', () => {
    const pagado = { ...entregado, tercerizado: true, pagoDelivery: 20000, pagoDeliveryAt: '2026-12-21T15:00:00.000Z' }
    const textos = consecuencias(pagado, 'NO_RECIBIDO').join(' ')
    expect(textos).toContain('El vendedor debe solo el envío (40.000 Gs)')
    expect(textos).toContain('Se deshace el pago al vendedor')
    expect(textos).not.toContain('Se deshace el pago del envío')

    // Quitarle el viaje a uno ya marcado: el stock había vuelto al cancelarlo, no se mueve de nuevo.
    const noRecibido = makePedido({ estado: 'CANCELADO', repartidorId: ids.REPARTIDOR, noRecibidoAt: '2026-12-20T15:00:00.000Z', productos: [catalogo] })
    const quitar = consecuencias(noRecibido, 'CANCELADO').join(' ')
    expect(quitar).toContain('Al vendedor se le deja de cobrar el envío del viaje (40.000 Gs).')
    expect(quitar).not.toContain('stock')
  })

  it('volver a Entregado solo corrige la fecha; entregar usa la fecha elegida (día de Paraguay)', () => {
    expect(consecuencias(entregado, 'ENTREGADO')).toHaveLength(1)
    expect(consecuencias(entregado, 'ENTREGADO')[0]).toMatch(/^Solo cambia la fecha de entrega/)
    const tomado = makePedido({ estado: 'TOMADO', repartidorId: ids.REPARTIDOR })
    expect(consecuencias(tomado, 'ENTREGADO', '2026-12-19')[0]).toMatch(/^Queda entregado el 19\/12\/2026, con el cobro que tiene cargado \(Cobro contraentrega\)/)
    expect(consecuencias(tomado, 'ENTREGADO')[0]).toMatch(/^Queda entregado ahora/)
    // Desde el 01/01/2027 el saldo del vendedor espera la rendición (CU-23), salvo que el delivery no cobre nada.
    expect(consecuencias(tomado, 'ENTREGADO', '2026-12-31')[0]).toMatch(/entra en la rendición del delivery y en el saldo del vendedor\.$/)
    expect(consecuencias(tomado, 'ENTREGADO', '2027-01-01')[0]).toMatch(/entra en la rendición del delivery y, cuando rinda, en el saldo del vendedor\.$/)
    expect(consecuencias({ ...tomado, montoTotal: 0 }, 'ENTREGADO', '2027-01-01')[0]).toMatch(/y en el saldo del vendedor\.$/)
  })
})

describe('describirCambio (CU-26)', () => {
  it('describe cambios de estado, correcciones de fecha y ediciones, con lo que se deshizo', () => {
    expect(
      describirCambio({
        tipo: 'ESTADO',
        por: ids.ADMIN,
        at: '2026-12-21T15:00:00.000Z',
        estadoAnterior: 'ENTREGADO',
        estadoNuevo: 'TOMADO',
        motivo: 'Se marcó entregado por error',
        entregadoAtAnterior: '2026-12-20T15:00:00.000Z',
        rendicionDeshecha: { at: '2026-12-20T20:00:00.000Z', por: ids.ADMIN, monto: 20000 },
        liquidacionDeshecha: { at: '2026-12-20T21:00:00.000Z', por: ids.ADMIN, monto: 15000 },
      }),
    ).toEqual({
      titulo: 'Pasó de Entregado a Tomado',
      detalles: [
        'Se había entregado el 20/12/2026, 12:00.',
        'Se deshizo la rendición del 20/12/2026 (20.000 Gs).',
        'Se deshizo el pago al vendedor del 20/12/2026 (saldo 15.000 Gs).',
      ],
    })
    expect(describirCambio({ tipo: 'ESTADO', por: ids.ADMIN, at: '', estadoAnterior: 'ENTREGADO', estadoNuevo: 'ENTREGADO', entregadoAtAnterior: '2026-12-20T15:00:00.000Z' }).titulo).toBe(
      'Corrigió la fecha de entrega',
    )
    expect(describirCambio({ tipo: 'ESTADO', por: ids.ADMIN, at: '', estadoAnterior: 'TOMADO', estadoNuevo: 'INICIADO' }).titulo).toBe('Pasó de Tomado a Pendiente de retiro')
    expect(describirCambio({ tipo: 'EDICION', por: ids.ADMIN, at: '', campos: ['nombreCliente', 'productos'] }).detalles).toEqual(['Cambió: cliente, productos.'])
  })
})

describe('avisosEdicion (CU-26)', () => {
  it('avisa qué se deshace al editar un entregado rendido y pagado', () => {
    const avisos = avisosEdicion(entregado)
    expect(avisos.some((aviso) => aviso.startsWith('El delivery lo rindió el 20/12/2026.'))).toBe(true)
    expect(avisos.some((aviso) => aviso.startsWith('Al vendedor se le pagó el 21/12/2026.'))).toBe(true)
  })

  it('un INICIADO no tiene avisos; un cancelado con catálogo avisa que no mueve stock', () => {
    expect(avisosEdicion(makePedido())).toEqual([])
    expect(avisosEdicion(makePedido({ estado: 'CANCELADO', productos: [catalogo] }))).toEqual([
      'Está cancelado: editar los productos del catálogo no mueve el stock. Se descuenta si después lo reactivás.',
    ])
  })
})

describe('pagos a proveedores (CU-32)', () => {
  const parte = { proveedorId: ids.PROVEEDOR, monto: 80000, fulfillment: 7500 }
  const conPago = { ...entregado, productos: [catalogo], proveedores: [{ ...parte, liquidadoAt: '2026-12-22T12:00:00.000Z' }, { ...parte, liquidadoAt: null }] }

  it('avisa los que se deshacen al cambiar el estado o editar, solo si ya se pagaron', () => {
    const aviso = 'Se deshace el pago a un proveedor del 22/12/2026 (72.500 Gs).'
    expect(consecuencias(conPago, 'CANCELADO').filter((linea) => linea.includes('proveedor'))).toEqual([aviso])
    expect(avisosEdicion(conPago).filter((linea) => linea.includes('proveedor'))).toHaveLength(1)
    expect(consecuencias(entregado, 'CANCELADO').some((linea) => linea.includes('proveedor'))).toBe(false)
  })

  it('el historial muestra los deshechos', () => {
    const { detalles } = describirCambio({
      tipo: 'EDICION', por: ids.ADMIN, at: '2026-12-23T12:00:00.000Z', campos: ['productos'],
      pagosProveedorDeshechos: [{ proveedorId: ids.PROVEEDOR, at: '2026-12-22T12:00:00.000Z', por: ids.ADMIN, monto: 72500 }],
    })
    expect(detalles).toContain('Se deshizo el pago a un proveedor del 22/12/2026 (72.500 Gs).')
  })
})
