import { z } from 'zod'
import { VARIANTE_UNICA } from '@/features/catalogo/types'
import { toISODate } from '@/lib/format'
import { cobroToPayload, errorTransferencia, metodoCobro, transferido, type MetodoCobro } from './cobro'
import type { CreatePedidoPayload, Pedido, Producto, ProductoPayload, Ubicacion, UpdatePedidoPayload } from './types'
import { normalizarEntrega, UBICACION_RETIRO } from './ubicacion'

const requerido = (max: number, campo = 'Este campo') =>
  z.string().trim().min(1, `${campo} es obligatorio`).max(max, `Máximo ${max} caracteres`)

/**
 * Entrega: un solo campo que acepta una dirección o un link de Google Maps
 * (las coordenadas, si el link las trae, se extraen al armar el payload).
 */
const entregaSchema = z
  .object({ direccion: z.string() })
  .superRefine((value, ctx) => {
    const normalizada = normalizarEntrega(value.direccion)
    if (!normalizada.ok) ctx.addIssue({ code: 'custom', path: ['direccion'], message: normalizada.error })
  })

const entero = (min: number, max: number, campo: string) =>
  z
    .number({ error: `Ingresá ${campo}` })
    .int('Debe ser un número entero')
    .min(min, `Mínimo ${min.toLocaleString('es-PY')}`)
    .max(max, `Máximo ${max.toLocaleString('es-PY')}`)

/** Costo opcional: vacío (NaN) o un entero en guaraníes. */
const costoOpcional = z
  .custom<number>((value) => typeof value === 'number', 'Costo inválido')
  .superRefine((value, ctx) => {
    // z.number() rechaza NaN, que es como MoneyInput representa el campo vacío.
    if (Number.isNaN(value)) return
    if (!Number.isInteger(value)) ctx.addIssue({ code: 'custom', message: 'Debe ser un número entero' })
    else if (value < 0 || value > 1_000_000_000) ctx.addIssue({ code: 'custom', message: 'Entre 0 y 1.000.000.000' })
  })

/**
 * Reglas espejo de POST /pedidos (pedido.validation.ts del backend). El retiro es fijo
 * y vendedorNombre no se envía: el backend usa el nombre del vendedor del pedido.
 * `vendedorId` y `repartidorId` solo los usa el admin al crear ('' = no elegido).
 */
const pedidoBase = z.object({
  zonaId: z.string().min(1, 'Elegí una zona'),
  fechaPedido: z.iso.date('Fecha inválida'),
  nombreCliente: requerido(150, 'El nombre del cliente'),
  contactoCliente: requerido(100, 'El contacto'),
  ubicacionEntrega: entregaSchema,
  productos: z
    .array(
      z
        .object({
          // En las líneas del catálogo general el nombre lo pone el servidor ("Remera - Rojo / M", hasta 233).
          nombre: z.string(),
          cantidad: entero(1, 10_000, 'una cantidad'),
          precioUnitario: entero(0, 1_000_000_000, 'un precio'),
          /** Producto del catálogo del vendedor ('' = escrito a mano). */
          productoId: z.string(),
          costoUnitario: costoOpcional,
          /** Catálogo general (CU-22): producto y variante, siempre juntos ('' = no es del catálogo). */
          catalogoId: z.string(),
          varianteId: z.string(),
          /** Solo para avisar en el front cuántas quedan al elegirla (NaN = no se sabe, p. ej. al editar). */
          stockDisponible: z.custom<number>((value) => typeof value === 'number'),
        })
        .superRefine((item, ctx) => {
          if (item.catalogoId) {
            if (Number.isFinite(item.stockDisponible) && item.cantidad > item.stockDisponible)
              ctx.addIssue({ code: 'custom', path: ['cantidad'], message: item.stockDisponible === 0 ? 'No hay stock' : `Quedan ${item.stockDisponible}` })
            return
          }
          const nombre = requerido(150, 'El producto').safeParse(item.nombre)
          if (!nombre.success) ctx.addIssue({ code: 'custom', path: ['nombre'], message: nombre.error.issues[0].message })
        }),
    )
    .min(1, 'Agregá al menos un producto')
    .max(100, 'Máximo 100 productos'),
  observaciones: z.string().trim().max(2000, 'Máximo 2000 caracteres'),
  /** Cómo paga el cliente (CU-11); en un pago mixto, cuánto le transfiere al vendedor (NaN = vacío). */
  metodoCobro: z.enum(['CONTRAENTREGA', 'TRANSFERENCIA_VENDEDOR', 'MIXTO']),
  montoTransferencia: z.custom<number>((value) => typeof value === 'number', 'Monto inválido'),
  vendedorId: z.string(),
  repartidorId: z.string(),
})

/**
 * Schema del formulario. La transferencia de un pago mixto se limita a lo que paga el cliente, que
 * depende de la tarifa de la zona: `costoDelivery` la busca (undefined = zona sin elegir, sin tope).
 */
