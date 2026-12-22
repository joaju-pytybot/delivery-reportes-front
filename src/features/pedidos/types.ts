export const ESTADOS = ['INICIADO', 'TOMADO', 'ENTREGADO', 'CANCELADO'] as const
export type Estado = (typeof ESTADOS)[number]

/** Etiquetas visibles de cada estado: cambiar aquí si el negocio prefiere otros nombres. */
export const estadoLabels: Record<Estado, string> = {
  INICIADO: 'Iniciado',
  TOMADO: 'Tomado',
  ENTREGADO: 'Entregado',
  CANCELADO: 'Cancelado',
}

export interface Coordenadas {
  latitud: number
  longitud: number
}

export interface Ubicacion {
  direccion: string
  coordenadas?: Coordenadas | null
}

export interface Producto {
  nombre: string
  cantidad: number
  precioUnitario: number
  /** Costo del vendedor (el precio a vendedores del catálogo); el delivery nunca lo recibe. */
  costoUnitario?: number
  /** Catálogo general (CU-22): siempre juntos. Solo faltan en las líneas viejas, escritas a mano. Hay que reenviarlos al editar. */
  catalogoId?: string
  varianteId?: string
  /** Proveedor de la línea del catálogo general; no llega al delivery. */
  proveedorId?: string | null
  /** Solo ADMIN: lo que le costó a la empresa, fijado al momento de la venta. */
  costoCompraUnitario?: number
}

/**
 * Línea que se envía al crear o editar. Es siempre del catálogo, sin `nombre`: lo pone el servidor junto
 * con el costo y el proveedor. La que va con `nombre` es una línea escrita a mano que un pedido viejo ya
 * tenía: la API la reconoce por el nombre y no acepta nuevas.
 */
export type ProductoPayload = Pick<Producto, 'cantidad' | 'precioUnitario'> &
  ({ catalogoId: string; varianteId: string } | { nombre: string; costoUnitario?: number })

/** Boleta de depósito de la transportadora (CU-17), guardada en R2 y leída con URL firmada. */
export interface Boleta {
  key: string
  contentType: string
  tamano: number
  subidaAt: string
  subidaPor: string
}

/** Rendición (CU-18) o liquidación (CU-23) que un cambio del admin deshizo, con el monto por el que se había cerrado. */
export interface CierreDeshecho {
  at: string
  por: string | null
  monto: number
}

/**
 * CU-26 (solo ADMIN): lo que un admin cambió a mano. EDICION trae los `campos` que cambiaron;
 * ESTADO, de qué estado a cuál y por qué; ASIGNACION solo aparece cuando cambiar el delivery
 * deshizo una rendición (el resto está en el historial de asignaciones).
 */
export interface CambioPedido {
  tipo: 'EDICION' | 'ESTADO' | 'ASIGNACION'
  por: string
  porNombre?: string
  at: string
  campos?: string[]
  estadoAnterior?: Estado
  estadoNuevo?: Estado
  motivo?: string
  entregadoAtAnterior?: string
  rendicionDeshecha?: CierreDeshecho
  liquidacionDeshecha?: CierreDeshecho
}

/** Quién dejó el pedido asignado mientras sigue INICIADO (CU-12/13). */
export type AsignadoPor = 'ADMIN' | 'ZONA' | null

