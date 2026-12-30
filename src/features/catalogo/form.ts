import { z } from 'zod'
import { formatGs } from '@/lib/format'
import { MAX_STOCK, MAX_VARIANTES, type CrearProductoGeneral, type EditarProductoGeneral, type ProductoGeneral } from './types'

const precio = (campo: string) =>
  z
    .number({ error: `Ingresá ${campo}` })
    .int('Debe ser un número entero')
    .min(0, 'No puede ser negativo')
    .max(1_000_000_000, 'Máximo 1.000.000.000 Gs')

export const stockSchema = z
  .number({ error: 'Ingresá el stock' })
  .int('Debe ser un número entero')
  .min(0, 'No puede ser negativo')
  .max(MAX_STOCK, `Máximo ${MAX_STOCK.toLocaleString('es-PY')}`)

export const nombreVariante = z.string().trim().min(1, 'Ingresá un nombre').max(80, 'Máximo 80 caracteres')

/** Mismo criterio que la API: "Marron" y "marrón" son el mismo nombre. */
const collator = new Intl.Collator('es', { sensitivity: 'base' })
export const mismoNombre = (a: string, b: string) => collator.compare(a.trim(), b.trim()) === 0

/**
 * Espejo de createCatalogoSchema (CU-19): los tres precios son obligatorios, salvo lo que le cuesta a un
 * proveedor (CU-32), que puede no decirlo. Un producto sin talla ni color lleva solo el stock (la API crea la
 * variante "Único"); si no, una lista de variantes.
 */
const crearProductoSchema = (deProveedor: boolean) => z
  .object({
    nombre: z.string().trim().min(1, 'Ingresá un nombre').max(150, 'Máximo 150 caracteres'),
    descripcion: z.string().trim().max(2000, 'Máximo 2000 caracteres'),
    // Vacío es NaN. Va acá y no en superRefine, que no corre si falta otro campo: así se marcan todos juntos.
    precioCompra: deProveedor ? precio('tu costo').or(z.nan()) : precio('el precio de compra'),
    precioProveedor: precio('el precio para los vendedores'),
    precioSugerido: precio('el precio sugerido'),
    conVariantes: z.boolean(),
    stock: z.number(),
    variantes: z.array(z.object({ nombre: z.string(), stock: z.number() })),
  })
  .superRefine((values, ctx) => {
    if (!values.conVariantes) {
      const stock = stockSchema.safeParse(values.stock)
      if (!stock.success) ctx.addIssue({ code: 'custom', path: ['stock'], message: stock.error.issues[0].message })
      return
    }
    if (values.variantes.length === 0) ctx.addIssue({ code: 'custom', path: ['variantes'], message: 'Agregá al menos una variante' })
    if (values.variantes.length > MAX_VARIANTES) ctx.addIssue({ code: 'custom', path: ['variantes'], message: `Máximo ${MAX_VARIANTES} variantes` })
    values.variantes.forEach((variante, index) => {
      const nombre = nombreVariante.safeParse(variante.nombre)
      if (!nombre.success) ctx.addIssue({ code: 'custom', path: ['variantes', index, 'nombre'], message: nombre.error.issues[0].message })
      else if (values.variantes.slice(0, index).some((otra) => mismoNombre(otra.nombre, variante.nombre)))
        ctx.addIssue({ code: 'custom', path: ['variantes', index, 'nombre'], message: 'Ya hay una variante con ese nombre' })
      const stock = stockSchema.safeParse(variante.stock)
      if (!stock.success) ctx.addIssue({ code: 'custom', path: ['variantes', index, 'stock'], message: stock.error.issues[0].message })
    })
  })

export const productoGeneralSchema = crearProductoSchema(false)
/** De un proveedor, lo edite él o un admin. */
export const productoProveedorSchema = crearProductoSchema(true)

export type ProductoGeneralValues = z.infer<typeof productoGeneralSchema>

export const CAMPOS_PRODUCTO_GENERAL = ['nombre', 'descripcion', 'precioCompra', 'precioProveedor', 'precioSugerido', 'stock', 'variantes']

