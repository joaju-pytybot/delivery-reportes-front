import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { pedidoKeys, pedidosApi } from '@/features/pedidos/api'
import { apiFetch } from '@/lib/api/client'

/** CU-23: lo pendiente (o ya liquidado) de un vendedor, sobre sus pedidos entregados y los no recibidos (CU-34). */
export interface SaldoVendedor {
  vendedorId: string
  nombre: string
  contacto: string
  pedidos: number
  /** Parte de `pedidos` que el cliente no recibió: el vendedor debe solo el envío. No viene en APIs anteriores. */
  noRecibidos?: number
  /** Lo que cobró el delivery (montoTotal). */
  cobrado: number
  delivery: number
  montoARendir: number
  /** Lo que el vendedor le debe a la empresa por productos del catálogo general. */
  costoCatalogo: number
  /** Lo que la empresa le cobra por esos pedidos (CU-31). No viene en APIs anteriores. */
  fulfillment?: number
  /** montoARendir − costoCatalogo − fulfillment. Positivo: la empresa le debe; negativo: el vendedor le debe a la empresa. */
  saldo: number
  /** Entregados que no están en nada de lo anterior hasta que el delivery rinda, y lo que van a sumar al saldo. No viene en APIs anteriores. */
  porRendir?: PorRendir
}

export interface PorRendir {
  pedidos: number
  saldo: number
}

export interface Saldos {
  datos: SaldoVendedor[]
  /** aPagar: suma de saldos positivos. aCobrar: suma de los negativos, en positivo. */
  totales: { pedidos: number; aPagar: number; aCobrar: number; porRendir?: PorRendir }
  /** Corte usado (entregado y rendido antes, exclusivo). Hay que reenviarlo tal cual al liquidar. */
  hasta: string
  liquidado: boolean
}

export interface SaldosFiltros {
  /** Solo ADMIN; el vendedor siempre recibe el suyo. */
  vendedorId?: string
  liquidado: boolean
}

/**
 * Liquidar todo lo de un vendedor hasta el corte del reporte, o pedidos puntuales. Deshacer
 * (`liquidado: false`) solo por ids. `fecha` (YYYY-MM-DD) es cuándo se pagó; sin ella, ahora.
 */
export type LiquidacionBody =
  | { vendedorId: string; hasta: string; liquidado: true; fecha?: string }
  | { ids: string[]; liquidado: boolean; fecha?: string }

export const saldosApi = {
  get: ({ vendedorId, liquidado }: SaldosFiltros) => apiFetch<Saldos>('/reportes/saldos-vendedores', { query: { vendedorId, liquidado } }),
  liquidar: (body: LiquidacionBody) => apiFetch<{ actualizados: number }>('/pedidos/liquidacion', { method: 'POST', body }),
}

export const saldosKeys = {
  all: ['saldos'] as const,
  get: (filtros: SaldosFiltros) => ['saldos', filtros] as const,
}

export function useSaldos(filtros: SaldosFiltros) {
  return useQuery({ queryKey: saldosKeys.get(filtros), queryFn: () => saldosApi.get(filtros), placeholderData: keepPreviousData })
}

/** Pedidos que forman el saldo: los entregados y no recibidos del vendedor, pendientes o ya liquidados. */
export const LIMITE_PEDIDOS_SALDO = 100

export function usePedidosSaldo(vendedorId: string, liquidado: boolean, pagina: number) {
  const filtros = { vendedorId, liquidado, pagina, limite: LIMITE_PEDIDOS_SALDO }
  return useQuery({ queryKey: pedidoKeys.list(filtros), queryFn: () => pedidosApi.list(filtros), placeholderData: keepPreviousData })
}

/** Entregados que esperan la rendición del delivery para entrar en el saldo: los más nuevos, hasta el límite. */
export function usePedidosPorRendir(vendedorId: string) {
  const filtros = { vendedorId, saldoPorRendir: true as const, limite: LIMITE_PEDIDOS_SALDO }
  return useQuery({ queryKey: pedidoKeys.list(filtros), queryFn: () => pedidosApi.list(filtros) })
}

export function useLiquidacion() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: saldosApi.liquidar,
    // Después de pagar (o deshacer) se vuelve a pedir el reporte y los pedidos.
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: saldosKeys.all }),
        queryClient.invalidateQueries({ queryKey: pedidoKeys.lists }),
        queryClient.invalidateQueries({ queryKey: ['pedido'] }),
      ]),
  })
}