export interface Pedido {
  _id: string
  /** Correlativo; falta en pedidos anteriores a la numeración sin migrar. */
  numero?: number
  vendedorId: string
  vendedorNombre: string
  vendedorContacto?: string
  fechaPedido: string
  repartidorId: string | null
  asignadoPor?: AsignadoPor
  zonaId: string
  zonaNombre: string
  zonaRequiereTransportadora: boolean
  nombreCliente: string
  contactoCliente: string
  ubicacionRetiro: Ubicacion
  ubicacionEntrega: Ubicacion
  productos: Producto[]
  costoDelivery: number
  totalVenta: number
  /**
   * El delivery se suma a la venta. En false (o ausente, en pedidos viejos) el precio lo incluye: esos
   * pedidos conservan su regla. Usar `cobraEnvioAparte` en vez de leerlo directo.
   */
  envioAparte?: boolean
  montoTotal: number
  montoARendir: number
  /** Σ cantidad × costoUnitario; null sin costos cargados. No viene para el delivery. */
  totalCosto?: number | null
  /** Parte de totalCosto que se le debe a la empresa por el catálogo general. No viene para el delivery. */
  totalCostoCatalogo?: number
  /** Solo ADMIN: Σ cantidad × (costoUnitario − costoCompraUnitario) del catálogo general; null sin precio de compra. Puede ser negativa. */
  gananciaEmpresa?: number | null
  /** El cliente le pagó todo al vendedor (CU-11): el delivery no cobra. */
  pagoDirectoVendedor?: boolean
  /** Pago mixto: lo que el cliente le transfirió al vendedor; el delivery cobra el resto (montoTotal). */
  montoTransferencia?: number
  estado: Estado
  observaciones: string
  tomadoAt: string | null
  entregadoAt: string | null
  canceladoAt: string | null
  /** CU-25: por qué se canceló. Los cancelados antes de este cambio llegan con "". */
  motivoCancelacion?: string
  /** Quién canceló (id y nombre); null o ausente en los cancelados viejos. */
  canceladoPor?: string | null
  canceladoPorNombre?: string
  /** Cuándo el delivery rindió lo que cobró (CU-18); null mientras está pendiente. */
  rendidoAt?: string | null
  rendidoPor?: string | null
  /** CU-23: cuándo se le liquidó el saldo al vendedor; null mientras está pendiente. No viene para el delivery. */
  liquidadoAt?: string | null
  liquidadoPor?: string | null
  /** null (o ausente en pedidos viejos) mientras no se subió. */
  boleta?: Boleta | null
  /** CU-26, solo ADMIN: correcciones hechas a mano, de la más vieja a la más nueva. Ausente si no hubo. */
  historialCambios?: CambioPedido[]
  createdAt: string
  updatedAt: string
}

/** Body aceptado por POST /pedidos (el backend rechaza cualquier otro campo). */
export interface CreatePedidoPayload {
  zonaId: string
  vendedorNombre?: string
  fechaPedido?: string
  nombreCliente: string
  contactoCliente: string
  ubicacionRetiro: Ubicacion
  ubicacionEntrega: Ubicacion
  productos: ProductoPayload[]
  observaciones?: string
  /** Todo por transferencia al vendedor, o `montoTransferencia` en un pago mixto: nunca los dos. */
  pagoDirectoVendedor?: boolean
  montoTransferencia?: number
  /** Solo ADMIN (CU-10): el pedido queda a nombre de ese vendedor. */
  vendedorId?: string
  /** Solo ADMIN (CU-12): sin esto se usa el delivery por defecto de la zona. */
  repartidorId?: string
}

/** El dueño y la asignación no se editan por PATCH. */
export type UpdatePedidoPayload = Partial<Omit<CreatePedidoPayload, 'vendedorId' | 'repartidorId'>>

/** Filtros de listado. `desde`/`hasta` son fechas calendario (YYYY-MM-DD) inclusivas. */
export interface PedidoFiltros {
  estado?: Estado
  numero?: number
  zonaId?: string
  /** Solo en curso: INICIADO (asignado o no) o TOMADO. */
  activos?: boolean
  /** Solo los que no tienen delivery; la API lo ignora si viene repartidorId. */
  sinAsignar?: boolean
  desde?: string
  hasta?: string
  vendedorId?: string
  repartidorId?: string
  /** Solo ADMIN (CU-18): entregados ya rendidos (true) o pendientes de rendir (false). */
  rendido?: boolean
  /** CU-23: entregados con el saldo ya liquidado al vendedor (true) o pendiente (false). */
  liquidado?: boolean
  pagina?: number
  limite?: number
}
