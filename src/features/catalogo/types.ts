/**
 * Catálogo general (CU-19/20/21): productos de la empresa que cualquier vendedor puede vender.
 * No confundir con `/productos` (ProductoCatalogo), la lista privada de cada vendedor (CU-15).
 */

/** Variante con stock propio (talla, color…). Un producto sin variantes tiene una sola: "Único". */
export interface Variante {
  _id: string
  nombre: string
  stock: number
  /** false = archivada: el vendedor no la ve y no suma en `stockTotal`. */
  activo: boolean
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
  /** null = la empresa (por ahora siempre). */
  proveedorId: string | null
  nombre: string
  descripcion: string
  /** Lo que le cuesta a la empresa. Solo llega al ADMIN; null en productos cargados antes de existir. */
  precioCompra?: number | null
  /** Lo que paga el vendedor por unidad (su costo). */
  precioProveedor: number
  /** Precio de venta sugerido al cliente; solo referencia. null en productos viejos. */
  precioSugerido: number | null
  /** El vendedor recibe solo las activas; el admin, todas. */
  variantes: Variante[]
  /** La primera es la portada. */
  fotos: FotoProducto[]
  /** false = archivado: el vendedor no lo ve. */
  activo: boolean
  /** Suma del stock de las variantes activas. */
  stockTotal: number
  createdAt: string
  updatedAt: string
}

/** Body de POST /catalogo: `stock` (atajo para la variante "Único") o `variantes`, nunca los dos. */
export interface CrearProductoGeneral {
  nombre: string
  descripcion?: string
  precioCompra: number
  precioProveedor: number
  precioSugerido: number
  variantes?: Array<{ nombre: string; stock: number }>
  stock?: number
}

/** Body de PATCH /catalogo/:id: variantes y stock tienen sus propios endpoints. */
export type EditarProductoGeneral = Partial<Pick<ProductoGeneral, 'nombre' | 'descripcion' | 'precioProveedor' | 'activo'>> & {
  precioCompra?: number
  precioSugerido?: number
}

export interface CatalogoFiltros {
  q?: string
  /** Solo tiene efecto para el ADMIN. */
  activo?: boolean
  pagina?: number
  limite?: number
}

/** Nombre de la variante que crea el backend para un producto sin talla ni color. */
export const VARIANTE_UNICA = 'Único'
export const MAX_VARIANTES = 100
export const MAX_STOCK = 1_000_000
