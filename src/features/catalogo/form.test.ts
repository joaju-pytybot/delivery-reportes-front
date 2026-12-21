import { describe, expect, it } from 'vitest'
import { makeProductoGeneral } from '@/test/fixtures'
import { gananciaVendedor, margenEmpresa, productoGeneralDefaults, productoGeneralSchema, toCrearPayload, toEditarPayload, type ProductoGeneralValues } from './form'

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
    expect(margenEmpresa({ precioProveedor: 40000, precioCompra: 25000 })).toBe(15000)
    expect(margenEmpresa({ precioProveedor: 20000, precioCompra: 25000 })).toBe(-5000)
    expect(margenEmpresa({ precioProveedor: 40000, precioCompra: null })).toBeNull()
    expect(gananciaVendedor({ precioProveedor: 40000, precioSugerido: 90000 })).toBe(50000)
  })
})
