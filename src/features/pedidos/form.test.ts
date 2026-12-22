import { describe, expect, it } from 'vitest'
import { makePedido } from '@/test/fixtures'
import { calcularMontos, crearPedidoSchema, ganancia, lineaCatalogo, pedidoFormDefaults, pedidoToForm, toCreatePayload, toUpdatePayload, type PedidoFormValues } from './form'

type Fila = PedidoFormValues['productos'][number]
const fila = (nombre: string, cantidad: number, precioUnitario: number, extra: Partial<Fila> = {}): Fila => ({
  nombre,
  cantidad,
  precioUnitario,
  productoId: '',
  costoUnitario: Number.NaN,
  catalogoId: '',
  varianteId: '',
  stockDisponible: Number.NaN,
  ...extra,
})

function valoresValidos(overrides: Partial<PedidoFormValues> = {}): PedidoFormValues {
  return {
    ...pedidoFormDefaults(),
    zonaId: '6737b000c2b4e8a1d4f00010',
    fechaPedido: '2026-10-05',
    nombreCliente: '  SR. LIMMO PIPO ',
    contactoCliente: '0981 222 333',
    ubicacionEntrega: { direccion: 'Av. Principal 123, Luque' },
    productos: [fila('Remera', 2, 45000), fila('Gorra', 1, 29000)],
    ...overrides,
  }
}

describe('toCreatePayload', () => {
  it('arma el body de CU-03 con el retiro fijo, sin importes, estado ni vendedor', () => {
    const payload = toCreatePayload(valoresValidos({ observaciones: 'Llamar antes de llegar' }))
    expect(payload).toEqual({
      zonaId: '6737b000c2b4e8a1d4f00010',
      fechaPedido: '2026-10-05',
      nombreCliente: 'SR. LIMMO PIPO',
      contactoCliente: '0981 222 333',
      ubicacionRetiro: { direccion: 'Depósito central', coordenadas: { latitud: -25.413408, longitud: -57.55011 } },
      ubicacionEntrega: { direccion: 'Av. Principal 123, Luque' },
      productos: [
        { nombre: 'Remera', cantidad: 2, precioUnitario: 45000 },
        { nombre: 'Gorra', cantidad: 1, precioUnitario: 29000 },
      ],
      observaciones: 'Llamar antes de llegar',
    })
    for (const calculado of ['costoDelivery', 'totalVenta', 'montoTotal', 'montoARendir', 'estado', 'numero', 'totalCosto', 'vendedorId', 'repartidorId', 'vendedorNombre', 'pagoDirectoVendedor']) {
      expect(payload).not.toHaveProperty(calculado)
    }
  })

  it('omite los opcionales vacíos (la API es estricta)', () => {
    const payload = toCreatePayload(valoresValidos({ observaciones: '  ' }))
    expect(payload).not.toHaveProperty('observaciones')
  })

  it('el admin puede elegir el vendedor y el delivery (CU-10, CU-12)', () => {
    const payload = toCreatePayload(valoresValidos({ vendedorId: '6737a1f0c2b4e8a1d4f00001', repartidorId: '6737a1f0c2b4e8a1d4f00002' }))
    expect(payload).toMatchObject({ vendedorId: '6737a1f0c2b4e8a1d4f00001', repartidorId: '6737a1f0c2b4e8a1d4f00002' })
  })

  it('marca el pago directo al vendedor solo si se eligió (CU-11)', () => {
    expect(toCreatePayload(valoresValidos({ metodoCobro: 'TRANSFERENCIA_VENDEDOR' }))).toMatchObject({ pagoDirectoVendedor: true })
    const contraentrega = toCreatePayload(valoresValidos())
    expect(contraentrega).not.toHaveProperty('pagoDirectoVendedor')
    expect(contraentrega).not.toHaveProperty('montoTransferencia')
  })

  it('en un pago mixto envía solo el monto transferido y valida que no supere lo que paga el cliente', () => {
    const mixto = valoresValidos({ metodoCobro: 'MIXTO', montoTransferencia: 50000 })
    const payload = toCreatePayload(mixto)
    expect(payload).toMatchObject({ montoTransferencia: 50000 })
    expect(payload).not.toHaveProperty('pagoDirectoVendedor')
    expect(crearPedidoSchema().safeParse(mixto).success).toBe(true)
    const errores = (valores: PedidoFormValues) => crearPedidoSchema(() => 38000).safeParse(valores).error?.issues.map((issue) => issue.message)
    expect(errores(valoresValidos({ metodoCobro: 'MIXTO', montoTransferencia: Number.NaN }))).toContain('Ingresá cuánto transfirió al vendedor')
    expect(errores(valoresValidos({ metodoCobro: 'MIXTO', montoTransferencia: 10_000_000 }))).toContain('No puede superar el total que paga el cliente')
  })

  it('envía el vínculo al catálogo y el costo solo si están cargados (CU-15)', () => {
    const payload = toCreatePayload(
      valoresValidos({ productos: [fila('Remera', 2, 45000, { productoId: '6737d000c2b4e8a1d4f00001', costoUnitario: 30000 }), fila('Gorra', 1, 29000)] }),
    )
    expect(payload.productos).toEqual([
      { nombre: 'Remera', cantidad: 2, precioUnitario: 45000, productoId: '6737d000c2b4e8a1d4f00001', costoUnitario: 30000 },
      { nombre: 'Gorra', cantidad: 1, precioUnitario: 29000 },
    ])
  })
})

