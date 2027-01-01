import { Badge } from '@/components/ui/Card'
import { cn } from '@/components/ui/cn'
import { estadoLabels, estadoVisible, type EstadoVisible, type Pedido } from '../types'

const estilos: Record<EstadoVisible, string> = {
  EN_REVISION: 'bg-peligro-50 text-peligro ring-1 ring-inset ring-peligro/25',
  SIN_ASIGNAR: 'bg-celeste-50 text-azul ring-1 ring-inset ring-celeste',
  ASIGNADO: 'bg-naranja-50 text-naranja-700 ring-1 ring-inset ring-naranja/25',
  TOMADO: 'bg-cafe-50 text-cafe ring-1 ring-inset ring-cafe/25',
  ENTREGADO: 'bg-exito-50 text-exito ring-1 ring-inset ring-exito/25',
  NO_RECIBIDO: 'bg-peligro-50 text-peligro ring-1 ring-inset ring-peligro/25',
  CANCELADO: 'bg-apagado-50 text-apagado ring-1 ring-inset ring-apagado/20',
}

/** Estado del pedido, con el nombre y el color de `estadoVisible`. */
export function EstadoBadge({ pedido, className }: { pedido: Pick<Pedido, 'estado' | 'repartidorId' | 'enRevision' | 'noRecibidoAt'>; className?: string }) {
  const visual = estadoVisible(pedido)
  return <Badge className={cn(estilos[visual], className)}>{estadoLabels[visual]}</Badge>
}
