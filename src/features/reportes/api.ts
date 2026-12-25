import { apiRequest } from '@/lib/api/client'

/**
 * Qué pedidos entran al reporte (CU-05): entregado = falta que el delivery rinda; cerrado = ya rendido
 * (CU-18); pendiente = sin asignar, asignados y tomados (por fecha del pedido); cancelado = con su motivo.
 */
export const ESTADOS_REPORTE = ['pendiente', 'entregado', 'cerrado', 'cancelado'] as const
export type EstadoReporte = (typeof ESTADOS_REPORTE)[number]

export const estadoReporteLabels: Record<EstadoReporte, string> = {
  pendiente: 'Pendientes',
  entregado: 'Entregados (falta rendir)',
  cerrado: 'Cerrados (rendidos)',
  cancelado: 'Cancelados',
}

/** Los mismos que usa la API cuando no se envía `estados`. */
export const ESTADOS_REPORTE_POR_DEFECTO: readonly EstadoReporte[] = ['entregado', 'cerrado', 'cancelado']

export interface ReporteQuery {
  /** Días calendario en Paraguay (YYYY-MM-DD), ambos incluidos. */
  desde: string
  hasta: string
  /** Se envía como lista separada por comas; vacío o ausente = los de por defecto. */
  estados?: EstadoReporte[]
  zonaId?: string
  vendedorId?: string
  repartidorId?: string
}

/** PDF (por defecto en la API) o planilla Excel (CU-16). */
export type FormatoReporte = 'pdf' | 'xlsx'

export function nombreReporte({ desde, hasta }: Pick<ReporteQuery, 'desde' | 'hasta'>, formato: FormatoReporte = 'pdf') {
  return `reporte-${desde}_${hasta}.${formato}`
}

/** Query string de GET /reportes/mensual: omite los filtros vacíos (la API rechaza campos desconocidos). */
export function toReporteQuery({ estados, ...query }: ReporteQuery, formato: FormatoReporte = 'pdf') {
  return {
    ...query,
    ...(estados?.length ? { estados: ESTADOS_REPORTE.filter((estado) => estados.includes(estado)).join(',') } : {}),
    // Sin `formato` la API devuelve PDF: solo se envía para Excel.
    ...(formato === 'xlsx' ? { formato } : {}),
  }
}

/** Toma el filename de Content-Disposition; si no viene, usa el nombre estándar. */
export function filenameDesdeHeader(header: string | null, fallback: string) {
  const match = header?.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i)
  return match ? decodeURIComponent(match[1]) : fallback
}

/** GET /reportes/mensual devuelve un PDF o un .xlsx binario; los errores vienen en JSON (apiRequest los convierte en ApiError). */
export async function descargarReporte(query: ReporteQuery, formato: FormatoReporte = 'pdf') {
  const response = await apiRequest('/reportes/mensual', { query: toReporteQuery(query, formato) })
  const blob = await response.blob()
  const filename = filenameDesdeHeader(response.headers.get('Content-Disposition'), nombreReporte(query, formato))
  guardarArchivo(blob, filename)
  return filename
}

function guardarArchivo(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  // Dar tiempo al navegador a iniciar la descarga antes de liberar el blob.
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
}