export function crearPedidoSchema(costoDelivery: (zonaId: string) => number | undefined = () => undefined, envioAparte = true) {
  return pedidoBase.superRefine((values, ctx) => {
    if (values.metodoCobro !== 'MIXTO') return
    const costo = costoDelivery(values.zonaId)
    const total = costo === undefined ? Number.POSITIVE_INFINITY : calcularMontos(values.productos, costo, 'CONTRAENTREGA', Number.NaN, envioAparte).montoTotal
    const error = errorTransferencia(values.montoTransferencia, total)
    if (error) ctx.addIssue({ code: 'custom', path: ['montoTransferencia'], message: error })
  })
}

export type PedidoFormValues = z.infer<typeof pedidoBase>
type EntregaForm = PedidoFormValues['ubicacionEntrega']

export const CAMPOS_PEDIDO = Object.keys(pedidoBase.shape)

export function productoVacio(): PedidoFormValues['productos'][number] {
  return { nombre: '', cantidad: 1, precioUnitario: Number.NaN, productoId: '', costoUnitario: Number.NaN, catalogoId: '', varianteId: '', stockDisponible: Number.NaN }
}

/**
 * Línea del catálogo general (CU-22): el precio arranca en el sugerido (es libre) y el costo es el
 * precio a vendedores, solo para la vista previa (el servidor pone el suyo).
 */
export function lineaCatalogo(
  producto: { _id: string; nombre: string; precioProveedor: number; precioSugerido: number | null },
  variante: { _id: string; nombre: string; stock: number },
  cantidad = 1,
): PedidoFormValues['productos'][number] {
  return {
    nombre: variante.nombre === VARIANTE_UNICA ? producto.nombre : `${producto.nombre} - ${variante.nombre}`,
    cantidad,
    precioUnitario: producto.precioSugerido ?? Number.NaN,
    productoId: '',
    costoUnitario: producto.precioProveedor,
    catalogoId: producto._id,
    varianteId: variante._id,
    stockDisponible: variante.stock,
  }
}

export function pedidoFormDefaults(): PedidoFormValues {
  return {
    zonaId: '',
    fechaPedido: toISODate(),
    nombreCliente: '',
    contactoCliente: '',
    ubicacionEntrega: { direccion: '' },
    productos: [productoVacio()],
    observaciones: '',
    metodoCobro: 'CONTRAENTREGA',
    montoTransferencia: Number.NaN,
    vendedorId: '',
    repartidorId: '',
  }
}

export function pedidoToForm(pedido: Pedido): PedidoFormValues {
  return {
    zonaId: pedido.zonaId,
    fechaPedido: toISODate(pedido.fechaPedido),
    nombreCliente: pedido.nombreCliente,
    contactoCliente: pedido.contactoCliente,
    ubicacionEntrega: { direccion: pedido.ubicacionEntrega.direccion },
    // Las líneas del catálogo general conservan catalogoId y varianteId: si se reenvían sin ellos, el
    // servidor las toma como escritas a mano y devuelve esas unidades al stock.
    productos: pedido.productos.map(({ nombre, cantidad, precioUnitario, productoId, costoUnitario, catalogoId, varianteId }) => ({
      nombre,
      cantidad,
      precioUnitario,
      productoId: productoId ?? '',
      costoUnitario: costoUnitario ?? Number.NaN,
      catalogoId: catalogoId ?? '',
      varianteId: varianteId ?? '',
      stockDisponible: Number.NaN,
    })),
    observaciones: pedido.observaciones ?? '',
    metodoCobro: metodoCobro(pedido),
    montoTransferencia: metodoCobro(pedido) === 'MIXTO' ? (pedido.montoTransferencia ?? Number.NaN) : Number.NaN,
    // El dueño y la asignación no se editan desde el formulario.
    vendedorId: '',
    repartidorId: '',
  }
}

/** Ubicación de entrega para la API, con las coordenadas del link de Maps si las trae. */
export function entregaToPayload({ direccion }: EntregaForm): Ubicacion {
  const normalizada = normalizarEntrega(direccion)
  // El schema ya validó; el fallback solo cubre llamadas directas sin validar.
  if (!normalizada.ok) return { direccion: direccion.trim() }
  return normalizada.coordenadas ? { direccion: normalizada.direccion, coordenadas: normalizada.coordenadas } : { direccion: normalizada.direccion }
}

function productosToPayload(productos: PedidoFormValues['productos']): ProductoPayload[] {
  return productos.map(({ nombre, cantidad, precioUnitario, productoId, costoUnitario, catalogoId, varianteId }) =>
    // Catálogo general: sin nombre ni costo (los pone el servidor) y nunca con productoId.
    catalogoId && varianteId
      ? { catalogoId, varianteId, cantidad, precioUnitario }
      : {
          nombre: nombre.trim(),
          cantidad,
          precioUnitario,
          ...(productoId ? { productoId } : {}),
          ...(Number.isFinite(costoUnitario) ? { costoUnitario } : {}),
        },
  )
}

/**
 * Arma el body de POST /pedidos. Nunca incluye importes ni estado (los calcula
 * el servidor) y omite los opcionales vacíos, porque la API es estricta.
 */
