import type { Movimiento, ProductoGeneral, Rentabilidad } from '@/features/catalogo/types'
import type { Pedido } from '@/features/pedidos/types'
import type { ResumenProveedor, SaldosProveedores, VentaProveedor } from '@/features/proveedores/api'
import type { Rol, Usuario } from '@/features/usuarios/types'
import type { Zona } from '@/features/zonas/api'

export const ids: Record<Rol, string> = {
  ADMIN: '6737a1f0c2b4e8a1d4f00000',
  VENDEDOR: '6737a1f0c2b4e8a1d4f00001',
  REPARTIDOR: '6737a1f0c2b4e8a1d4f00002',
  PROVEEDOR: '6737a1f0c2b4e8a1d4f00003',
}

/** JWT falso con `exp` (solo el payload importa en el front). */
export function makeToken(expiresInSeconds = 3600) {
  const payload = btoa(JSON.stringify({ sub: 'x', exp: Math.floor(Date.now() / 1000) + expiresInSeconds }))
    .replace(/=+$/, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
  return `eyJhbGciOiJIUzI1NiJ9.${payload}.firma`
}

export function makeUsuario(rol: Rol, overrides: Partial<Usuario> = {}): Usuario {
  const nombres: Record<Rol, string> = { ADMIN: 'Ana Admin', VENDEDOR: 'Luciano Benítez', REPARTIDOR: 'Carlos Gómez', PROVEEDOR: 'Distribuidora Sur' }
  return {
    _id: ids[rol],
    nombre: nombres[rol],
    correo: `${rol.toLowerCase()}@example.com`,
    rol,
    contacto: '0981 123 456',
    activo: true,
    createdAt: '2026-11-15T21:00:00.000Z',
    updatedAt: '2026-11-15T21:00:00.000Z',
    ...overrides,
  }
}

export function makeZona(overrides: Partial<Zona> = {}): Zona {
  return {
    _id: '6737b000c2b4e8a1d4f00012',
    nombre: 'Tobatí',
    descripcion: 'Interior, envío por transportadora',
    costoDelivery: 40000,
    requiereTransportadora: true,
    repartidorDefaultId: null,
    activa: true,
    createdAt: '2026-11-15T20:00:00.000Z',
    updatedAt: '2026-11-15T20:00:00.000Z',
    ...overrides,
  }
}

export function makePedido(overrides: Partial<Pedido> = {}): Pedido {
  return {
    _id: '6737c000c2b4e8a1d4f00101',
    numero: 58,
    vendedorId: ids.VENDEDOR,
    vendedorNombre: 'Luciano Benítez',
    vendedorContacto: '0981 123 456',
    fechaPedido: '2026-10-05T03:00:00.000Z',
    repartidorId: null,
    asignadoPor: null,
    zonaId: '6737b000c2b4e8a1d4f00012',
    zonaNombre: 'Tobatí',
    zonaRequiereTransportadora: true,
    nombreCliente: 'P.A NETWORKS',
    contactoCliente: '0985 444 777',
    ubicacionRetiro: { direccion: 'Depósito central, Asunción' },
    ubicacionEntrega: { direccion: 'Ruta 2 km 60, Tobatí' },
    productos: [{ nombre: 'Router', cantidad: 2, precioUnitario: 155000 }],
    costoDelivery: 40000,
    totalVenta: 310000,
    montoTotal: 350000,
    montoARendir: 310000,
    totalCosto: null,
    pagoDirectoVendedor: false,
    estado: 'INICIADO',
    observaciones: '',
    tomadoAt: null,
    entregadoAt: null,
    canceladoAt: null,
    createdAt: '2026-11-15T21:10:00.000Z',
    updatedAt: '2026-11-15T21:10:00.000Z',
    ...overrides,
  }
}

export function paginated<T>(datos: T[]) {
  return { datos, total: datos.length, pagina: 1, limite: 20 }
}

export function makeProductoGeneral(overrides: Partial<ProductoGeneral> = {}): ProductoGeneral {
  return {
    _id: '6767d000c2b4e8a1d4f00001',
    proveedorId: null,
    proveedorNombre: null,
    nombre: 'Remera',
    descripcion: 'Algodón',
    precioCompra: 25000,
    precioProveedor: 40000,
    precioSugerido: 90000,
    variantes: [
      { _id: '6767d000c2b4e8a1d4f00002', nombre: 'Rojo / M', stock: 5, activo: true },
      { _id: '6767d000c2b4e8a1d4f00003', nombre: 'Rojo / L', stock: 0, activo: true },
    ],
    fotos: [],
    activo: true,
    stockTotal: 5,
    createdAt: '2026-12-20T14:00:00.000Z',
    updatedAt: '2026-12-20T14:00:00.000Z',
    ...overrides,
  }
}

/** Compró 10 a 25.000 y vendió 4 a 40.000: falta recuperar 90.000. */
export function makeRentabilidad(overrides: Partial<Rentabilidad> = {}): Rentabilidad {
  return {
    inversion: 250000,
    unidadesCompradas: 10,
    unidadesPerdidas: 0,
    entregado: { unidades: 4, ingresos: 160000, ganancia: 60000, unidadesSinCosto: 0 },
    enCurso: { unidades: 0, ingresos: 0 },
    resultado: -90000,
    conCompras: true,
    inicialPendiente: false,
    ...overrides,
  }
}

export function makeMovimiento(overrides: Partial<Movimiento> = {}): Movimiento {
  return {
    _id: '6767d000c2b4e8a1d4f00050',
    tipo: 'COMPRA',
    unidades: 10,
    costoUnitario: 25000,
    inversion: 250000,
    varianteId: '6767d000c2b4e8a1d4f00002',
    varianteNombre: 'Rojo / M',
    fecha: '2026-12-20T14:00:00.000Z',
    nota: '',
    porNombre: 'Admin',
    ...overrides,
  }
}

/** Dos termos a 80.000 en un pedido entregado y rendido: le quedan 152.500. */
export function makeVenta(overrides: Partial<VentaProveedor> = {}): VentaProveedor {
  return {
    _id: '6737c000c2b4e8a1d4f00201',
    numero: 71,
    fechaPedido: '2026-12-20T03:00:00.000Z',
    estado: 'ENTREGADO',
    noRecibido: false,
    entregadoAt: '2026-12-21T15:00:00.000Z',
    canceladoAt: null,
    productos: [{ catalogoId: '6767d000c2b4e8a1d4f00001', nombre: 'Termo', cantidad: 2, precio: 80000, subtotal: 160000 }],
    unidades: 2,
    monto: 160000,
    fulfillment: 7500,
    saldo: 152500,
    pago: 'porPagar',
    pagadoAt: null,
    ...overrides,
  }
}

export function makeResumenProveedor(overrides: Partial<ResumenProveedor> = {}): ResumenProveedor {
  return {
    proveedor: { _id: ids.PROVEEDOR, nombre: 'Distribuidora Sur', contacto: '0981 123 456', activo: true },
    fulfillment: { porPedido: 7500, porDefecto: 7500, personalizado: false },
    pedidos: { total: 4, enCurso: 1, entregados: 2, cancelados: 1, noRecibidos: 0 },
    enCurso: { unidades: 1, monto: 80000 },
    entregado: { unidades: 3, monto: 240000, fulfillment: 15000, neto: 225000, costo: 150000, ganancia: 75000, unidadesSinCosto: 0 },
    ...overrides,
  }
}

export function makeSaldosProveedores(overrides: Partial<SaldosProveedores> = {}): SaldosProveedores {
  return {
    datos: [
      { proveedorId: ids.PROVEEDOR, nombre: 'Distribuidora Sur', contacto: '0981 123 456', pedidos: 1, monto: 160000, fulfillment: 7500, saldo: 152500, porRendir: { pedidos: 0, saldo: 0 } },
    ],
    totales: { pedidos: 1, aPagar: 152500, aCobrar: 0, porRendir: { pedidos: 0, saldo: 0 } },
    hasta: '2026-12-28T18:00:00.000Z',
    liquidado: false,
    ...overrides,
  }
}