describe('entrega con link de Google Maps', () => {
  it('envía el link y las coordenadas que trae', () => {
    const payload = toCreatePayload(valoresValidos({ ubicacionEntrega: { direccion: 'https://www.google.com/maps/@-25.3,-57.6,17z' } }))
    expect(payload.ubicacionEntrega).toEqual({ direccion: 'https://www.google.com/maps/@-25.3,-57.6,17z', coordenadas: { latitud: -25.3, longitud: -57.6 } })
  })

  it('un link corto se envía sin coordenadas', () => {
    const payload = toCreatePayload(valoresValidos({ ubicacionEntrega: { direccion: 'https://maps.app.goo.gl/AbC' } }))
    expect(payload.ubicacionEntrega).toEqual({ direccion: 'https://maps.app.goo.gl/AbC' })
  })
})

describe('toUpdatePayload', () => {
  it('envía solo lo que cambió', () => {
    const original = pedidoToForm(makePedido())
    const editado = { ...original, observaciones: 'Portón azul', productos: [fila('Router', 3, 155000)] }
    expect(toUpdatePayload(editado, original)).toEqual({
      observaciones: 'Portón azul',
      productos: [{ nombre: 'Router', cantidad: 3, precioUnitario: 155000 }],
    })
  })

  it('sin cambios devuelve un objeto vacío', () => {
    const original = pedidoToForm(makePedido())
    expect(toUpdatePayload({ ...original }, original)).toEqual({})
  })

  it('envía el cambio del pago directo, pero nunca el vendedor ni el delivery', () => {
    const original = pedidoToForm(makePedido())
    const editado = { ...original, metodoCobro: 'TRANSFERENCIA_VENDEDOR' as const, vendedorId: '6737a1f0c2b4e8a1d4f00001', repartidorId: '6737a1f0c2b4e8a1d4f00002' }
    expect(toUpdatePayload(editado, original)).toEqual({ pagoDirectoVendedor: true })
  })

  it('un pago mixto se carga en el formulario y envía el monto solo si cambió', () => {
    const original = pedidoToForm(makePedido({ montoTransferencia: 40000 }))
    expect(original).toMatchObject({ metodoCobro: 'MIXTO', montoTransferencia: 40000 })
    expect(toUpdatePayload({ ...original }, original)).toEqual({})
    expect(toUpdatePayload({ ...original, montoTransferencia: 60000 }, original)).toEqual({ montoTransferencia: 60000 })
    expect(toUpdatePayload({ ...original, metodoCobro: 'CONTRAENTREGA' }, original)).toEqual({ pagoDirectoVendedor: false })
  })

  it('conserva el producto del catálogo al editar', () => {
    const pedido = makePedido({ productos: [{ nombre: 'Router', cantidad: 2, precioUnitario: 155000, productoId: '6737d000c2b4e8a1d4f00001', costoUnitario: 100000 }] })
    const original = pedidoToForm(pedido)
    expect(original.productos[0]).toMatchObject({ productoId: '6737d000c2b4e8a1d4f00001', costoUnitario: 100000 })
    expect(toUpdatePayload({ ...original }, original)).toEqual({})
  })
})

