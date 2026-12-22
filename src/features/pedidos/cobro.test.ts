import { describe, expect, it } from 'vitest'
import { cobraEnvioAparte, totalCliente, transferido } from './cobro'

const base = { totalVenta: 120000, costoDelivery: 20000 }

describe('regla del envío de cada pedido', () => {
  it('los nuevos suman el envío a la venta', () => {
    expect(totalCliente({ ...base, montoTotal: 140000, envioAparte: true })).toBe(140000)
    expect(totalCliente({ ...base, montoTotal: 0, envioAparte: true })).toBe(140000)
  })

  it('los cargados con el envío incluido lo conservan', () => {
    expect(totalCliente({ ...base, montoTotal: 120000 })).toBe(120000)
    expect(totalCliente({ ...base, montoTotal: 0, envioAparte: false })).toBe(120000)
  })

  it('sin el dato, reconoce los que ya cobraban venta + envío', () => {
    expect(cobraEnvioAparte({ ...base, montoTotal: 140000 })).toBe(true)
    expect(cobraEnvioAparte({ ...base, costoDelivery: 0, montoTotal: 120000 })).toBe(false)
  })
})

describe('transferido', () => {
  it('en un pago directo usa el monto guardado y, si falta, la venta', () => {
    expect(transferido({ totalVenta: 120000, pagoDirectoVendedor: true, montoTransferencia: 140000 })).toBe(140000)
    expect(transferido({ totalVenta: 120000, pagoDirectoVendedor: true })).toBe(120000)
    expect(transferido({ totalVenta: 120000 })).toBe(0)
  })
})