export function toCreatePayload(values: PedidoFormValues): CreatePedidoPayload {
  const observaciones = values.observaciones.trim()
  return {
    zonaId: values.zonaId,
    fechaPedido: values.fechaPedido,
    nombreCliente: values.nombreCliente.trim(),
    contactoCliente: values.contactoCliente.trim(),
    ubicacionRetiro: UBICACION_RETIRO,
    ubicacionEntrega: entregaToPayload(values.ubicacionEntrega),
    productos: productosToPayload(values.productos),
    ...(observaciones ? { observaciones } : {}),
    ...(values.metodoCobro !== 'CONTRAENTREGA' ? cobroToPayload(values.metodoCobro, values.montoTransferencia) : {}),
    ...(values.vendedorId ? { vendedorId: values.vendedorId } : {}),
    ...(values.repartidorId ? { repartidorId: values.repartidorId } : {}),
  }
}

/** Body de PATCH /pedidos/:id con solo los campos que cambiaron (el retiro no se edita). */
export function toUpdatePayload(values: PedidoFormValues, original: PedidoFormValues): UpdatePedidoPayload {
  const payload: UpdatePedidoPayload = {}
  const changed = <K extends keyof PedidoFormValues>(key: K) => JSON.stringify(values[key]) !== JSON.stringify(original[key])

  if (changed('zonaId')) payload.zonaId = values.zonaId
  if (changed('fechaPedido')) payload.fechaPedido = values.fechaPedido
  if (changed('nombreCliente')) payload.nombreCliente = values.nombreCliente.trim()
  if (changed('contactoCliente')) payload.contactoCliente = values.contactoCliente.trim()
  if (changed('ubicacionEntrega')) payload.ubicacionEntrega = entregaToPayload(values.ubicacionEntrega)
  // El stock disponible es solo informativo: no cuenta como cambio.
  const sinStock = (productos: PedidoFormValues['productos']) => JSON.stringify(productos, (key, value) => (key === 'stockDisponible' ? undefined : value))
  if (sinStock(values.productos) !== sinStock(original.productos))
    payload.productos = productosToPayload(values.productos)
  if (values.observaciones.trim() !== original.observaciones.trim()) payload.observaciones = values.observaciones.trim()
  const cobroCambio =
    values.metodoCobro !== original.metodoCobro || (values.metodoCobro === 'MIXTO' && values.montoTransferencia !== original.montoTransferencia)
  if (cobroCambio) Object.assign(payload, cobroToPayload(values.metodoCobro, values.montoTransferencia))
  return payload
}

const numero = (value: unknown) => (Number.isFinite(value) ? Number(value) : 0)

/**
 * Importes que mostrará el servidor; en el front son solo una vista previa (espejo de
 * calculateAmounts/calculateCost del backend). El envío se suma a la venta, salvo en los pedidos
 * cargados cuando el precio lo incluía (`envioAparte` false). Lo que el cliente le transfiere al vendedor no lo cobra el delivery: cobra el resto, y al vendedor se le rinde lo
 * cobrado − delivery. Si le transfirió todo, el delivery no cobra y a rendir = −delivery.
 */
export function calcularMontos(
  productos: Array<Partial<Producto>>,
  costoDelivery: number,
  metodo: MetodoCobro = 'CONTRAENTREGA',
  transferencia = Number.NaN,
  envioAparte = true,
) {
  const totalVenta = productos.reduce((total, item) => total + numero(item.cantidad) * numero(item.precioUnitario), 0)
  const total = totalVenta + (envioAparte ? costoDelivery : 0)
  const conCosto = productos.filter((item) => Number.isFinite(item.costoUnitario))
  const totalCosto = conCosto.length ? conCosto.reduce((total, item) => total + numero(item.cantidad) * numero(item.costoUnitario), 0) : null
  // Mientras se escribe, el monto del pago mixto se acota al total para no mostrar importes imposibles.
  const montoTransferencia =
    metodo === 'TRANSFERENCIA_VENDEDOR' ? total : metodo === 'MIXTO' ? Math.min(Math.max(numero(transferencia), 0), total) : 0
  const montoTotal = total - montoTransferencia
  return {
    totalVenta,
    costoDelivery,
    montoTransferencia,
    montoTotal,
    montoARendir: montoTotal - costoDelivery,
    pagoDirectoVendedor: metodo === 'TRANSFERENCIA_VENDEDOR',
    totalCosto,
  }
}

/**
 * Ganancia del vendedor, solo si hay costos cargados: lo que le queda (lo que el cliente le
 * transfirió + a rendir) menos el costo de compra. Espejo de sellerProfit del backend.
 */
export function ganancia(
  montos: { totalVenta: number; montoARendir: number; pagoDirectoVendedor?: boolean; montoTransferencia?: number },
  totalCosto: number | null | undefined,
) {
  if (totalCosto === null || totalCosto === undefined) return null
  return transferido(montos) + montos.montoARendir - totalCosto
}
