import { describe, expect, it } from 'vitest'
import { makePedido } from '@/test/fixtures'
import { agruparPorPago, despuesDelCorte, pedidosDelSaldo, saldoPedido, sentidoSaldo } from './saldo'

const costoDelivery = 25000

describe('saldos (CU-23)', () => {
  it('el saldo de un pedido es lo que hay que rendir menos el catálogo (sin catálogo cuenta 0)', () => {
    expect(saldoPedido({ costoDelivery, montoARendir: 75000, totalCostoCatalogo: 40000 })).toBe(35000)
    expect(saldoPedido({ costoDelivery, montoARendir: -25000, totalCostoCatalogo: 40000 })).toBe(-65000)
    expect(saldoPedido({ costoDelivery, montoARendir: 50000 })).toBe(50000)
    expect(saldoPedido({ costoDelivery, montoARendir: 99000, totalCostoCatalogo: 35000, costoFulfillment: 7500 })).toBe(56500)
  })

  it('de uno no recibido el vendedor debe solo el envío (CU-34)', () => {
    const noRecibidoAt = '2026-12-20T15:00:00.000Z'
    expect(saldoPedido({ costoDelivery, montoARendir: 75000, totalCostoCatalogo: 40000, costoFulfillment: 7500, noRecibidoAt })).toBe(-25000)
    expect(despuesDelCorte({ montoTotal: 100000, entregadoAt: null, noRecibidoAt }, '2026-12-20T14:00:00.000Z')).toBe(true)
    expect(despuesDelCorte({ montoTotal: 100000, entregadoAt: null, noRecibidoAt }, '2026-12-20T16:00:00.000Z')).toBe(false)
    expect(pedidosDelSaldo({ pedidos: 1 })).toBe('1 pedido entregado')
    expect(pedidosDelSaldo({ pedidos: 3, noRecibidos: 1 })).toBe('3 pedidos (1 no recibido)')
  })

  it('lee el saldo según quién mira', () => {
    expect(sentidoSaldo(1, 'admin')).toBe('La empresa le debe')
    expect(sentidoSaldo(-1, 'vendedor')).toBe('Le debés a la empresa')
    expect(sentidoSaldo(0, 'admin')).toBe('Al día')
  })

  it('marca lo entregado en el corte o después', () => {
    const hasta = '2026-12-20T18:00:00.000Z'
    expect(despuesDelCorte({ montoTotal: 100000, entregadoAt: '2026-12-20T17:59:59.000Z' }, hasta)).toBe(false)
    expect(despuesDelCorte({ montoTotal: 100000, entregadoAt: hasta }, hasta)).toBe(true)
    expect(despuesDelCorte({ montoTotal: 100000, entregadoAt: null }, hasta)).toBe(false)
  })

  it('marca lo rendido después del corte, solo si la rendición es la que lo hace entrar en el saldo', () => {
    const hasta = '2027-01-10T18:00:00.000Z'
    const pedido = { montoTotal: 100000, entregadoAt: '2027-01-05T15:00:00.000Z', rendicionRegistradaAt: '2027-01-10T19:00:00.000Z' }
    expect(despuesDelCorte(pedido, hasta)).toBe(true)
    expect(despuesDelCorte({ ...pedido, rendicionRegistradaAt: '2027-01-10T17:00:00.000Z' }, hasta)).toBe(false)
    expect(despuesDelCorte({ ...pedido, rendicionRegistradaAt: undefined }, hasta)).toBe(false)
    expect(despuesDelCorte({ ...pedido, montoTotal: 0 }, hasta)).toBe(false)
    // Entregado el 31/12 a las 23:59 en Paraguay: sigue la regla anterior.
    expect(despuesDelCorte({ ...pedido, entregadoAt: '2027-01-01T02:59:00.000Z' }, hasta)).toBe(false)
  })

  it('agrupa los liquidados por pago, del más reciente al más viejo', () => {
    const pagos = agruparPorPago([
      makePedido({ _id: 'a', liquidadoAt: '2026-12-01T10:00:00.000Z', montoARendir: 10000 }),
      makePedido({ _id: 'b', liquidadoAt: '2026-12-15T10:00:00.000Z', montoARendir: 20000, totalCostoCatalogo: 5000 }),
      makePedido({ _id: 'c', liquidadoAt: '2026-12-01T10:00:00.000Z', montoARendir: 30000 }),
    ])
    expect(pagos.map((pago) => [pago.liquidadoAt.slice(0, 10), pago.pedidos.map((pedido) => pedido._id), pago.saldo])).toEqual([
      ['2026-12-15', ['b'], 15000],
      ['2026-12-01', ['a', 'c'], 40000],
    ])
  })
})