describe('crearPedidoSchema', () => {
  it('acepta un pedido válido con el costo vacío', () => {
    expect(crearPedidoSchema().safeParse(valoresValidos()).success).toBe(true)
  })

  it('rechaza un costo con decimales', () => {
    const result = crearPedidoSchema().safeParse(valoresValidos({ productos: [fila('X', 1, 1000, { costoUnitario: 10.5 })] }))
    expect(result.error?.issues.map((issue) => issue.path.join('.'))).toContain('productos.0.costoUnitario')
  })

  it('rechaza productos con cantidad 0 o precio vacío', () => {
    const result = crearPedidoSchema().safeParse(valoresValidos({ productos: [fila('X', 0, Number.NaN)] }))
    expect(result.success).toBe(false)
    const paths = result.error?.issues.map((issue) => issue.path.join('.'))
    expect(paths).toContain('productos.0.cantidad')
    expect(paths).toContain('productos.0.precioUnitario')
  })

  it('limita la transferencia de un pago mixto a la venta más el delivery', () => {
    const errores = (monto: number, envioAparte?: boolean) =>
      crearPedidoSchema(() => 38000, envioAparte)
        .safeParse(valoresValidos({ metodoCobro: 'MIXTO', montoTransferencia: monto }))
        .error?.issues.map((issue) => issue.message) ?? []
    expect(errores(157000)).toEqual([])
    expect(errores(157001)).toEqual(['No puede superar el total que paga el cliente'])
    expect(errores(119001, false)).toEqual(['No puede superar el total que paga el cliente'])
  })

  it('exige la dirección o el link de entrega', () => {
    const result = crearPedidoSchema().safeParse(valoresValidos({ ubicacionEntrega: { direccion: '  ' } }))
    expect(result.error?.issues.map((issue) => issue.path.join('.'))).toContain('ubicacionEntrega.direccion')
  })
})

describe('calcularMontos', () => {
  it('replica las fórmulas del backend', () => {
    // Ejemplo de CU-03: venta 119.000 más el envío (38.000).
    expect(calcularMontos(valoresValidos().productos, 38000)).toEqual({
      totalVenta: 119000,
      costoDelivery: 38000,
      montoTotal: 157000,
      montoARendir: 119000,
      montoTransferencia: 0,
      pagoDirectoVendedor: false,
      totalCosto: null,
    })
  })

  it('el envío se suma al precio: 120.000 a una zona de 20.000 se cobra 140.000', () => {
    expect(calcularMontos([fila('Combo', 1, 120000)], 20000)).toMatchObject({ totalVenta: 120000, montoTotal: 140000, montoARendir: 120000 })
  })

  it('un pedido cargado con el envío incluido conserva su regla', () => {
    // Ejemplo del cliente: vende a 125.000 a Asunción (delivery 25.000).
    expect(calcularMontos([fila('Combo', 1, 125000)], 25000, 'CONTRAENTREGA', Number.NaN, false)).toMatchObject({ montoTotal: 125000, montoARendir: 100000 })
    expect(calcularMontos([fila('Llavero', 1, 2000)], 5000, 'CONTRAENTREGA', Number.NaN, false)).toMatchObject({ montoTotal: 2000, montoARendir: -3000 })
  })

  it('con pago directo al vendedor el delivery no cobra y se descuenta el delivery (CU-11)', () => {
    // Ejemplo de CU-11: venta 50.000 · delivery 25.000.
    expect(calcularMontos([fila('Remera', 1, 50000)], 25000, 'TRANSFERENCIA_VENDEDOR')).toMatchObject({ totalVenta: 50000, montoTransferencia: 75000, montoTotal: 0, montoARendir: -25000 })
  })

  it('en un pago mixto el delivery cobra lo que no se transfirió', () => {
    // 150.000 + delivery 25.000: 100.000 por transferencia al vendedor y 75.000 en efectivo.
    const montos = calcularMontos([fila('Combo', 1, 150000, { costoUnitario: 60000 })], 25000, 'MIXTO', 100000)
    expect(montos).toMatchObject({ montoTransferencia: 100000, montoTotal: 75000, montoARendir: 50000 })
    expect(ganancia(montos, montos.totalCosto)).toBe(90000)
    // Mientras se escribe, un monto vacío o mayor a la venta no da importes imposibles.
    expect(calcularMontos([fila('Combo', 1, 150000)], 25000, 'MIXTO', Number.NaN).montoTotal).toBe(175000)
    expect(calcularMontos([fila('Combo', 1, 150000)], 25000, 'MIXTO', 900000).montoTotal).toBe(0)
  })

  it('suma el costo de los productos que lo tienen y calcula la ganancia (CU-15)', () => {
    const montos = calcularMontos([fila('Remera', 2, 45000, { costoUnitario: 30000 }), fila('Gorra', 1, 29000)], 38000)
    expect(montos.totalCosto).toBe(60000)
    // Venta 119.000 − costo 60.000: el delivery lo paga el cliente aparte.
    expect(ganancia(montos, montos.totalCosto)).toBe(59000)
    expect(ganancia(montos, null)).toBeNull()
  })

  it('la ganancia es la misma, haya cobrado el delivery o el vendedor', () => {
    // 125.000 a Asunción (delivery 25.000 aparte), costo 60.000 → le quedan 65.000.
    const porDelivery = calcularMontos([fila('Combo', 1, 125000, { costoUnitario: 60000 })], 25000)
    expect(ganancia(porDelivery, porDelivery.totalCosto)).toBe(65000)
    const directo = calcularMontos([fila('Combo', 1, 125000, { costoUnitario: 60000 })], 25000, 'TRANSFERENCIA_VENDEDOR')
    expect(ganancia(directo, directo.totalCosto)).toBe(65000)
  })

  it('ignora filas incompletas mientras se escribe', () => {
    expect(calcularMontos([{ cantidad: 2, precioUnitario: Number.NaN }], 25000)).toMatchObject({ montoTotal: 25000, montoARendir: 0 })
  })
})

