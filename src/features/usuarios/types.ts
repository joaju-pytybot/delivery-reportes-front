export const ROLES = ['ADMIN', 'VENDEDOR', 'REPARTIDOR'] as const
export type Rol = (typeof ROLES)[number]

export const rolLabels: Record<Rol, string> = {
  ADMIN: 'Administrador',
  VENDEDOR: 'Vendedor',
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
  /** Solo vendedores (CU-31): lo que la empresa le cobra por cada pedido nuevo. No viene en APIs anteriores. */
  costoFulfillment?: number
  /** Solo vendedores (CU-32): también es proveedor y carga sus productos en el catálogo. No viene en APIs anteriores. */
  puedeCargarProductos?: boolean
  createdAt: string
  updatedAt: string
}

export const esProveedor = (usuario: Pick<Usuario, 'rol' | 'puedeCargarProductos'>) => usuario.rol === 'VENDEDOR' && usuario.puedeCargarProductos === true
