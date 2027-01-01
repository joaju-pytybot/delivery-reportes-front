export const ROLES = ['ADMIN', 'VENDEDOR', 'PROVEEDOR', 'REPARTIDOR'] as const
export type Rol = (typeof ROLES)[number]

export const rolLabels: Record<Rol, string> = {
  ADMIN: 'Administrador',
  VENDEDOR: 'Vendedor',
  PROVEEDOR: 'Proveedor',
  REPARTIDOR: 'Delivery',
}

export type EstadoCuenta = 'PENDIENTE' | 'ACEPTADA' | 'RECHAZADA'

export interface Usuario {
  _id: string
  nombre: string
  correo: string
  rol: Rol
  contacto: string
  activo: boolean
  /** Si un admin la dejó entrar. Sin aceptar, `activo` siempre es false. No viene en APIs anteriores (= aceptada). */
  estadoCuenta?: EstadoCuenta
  /** Solo deliverys (CU-28): cobra por envío la tarifa de la zona en vez de un salario. No viene en APIs anteriores. */
  tercerizado?: boolean
  /** Vendedores (CU-31) y proveedores (CU-32): lo que la empresa le cobra por cada pedido nuevo, suyo o con sus productos. No viene en APIs anteriores. */
  costoFulfillment?: number
  createdAt: string
  updatedAt: string
}
