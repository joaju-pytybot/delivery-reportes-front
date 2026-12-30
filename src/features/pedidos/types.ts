export const ESTADOS = ['INICIADO', 'TOMADO', 'ENTREGADO', 'CANCELADO'] as const
export type Estado = (typeof ESTADOS)[number]

/**
 * Lo que ve el usuario. La API guarda INICIADO con o sin delivery, o retenido; en pantalla son pasos distintos:
 * "En revisión" (CU-33), "Sin asignar" y "Asignado". CANCELADO también se separa: "No recibido" es cuando el
 * delivery hizo el viaje (CU-34). Ver `estadoVisible`.
 */
export const ESTADOS_VISIBLES = ['EN_REVISION', 'SIN_ASIGNAR', 'ASIGNADO', 'TOMADO', 'ENTREGADO', 'NO_RECIBIDO', 'CANCELADO'] as const
export type EstadoVisible = (typeof ESTADOS_VISIBLES)[number]

/** Etiquetas visibles de cada estado: cambiar aquí si el negocio prefiere otros nombres. */
export const estadoLabels: Record<EstadoVisible, string> = {
  EN_REVISION: 'En revisión',
  SIN_ASIGNAR: 'Sin asignar',
  ASIGNADO: 'Asignado',
  TOMADO: 'Tomado',
  ENTREGADO: 'Entregado',
  NO_RECIBIDO: 'No recibido',
  CANCELADO: 'Cancelado',
}

/** Lo que decide el estado que se muestra. */
type ConEstado = Pick<Pedido, 'estado' | 'repartidorId' | 'enRevision' | 'noRecibidoAt'>

/** Única regla para pasar del estado de la API al que se muestra. */
export function estadoVisible({ estado, repartidorId, enRevision, noRecibidoAt }: ConEstado): EstadoVisible {
  if (estado === 'CANCELADO' && noRecibidoAt) return 'NO_RECIBIDO'
  if (estado !== 'INICIADO') return estado
  if (enRevision) return 'EN_REVISION'
  return repartidorId ? 'ASIGNADO' : 'SIN_ASIGNAR'
}

/** Nombre del estado del pedido tal como se muestra en toda la app. */
export const etiquetaEstado = (pedido: ConEstado) => estadoLabels[estadoVisible(pedido)]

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
  /** Solo ADMIN: lo que le costó a la empresa (o al proveedor, si lo dijo), fijado al momento de la venta. */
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
  /** CU-34: si antes y después del cambio figuraba como no recibido. Solo vienen cuando alguno lo es. */
  noRecibidoAnterior?: boolean
  noRecibidoNuevo?: boolean
  /** El motivo que tenía la cancelación, si solo cambió lo del viaje. */
  motivoAnterior?: string
  entregadoAtAnterior?: string
  rendicionDeshecha?: CierreDeshecho
  liquidacionDeshecha?: CierreDeshecho
  pagoDeliveryDeshecho?: CierreDeshecho
  /** CU-32: los pagos a proveedores que el cambio deshizo. */
  pagosProveedorDeshechos?: Array<CierreDeshecho & { proveedorId: string }>
}

/** Quién dejó el pedido asignado mientras sigue INICIADO (CU-12/13). */
export type AsignadoPor = 'ADMIN' | 'ZONA' | null

export interface Asignacion {
  /** null: se le sacó el delivery. */
  repartidorId: string | null
  por: string
  at: string
}

/**
 * Desde cuándo lo tiene asignado su delivery actual. Volver a elegir al mismo no cuenta como una
 * asignación nueva. undefined si no se sabe (sin historial) o si no tiene delivery.
 */
export function fechaAsignacion({ repartidorId, historialAsignaciones = [] }: Pick<Pedido, 'repartidorId' | 'historialAsignaciones'>) {
  if (!repartidorId) return undefined
  const anterior = historialAsignaciones.findLastIndex((asignacion) => asignacion.repartidorId !== repartidorId)
  return historialAsignaciones[anterior + 1]?.at
}

/** CU-32: lo que le corresponde a un proveedor por sus productos en el pedido, y si ya se le pagó. */
export interface ParteProveedor {
  proveedorId: string
  /** Σ cantidad × costoUnitario de sus líneas. */
  monto: number
  /** Lo que le cobra la empresa por el pedido, aparte de lo que paga el vendedor. */
  fulfillment: number
  liquidadoAt?: string | null
  liquidadoPor?: string | null
}