describe('productos del catálogo general (CU-22)', () => {
  const producto = { _id: '6767d000c2b4e8a1d4f00001', nombre: 'Remera', precioProveedor: 40000, precioSugerido: 90000 }
  const variante = { _id: '6767d000c2b4e8a1d4f00002', nombre: 'Rojo / M', stock: 3 }

  it('arranca en el precio sugerido, con el precio a vendedores como costo y el nombre armado como el servidor', () => {
    expect(lineaCatalogo(producto, variante, 2)).toMatchObject({ nombre: 'Remera - Rojo / M', cantidad: 2, precioUnitario: 90000, costoUnitario: 40000, stockDisponible: 3 })
    expect(lineaCatalogo(producto, { ...variante, nombre: 'Único' }).nombre).toBe('Remera')
  })

  it('al crear manda catalogoId y varianteId, sin nombre ni costo', () => {
    const payload = toCreatePayload(valoresValidos({ productos: [lineaCatalogo(producto, variante, 2), fila('Gorra', 1, 29000)] }))
    expect(payload.productos).toEqual([
      { catalogoId: producto._id, varianteId: variante._id, cantidad: 2, precioUnitario: 90000 },
      { nombre: 'Gorra', cantidad: 1, precioUnitario: 29000 },
    ])
  })

  it('no deja pedir más de lo que hay en stock, y acepta nombres largos del catálogo', () => {
    const errores = (linea: Fila) => crearPedidoSchema().safeParse(valoresValidos({ productos: [linea] })).error?.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`) ?? []
    expect(errores(lineaCatalogo(producto, variante, 4))).toEqual(['productos.0.cantidad: Quedan 3'])
    expect(errores({ ...lineaCatalogo(producto, variante), nombre: 'x'.repeat(230) })).toEqual([])
  })

  it('al editar conserva catalogoId y varianteId de las líneas que ya los tenían', () => {
    const pedido = makePedido({
      productos: [
        { nombre: 'Remera - Rojo / M', cantidad: 2, precioUnitario: 90000, costoUnitario: 40000, catalogoId: producto._id, varianteId: variante._id },
        { nombre: 'Gorra', cantidad: 1, precioUnitario: 29000 },
      ],
    })
    const original = pedidoToForm(pedido)
    // Sin tocar productos no se reenvían (y no se mueve stock).
    expect(toUpdatePayload({ ...original, observaciones: 'Portón azul' }, original)).toEqual({ observaciones: 'Portón azul' })

    const editado = { ...original, productos: original.productos.map((item, index) => (index === 0 ? { ...item, cantidad: 3 } : item)) }
    expect(toUpdatePayload(editado, original).productos).toEqual([
      { catalogoId: producto._id, varianteId: variante._id, cantidad: 3, precioUnitario: 90000 },
      { nombre: 'Gorra', cantidad: 1, precioUnitario: 29000 },
    ])
  })
})
