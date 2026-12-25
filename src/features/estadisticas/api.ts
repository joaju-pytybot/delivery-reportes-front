import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { apiFetch } from '@/lib/api/client'

export const AGRUPACIONES = ['dia', 'semana', 'mes'] as const
export type Agrupacion = (typeof AGRUPACIONES)[number]

export interface EstadisticasQuery {
  /** Días calendario en Paraguay (YYYY-MM-DD), ambos incluidos. */
  desde: string
  hasta: string
  agrupar: Agrupacion
}

export interface PeriodoEstadisticas {
  desde: string
  hasta: string
  /** Por fecha de pedido, en cualquier estado (también cancelados). */
  pedidos: number
  /** Por fecha de entrega. */
  entregados: number
}

export interface Estadisticas extends EstadisticasQuery {
  totales: { pedidos: number; entregados: number }
  /** Todos los períodos del rango en orden, también los que no tuvieron movimiento. */
  datos: PeriodoEstadisticas[]
}

/** CU-29 (ADMIN, o VENDEDOR con los suyos): pedidos y entregados por día, semana o mes. */
export function useEstadisticas(query: EstadisticasQuery, enabled = true) {
  return useQuery({
    queryKey: ['estadisticas', query],
    queryFn: () => apiFetch<Estadisticas>('/reportes/estadisticas', { query: { ...query } }),
    placeholderData: keepPreviousData,
    enabled,
  })
}
