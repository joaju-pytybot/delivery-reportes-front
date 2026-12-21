import { describe, expect, it } from 'vitest'
import { ids, makePedido } from '@/test/fixtures'
import { consecuencias, describirCambio, opcionesEstado } from './cambioEstado'
import { avisosEdicion } from './edicion'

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

describe('opcionesEstado (CU-26)', () => {
  it('ofrece los otros estados; un entregado también "Entregado" para corregir la fecha', () => {
    expect(opcionesEstado(entregado).map((opcion) => opcion.label)).toEqual([
      'Iniciado',
      'Tomado',
      'Entregado (corregir la fecha de entrega)',
      'Cancelado',
    ])
    expect(opcionesEstado(makePedido({ estado: 'TOMADO', repartidorId: ids.REPARTIDOR })).map((opcion) => opcion.estado)).toEqual([
      'INICIADO',
      'ENTREGADO',
      'CANCELADO',
    ])
  })

  it('sin delivery, Tomado y Entregado quedan bloqueados', () => {
    const opciones = opcionesEstado(makePedido({ estado: 'CANCELADO', repartidorId: null }))
    expect(opciones.filter((opcion) => opcion.bloqueo).map((opcion) => opcion.estado)).toEqual(['TOMADO', 'ENTREGADO'])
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

  it('volver a Entregado solo corrige la fecha; entregar usa la fecha elegida (día de Paraguay)', () => {
    expect(consecuencias(entregado, 'ENTREGADO')).toHaveLength(1)
    expect(consecuencias(entregado, 'ENTREGADO')[0]).toMatch(/^Solo cambia la fecha de entrega/)
    const tomado = makePedido({ estado: 'TOMADO', repartidorId: ids.REPARTIDOR })
    expect(consecuencias(tomado, 'ENTREGADO', '2026-12-19')[0]).toMatch(/^Queda entregado el 19\/12\/2026, con el cobro que tiene cargado \(Cobro contraentrega\)/)
    expect(consecuencias(tomado, 'ENTREGADO')[0]).toMatch(/^Queda entregado ahora/)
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