export function productoGeneralDefaults(producto?: ProductoGeneral): ProductoGeneralValues {
  return {
    nombre: producto?.nombre ?? '',
    descripcion: producto?.descripcion ?? '',
    // Los productos viejos pueden no tener precio de compra ni sugerido: al editar hay que cargarlos.
    precioCompra: producto?.precioCompra ?? Number.NaN,
    precioProveedor: producto?.precioProveedor ?? Number.NaN,
    precioSugerido: producto?.precioSugerido ?? Number.NaN,
    conVariantes: false,
    stock: 0,
    variantes: [],
  }
}

/** Body de POST /catalogo: solo los campos del contrato (la API rechaza los desconocidos). */
export function toCrearPayload(values: ProductoGeneralValues): CrearProductoGeneral {
  const descripcion = values.descripcion.trim()
  return {
    nombre: values.nombre.trim(),
    ...(descripcion ? { descripcion } : {}),
    ...(Number.isFinite(values.precioCompra) ? { precioCompra: values.precioCompra } : {}),
    precioProveedor: values.precioProveedor,
    precioSugerido: values.precioSugerido,
    ...(values.conVariantes
      ? { variantes: values.variantes.map((variante) => ({ nombre: variante.nombre.trim(), stock: variante.stock })) }
      : { stock: values.stock }),
  }
}

/** Body de PATCH /catalogo/:id con solo lo que cambió (nunca variantes ni stock). */
export function toEditarPayload(values: ProductoGeneralValues, producto: ProductoGeneral): EditarProductoGeneral {
  const payload: EditarProductoGeneral = {}
  const nombre = values.nombre.trim()
  const descripcion = values.descripcion.trim()
  if (nombre !== producto.nombre) payload.nombre = nombre
  if (descripcion !== (producto.descripcion ?? '')) payload.descripcion = descripcion
  const compra = Number.isFinite(values.precioCompra) ? values.precioCompra : null
  if (compra !== (producto.precioCompra ?? null)) payload.precioCompra = compra
  if (values.precioProveedor !== producto.precioProveedor) payload.precioProveedor = values.precioProveedor
  if (values.precioSugerido !== producto.precioSugerido) payload.precioSugerido = values.precioSugerido
  return payload
}

/** Ganancia por unidad de quien lo cargó, la empresa o el proveedor (precio a vendedores − compra); null sin precio de compra. */
export function margenUnidad(producto: Pick<ProductoGeneral, 'precioProveedor' | 'precioCompra'>) {
  return typeof producto.precioCompra === 'number' && producto.precioProveedor !== null ? producto.precioProveedor - producto.precioCompra : null
}

/** Lo que gana el vendedor por unidad si vende al precio sugerido; null sin sugerido. */
export function gananciaVendedor(producto: Pick<ProductoGeneral, 'precioProveedor' | 'precioSugerido'>) {
  return typeof producto.precioSugerido === 'number' && producto.precioProveedor !== null ? producto.precioSugerido - producto.precioProveedor : null
}

/**
 * CU-32: lo que le queda al proveedor de un pedido con una sola unidad. La empresa le cobra el fulfillment una vez por
 * pedido, así que con más unidades le queda más por cada una. `ganancia` es null si no dijo cuánto le cuesta.
 */
export function quedaAlProveedor({ precioProveedor, precioCompra }: { precioProveedor: number; precioCompra?: number | null }, fulfillment: number) {
  const queda = precioProveedor - fulfillment
  return { queda, ganancia: typeof precioCompra === 'number' && Number.isFinite(precioCompra) ? queda - precioCompra : null }
}

/** Sin precio a vendedores no está a la venta. Solo pasa en productos viejos. */
export const sinPrecio = (producto: Pick<ProductoGeneral, 'precioProveedor'>) => producto.precioProveedor === null

/** Producto de un proveedor (CU-32): su stock no es una compra de la empresa y ella no gana un margen, solo el fulfillment. */
export const enConsignacion = (producto: Pick<ProductoGeneral, 'proveedorId'>) => producto.proveedorId !== null

/** Quién cargó el producto. */
export const creadorDe = (producto: Pick<ProductoGeneral, 'proveedorId' | 'proveedorNombre'>) => (producto.proveedorId ? producto.proveedorNombre || 'Proveedor' : 'Empresa')

/** Importe o "—" para los precios que faltan. */
export function formatPrecio(value: number | null | undefined) {
  return typeof value === 'number' ? formatGs(value) : '—'
}
