import { describe, expect, it } from 'vitest'
import { makePedido } from '@/test/fixtures'
import { agruparPorPago, despuesDelCorte, saldoPedido, sentidoSaldo } from './saldo'

describe('saldos (CU-23)', () => {
  it('el saldo de un pedido es lo que hay que rendir menos el catálogo (sin catálogo cuenta 0)', () => {
    expect(saldoPedido({ montoARendir: 75000, totalCostoCatalogo: 40000 })).toBe(35000)
    expect(saldoPedido({ montoARendir: -25000, totalCostoCatalogo: 40000 })).toBe(-65000)
    expect(saldoPedido({ montoARendir: 50000 })).toBe(50000)
    expect(saldoPedido({ montoARendir: 99000, totalCostoCatalogo: 35000, costoFulfillment: 7500 })).toBe(56500)
  })

  it('lee el saldo según quién mira', () => {
    expect(sentidoSaldo(1, 'admin')).toBe('La empresa le debe')
    expect(sentidoSaldo(-1, 'vendedor')).toBe('Le debés a la empresa')
    expect(sentidoSaldo(0, 'admin')).toBe('Al día')
  })

  it('marca lo entregado en el corte o después', () => {
    const hasta = '2026-12-20T18:00:00.000Z'
    expect(despuesDelCorte({ entregadoAt: '2026-12-20T17:59:59.000Z' }, hasta)).toBe(false)
    expect(despuesDelCorte({ entregadoAt: hasta }, hasta)).toBe(true)
    expect(despuesDelCorte({ entregadoAt: null }, hasta)).toBe(false)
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