export interface Pedido {
  _id: string
  /** Correlativo; falta en pedidos anteriores a la numeración sin migrar. */
  numero?: number
  vendedorId: string
  vendedorNombre: string
  vendedorContacto?: string
  fechaPedido: string
  repartidorId: string | null
  /** Quién lo lleva, para contactarlo. Solo en el detalle, para el vendedor y el admin; null sin delivery. */
  repartidor?: { nombre: string; contacto: string; activo: boolean } | null
  asignadoPor?: AsignadoPor
  /** Cada cambio de delivery, del más viejo al más nuevo. No viene para el delivery ni en pedidos viejos. */
  historialAsignaciones?: Asignacion[]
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
  /** CU-31: lo que la empresa le cobra al vendedor por el pedido, fijado al crearlo. Ausente en los anteriores (no pagan) y para el delivery. */
  costoFulfillment?: number
  /** Solo ADMIN: Σ cantidad × (costoUnitario − costoCompraUnitario) de los productos propios de la empresa; null sin precio de compra. Puede ser negativa. */
  gananciaEmpresa?: number | null
  /** CU-32, solo ADMIN: una parte por cada proveedor con productos en el pedido. Vacío o ausente si no hay. */
  proveedores?: ParteProveedor[]
  /** El cliente le pagó todo al vendedor (CU-11): el delivery no cobra. */
  pagoDirectoVendedor?: boolean
  /** Pago mixto: lo que el cliente le transfirió al vendedor; el delivery cobra el resto (montoTotal). */
  montoTransferencia?: number
  estado: Estado
  /** CU-33: INICIADO, pero retenido sin delivery porque el cliente ya pidió el producto a otro vendedor. Decide un admin. */
  enRevision?: boolean
  observaciones: string
  tomadoAt: string | null
  entregadoAt: string | null
  canceladoAt: string | null
  /** CU-25: por qué se canceló. Los cancelados antes de este cambio llegan con "". */
  motivoCancelacion?: string
  /** Quién canceló (id y nombre); null o ausente en los cancelados viejos. */
  canceladoPor?: string | null
  canceladoPorNombre?: string
  /**
   * CU-34, solo en CANCELADO: el delivery fue hasta el cliente y no se lo recibieron. El vendedor debe el envío
   * (costoDelivery) y nada más; al tercerizado se le paga el viaje.
   */
  noRecibidoAt?: string | null
  /** Cuándo el delivery rindió lo que cobró (CU-18); null mientras está pendiente. */
  rendidoAt?: string | null
  rendidoPor?: string | null
  /** Cuándo se registró la rendición (`rendidoAt` puede ser un día anterior): desde ahí cuenta en el saldo. No viene en las viejas. */
  rendicionRegistradaAt?: string | null
  /**
   * CU-28, solo ADMIN. Se fijan al entregar: si lo llevó un tercerizado y cuánto se le paga por el envío
   * (null: la zona no tenía tarifa). `pagoDeliveryAt` es cuándo se le pagó; null mientras está pendiente.
   */
  tercerizado?: boolean
  pagoDelivery?: number | null
  pagoDeliveryAt?: string | null
  pagoDeliveryPor?: string | null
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
  /** NO_RECIBIDO se traduce a CANCELADO + noRecibido; CANCELADO solo los trae todos. EN_REVISION, SIN_ASIGNAR y ASIGNADO se traducen a INICIADO + enRevision o sinAsignar al llamar a la API (`toListQuery`). */
  estado?: Estado | EstadoVisible
  numero?: number
  zonaId?: string
  /** Solo en curso: INICIADO (asignado o no) o TOMADO. */
  activos?: boolean
  /** CU-34: solo los no recibidos (true) o el resto (false). */
  noRecibido?: boolean
  /** Solo los que no tienen delivery; la API lo ignora si viene repartidorId. */
  sinAsignar?: boolean
  desde?: string
  hasta?: string
  vendedorId?: string
  repartidorId?: string
  /** Solo ADMIN (CU-18): entregados ya rendidos (true) o pendientes de rendir (false). */
  rendido?: boolean
  /** Solo ADMIN (CU-28): viajes de tercerizados con su envío ya pagado (true) o sin pagar (false). */
  envioPagado?: boolean
  /** CU-23: entregados y no recibidos con el saldo ya liquidado al vendedor (true) o pendiente (false). */
  liquidado?: boolean
  /** CU-23: entregados que entran en el saldo del vendedor recién cuando el delivery rinda. `liquidado` no los trae. */
  saldoPorRendir?: true
  pagina?: number
  limite?: number
}
