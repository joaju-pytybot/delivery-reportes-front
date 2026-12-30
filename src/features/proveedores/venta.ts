import type { EstadoVenta, VentaProveedor } from './api'

export const estadoVentaLabels: Record<EstadoVenta, string> = {
  enCurso: 'En curso',
  entregado: 'Entregado',
  noRecibido: 'No recibido',
  cancelado: 'Cancelado',
}

export function estadoVenta({ estado, noRecibido }: Pick<VentaProveedor, 'estado' | 'noRecibido'>): EstadoVenta {
  if (noRecibido) return 'noRecibido'
  if (estado === 'ENTREGADO') return 'entregado'
  return estado === 'CANCELADO' ? 'cancelado' : 'enCurso'
}

export interface PagoProveedor {
  pagadoAt: string
  ventas: VentaProveedor[]
  saldo: number
}

/** Agrupa lo pagado por pago (mismo pagadoAt), del más reciente al más viejo. */
export function agruparPagos(ventas: VentaProveedor[]): PagoProveedor[] {
  const grupos = new Map<string, VentaProveedor[]>()
  for (const venta of ventas) {
    if (!venta.pagadoAt) continue
    grupos.set(venta.pagadoAt, [...(grupos.get(venta.pagadoAt) ?? []), venta])
  }
  return [...grupos.entries()]
    .map(([pagadoAt, lista]) => ({ pagadoAt, ventas: lista, saldo: lista.reduce((total, venta) => total + venta.saldo, 0) }))
    .sort((a, b) => b.pagadoAt.localeCompare(a.pagadoAt))
}
