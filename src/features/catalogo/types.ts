/**
 * Catálogo general (CU-19/20/21): productos que cualquier vendedor puede vender. Los cargan el
 * admin o un proveedor (CU-32) y son los únicos que puede llevar un pedido.
 */

/** Variante con stock propio (talla, color…). Un producto sin variantes tiene una sola: "Único". */
export interface Variante {
  _id: string
  nombre: string
  stock: number
  /** false = archivada: el vendedor no la ve y no suma en `stockTotal`. */
  activo: boolean
  /** Foto propia, aparte de las del producto (CU-24). */
  foto?: FotoProducto | null
}

/** Foto con URL firmada y temporal (CU-24): tomarla siempre de la última respuesta, no guardarla. */
export interface FotoProducto {
  _id: string
  contentType: string
  /** null si la API no tiene configurado el almacenamiento. */
  url: string | null
  expiraEn: string
}

export interface ProductoGeneral {
  _id: string
  /** Quién lo cargó (CU-32); null = la empresa. */
  proveedorId: string | null
  /** null = la empresa. No viene en APIs anteriores. */
  proveedorNombre?: string | null
  nombre: string
  descripcion: string
  /** Lo que le cuesta a quien lo cargó. Solo llega al ADMIN y al proveedor dueño; null si el proveedor no lo dijo o en productos cargados antes de existir. */
  precioCompra?: number | null
  /** Lo que paga el vendedor por unidad (su costo). null en alguno viejo: no está a la venta hasta que se lo cargue. */
  precioProveedor: number | null
  /** Precio de venta sugerido al cliente; solo referencia. null en productos viejos. */
  precioSugerido: number | null
  /** El vendedor recibe solo las activas; el admin, todas. */
  variantes: Variante[]
  /** La primera es la portada. */
  fotos: FotoProducto[]
  /** false = archivado: el vendedor no lo ve. */
  activo: boolean
  /** De un proveedor: lo archivó un admin, así que él no lo puede reactivar. Solo llega al ADMIN y al dueño. */
  archivadoPorAdmin?: boolean
  /** Suma del stock de las variantes activas. */
  stockTotal: number
  createdAt: string
  updatedAt: string
}

/** Body de POST /catalogo: `stock` (atajo para la variante "Único") o `variantes`, nunca los dos. */
export interface CrearProductoGeneral {
  nombre: string
  descripcion?: string
  /** Obligatorio en los de la empresa; el proveedor lo puede omitir. */
  precioCompra?: number
  precioProveedor: number
  precioSugerido: number
  variantes?: Array<{ nombre: string; stock: number }>
  stock?: number
}

/** Body de PATCH /catalogo/:id: variantes y stock tienen sus propios endpoints. */
export type EditarProductoGeneral = Partial<Pick<ProductoGeneral, 'nombre' | 'descripcion' | 'activo'>> & {
  precioProveedor?: number
  /** null lo borra: solo en los de un proveedor. */
  precioCompra?: number | null
  precioSugerido?: number
}

export interface CatalogoFiltros {
  q?: string
  /** Id de quien lo cargó, o 'empresa'. */
  proveedorId?: string
  /** Solo para el ADMIN y el PROVEEDOR (que recibe siempre los suyos): el vendedor recibe lo que está a la venta. */
  activo?: boolean
  pagina?: number
  limite?: number
}

/** Nombre de la variante que crea el backend para un producto sin talla ni color. */
export const VARIANTE_UNICA = 'Único'
export const MAX_VARIANTES = 100
export const MAX_STOCK = 1_000_000

/**
 * CU-27. COMPRA suma stock e inversión; INGRESO, solo stock: lo dejó un proveedor en consignación (CU-32); INICIAL es lo comprado antes de que existiera este registro;
 * PERDIDA saca stock pero la plata sigue invertida; CORRECCION saca unidades que nunca se compraron.
 */
export type TipoMovimiento = 'COMPRA' | 'INGRESO' | 'INICIAL' | 'PERDIDA' | 'CORRECCION'
export type MotivoBaja = Extract<TipoMovimiento, 'PERDIDA' | 'CORRECCION'>

export interface Movimiento {
  _id: string
  tipo: TipoMovimiento
  /** Negativas en PERDIDA y CORRECCION. */
  unidades: number
  costoUnitario: number
  /** Lo que suma (o resta) a la inversión; 0 en una pérdida. */
  inversion: number
  /** null en la inversión inicial, que es de todo el producto. */
  varianteId: string | null
  varianteNombre: string | null
  fecha: string
  nota: string
  porNombre: string
}

/** GET /catalogo/:id/rentabilidad (ADMIN o el proveedor dueño). Los ingresos son lo que pagan los vendedores por lo entregado. */
export interface Rentabilidad {
  /** Producto de un proveedor (CU-32): los números son de él, antes del fulfillment. No viene en APIs anteriores. */
  consignacion?: boolean
  /** null: producto de un proveedor que no dijo cuánto le cuesta. */
  inversion: number | null
  unidadesCompradas: number
  unidadesPerdidas: number
  entregado: { unidades: number; ingresos: number; ganancia: number; unidadesSinCosto: number }
  enCurso: { unidades: number; ingresos: number }
  /** Ingresos − inversión: negativo es lo que falta recuperar. null sin inversión que comparar. */
  resultado: number | null
  /** Con compras, el precio de compra sale de ellas y no se edita a mano. */
  conCompras: boolean
  /** Producto anterior a este registro: hay que declarar una vez lo que ya se había comprado. */
  inicialPendiente: boolean
  inicialSugerido?: { unidades: number; costoUnitario: number | null }
}

export interface CompraInput {
  unidades: number
  /** Los productos de un proveedor no lo llevan: su stock no es una compra. */
  costoUnitario?: number
  fecha?: string
  nota?: string
}
