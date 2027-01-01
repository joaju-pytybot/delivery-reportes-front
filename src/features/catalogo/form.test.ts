import { describe, expect, it } from 'vitest'
import { makeProductoGeneral } from '@/test/fixtures'
import { gananciaVendedor, margenUnidad, productoGeneralDefaults, productoGeneralSchema, productoProveedorSchema, quedaAlProveedor, toCrearPayload, toEditarPayload, type ProductoGeneralValues } from './form'

const base: ProductoGeneralValues = {
  ...productoGeneralDefaults(),
  nombre: ' Remera ',
  precioCompra: 25000,
  precioProveedor: 40000,
  precioSugerido: 90000,
}

describe('formulario del catálogo general (CU-19)', () => {
  it('exige los tres precios', () => {
    const result = productoGeneralSchema.safeParse({ ...base, precioCompra: Number.NaN, precioSugerido: Number.NaN })
    expect(result.success).toBe(false)
    const campos = result.error?.issues.map((issue) => issue.path.join('.'))
    expect(campos).toEqual(expect.arrayContaining(['precioCompra', 'precioSugerido']))
  })

  it('sin variantes manda solo el stock (la API crea "Único") y omite la descripción vacía', () => {
    expect(toCrearPayload({ ...base, stock: 20 })).toEqual({ nombre: 'Remera', precioCompra: 25000, precioProveedor: 40000, precioSugerido: 90000, stock: 20 })
  })

  it('con variantes manda la lista y nunca stock', () => {
    const values = { ...base, conVariantes: true, variantes: [{ nombre: ' Rojo / M ', stock: 5 }, { nombre: 'Rojo / L', stock: 3 }] }
    expect(productoGeneralSchema.safeParse(values).success).toBe(true)
    const payload = toCrearPayload(values)
    expect(payload.variantes).toEqual([{ nombre: 'Rojo / M', stock: 5 }, { nombre: 'Rojo / L', stock: 3 }])
    expect(payload).not.toHaveProperty('stock')
  })

  it('rechaza variantes repetidas sin distinguir mayúsculas ni acentos', () => {
    const result = productoGeneralSchema.safeParse({ ...base, conVariantes: true, variantes: [{ nombre: 'Marrón', stock: 1 }, { nombre: 'marron', stock: 1 }] })
    expect(result.success).toBe(false)
    expect(result.error?.issues[0].path).toEqual(['variantes', 1, 'nombre'])
  })

  it('al editar manda solo lo que cambió', () => {
    const producto = makeProductoGeneral()
    const values = { ...productoGeneralDefaults(producto), precioSugerido: 95000 }
    expect(toEditarPayload(values, producto)).toEqual({ precioSugerido: 95000 })
  })

  it('calcula la ganancia de la empresa y del vendedor (puede ser negativa o faltar)', () => {
    expect(margenUnidad({ precioProveedor: 40000, precioCompra: 25000 })).toBe(15000)
    expect(margenUnidad({ precioProveedor: 20000, precioCompra: 25000 })).toBe(-5000)
    expect(margenUnidad({ precioProveedor: 40000, precioCompra: null })).toBeNull()
    expect(gananciaVendedor({ precioProveedor: 40000, precioSugerido: 90000 })).toBe(50000)
  })

  describe('producto de un proveedor (CU-32)', () => {
    const sinCosto = { ...base, precioCompra: Number.NaN }

    it('puede no decir su costo, pero su precio es obligatorio y los límites son los mismos', () => {
      expect(productoProveedorSchema.safeParse(sinCosto).success).toBe(true)
      expect(toCrearPayload(sinCosto)).not.toHaveProperty('precioCompra')
      expect(productoProveedorSchema.safeParse({ ...sinCosto, precioProveedor: Number.NaN }).error?.issues[0].path).toEqual(['precioProveedor'])
      expect(productoProveedorSchema.safeParse({ ...base, precioCompra: 1_000_000_001 }).error?.issues[0]).toMatchObject({ path: ['precioCompra'], message: 'Máximo 1.000.000.000 Gs' })
    })

    it('al editar, vaciar el costo lo borra y dejarlo vacío no manda nada', () => {
      const con = makeProductoGeneral()
      expect(toEditarPayload({ ...productoGeneralDefaults(con), precioCompra: Number.NaN }, con)).toEqual({ precioCompra: null })
      const sin = makeProductoGeneral({ precioCompra: null })
      expect(toEditarPayload(productoGeneralDefaults(sin), sin)).toEqual({})
    })

    it('lo que le queda descuenta el fulfillment, y puede dar negativo', () => {
      expect(quedaAlProveedor({ precioProveedor: 80000, precioCompra: 50000 }, 7500)).toEqual({ queda: 72500, ganancia: 22500 })
      expect(quedaAlProveedor({ precioProveedor: 5000, precioCompra: null }, 7500)).toEqual({ queda: -2500, ganancia: null })
    })
  })
})
