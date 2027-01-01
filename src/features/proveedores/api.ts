import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Estado } from '@/features/pedidos/types'
import type { PorRendir } from '@/features/saldos/api'
import { apiFetch } from '@/lib/api/client'
import { finDiaExclusivoISO, inicioDiaISO } from '@/lib/format'
import type { Paginated } from '@/lib/types'

/**
 * CU-32: lo que cada proveedor vendió y lo que se le debe. No ve pedidos: solo sus productos en cada uno, sin
 * datos del cliente ni del vendedor. El admin ve lo de cualquiera e indica siempre `proveedorId`.
 */
export type EstadoVenta = 'enCurso' | 'entregado' | 'noRecibido' | 'cancelado'
/** porRendir: entregado, pero el delivery todavía no rindió. porPagar: ya está en el saldo. */
export type PagoVenta = 'porRendir' | 'porPagar' | 'pagado'

export interface VentaProveedor {
  _id: string
  numero?: number
  fechaPedido: string
  estado: Estado
  noRecibido: boolean
  entregadoAt: string | null
  canceladoAt: string | null
  productos: Array<{ catalogoId: string; nombre: string; cantidad: number; precio: number; subtotal: number }>
  unidades: number
  /** Lo que valen sus productos en el pedido (lo que paga el vendedor). */
  monto: number
  /** Lo que le cobra la empresa por el pedido; 0 si se canceló. */
  fulfillment: number
  /** monto − fulfillment; 0 si se canceló. Negativo: lo debe el proveedor. */
  saldo: number
  /** null mientras no se entregó. */
  pago: PagoVenta | null
  pagadoAt: string | null
  /** Solo para el ADMIN. */
  vendedorNombre?: string
}

export interface VentasFiltros {
  proveedorId?: string
  estado?: EstadoVenta
  pago?: PagoVenta
  /** Días calendario (YYYY-MM-DD) del pedido, los dos incluidos. */
  desde?: string
  hasta?: string
  pagina?: number
  limite?: number
}

type Rango = Pick<VentasFiltros, 'desde' | 'hasta'>

export interface ResumenProveedor {
  proveedor: { _id: string; nombre: string; contacto: string; activo: boolean }
  fulfillment: { porPedido: number; porDefecto: number; personalizado: boolean }
  pedidos: { total: number; enCurso: number; entregados: number; cancelados: number; noRecibidos: number }
  enCurso: { unidades: number; monto: number }
  entregado: {
    unidades: number
    monto: number
    fulfillment: number
    /** monto − fulfillment. */
    neto: number
    /** Con el costo que tenía cargado cada producto al venderse. */
    costo: number
    ganancia: number
    /** Vendidas sin costo cargado: no están en `costo`. */
    unidadesSinCosto: number
  }
}

export interface SaldoProveedor {
  proveedorId: string
  nombre: string
  contacto: string
  pedidos: number
  monto: number
  fulfillment: number
  /** monto − fulfillment. Positivo: la empresa le debe; negativo: el proveedor le debe a la empresa. */
  saldo: number
  porRendir: PorRendir
}

export interface SaldosProveedores {
  datos: SaldoProveedor[]
  totales: { pedidos: number; aPagar: number; aCobrar: number; porRendir: PorRendir }
  /** Corte usado: hay que reenviarlo tal cual al pagar. */
  hasta: string
  liquidado: boolean
}

/** Todo lo del saldo hasta el corte del reporte, o pedidos puntuales. Deshacer, solo por ids. */
export type LiquidacionProveedorBody = { proveedorId: string; fecha?: string } & ({ hasta: string; liquidado: true } | { ids: string[]; liquidado: boolean })

const fechas = ({ desde, hasta }: Rango) => ({
  desde: desde ? inicioDiaISO(desde) : undefined,
  hasta: hasta ? finDiaExclusivoISO(hasta) : undefined,
})

export const proveedoresApi = {
  ventas: (filtros: VentasFiltros) => apiFetch<Paginated<VentaProveedor>>('/proveedores/ventas', { query: { ...filtros, ...fechas(filtros) } }),
  resumen: (proveedorId: string | undefined, rango: Rango) => apiFetch<ResumenProveedor>('/proveedores/resumen', { query: { proveedorId, ...fechas(rango) } }),
  saldos: (filtros: { proveedorId?: string; liquidado: boolean }) => apiFetch<SaldosProveedores>('/proveedores/saldos', { query: filtros }),
  liquidar: (body: LiquidacionProveedorBody) => apiFetch<{ actualizados: number }>('/proveedores/liquidacion', { method: 'POST', body }),
}

/** Cuelgan de 'saldos': cualquier cambio de un pedido o de una rendición ya refresca esa clave. */
export const proveedorKeys = { all: ['saldos', 'proveedores'] as const }

export function useVentasProveedor(filtros: VentasFiltros) {
  return useQuery({ queryKey: [...proveedorKeys.all, 'ventas', filtros], queryFn: () => proveedoresApi.ventas(filtros), placeholderData: keepPreviousData })
}

export function useResumenProveedor(proveedorId: string | undefined, rango: Rango) {
  return useQuery({
    queryKey: [...proveedorKeys.all, 'resumen', proveedorId, rango],
    queryFn: () => proveedoresApi.resumen(proveedorId, rango),
    // Al cambiar las fechas quedan los números anteriores; los de otro proveedor, no.
    placeholderData: (previo, anterior) => (anterior?.queryKey[3] === proveedorId ? previo : undefined),
  })
}

export function useSaldosProveedores(filtros: { proveedorId?: string; liquidado: boolean }) {
  return useQuery({ queryKey: [...proveedorKeys.all, 'saldo', filtros], queryFn: () => proveedoresApi.saldos(filtros), placeholderData: keepPreviousData })
}

export function useLiquidacionProveedor() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: proveedoresApi.liquidar,
    onSettled: () => Promise.all([queryClient.invalidateQueries({ queryKey: proveedorKeys.all }), queryClient.invalidateQueries({ queryKey: ['pedido'] })]),
  })
}
