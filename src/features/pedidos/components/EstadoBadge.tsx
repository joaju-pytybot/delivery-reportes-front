import { Badge } from '@/components/ui/Card'
import { cn } from '@/components/ui/cn'
import { estadoLabels, estadoVisible, type EstadoVisible, type Pedido } from '../types'

const estilos: Record<EstadoVisible, string> = {
  SIN_ASIGNAR: 'bg-celeste-50 text-azul ring-1 ring-inset ring-celeste',
  ASIGNADO: 'bg-naranja-50 text-naranja-700 ring-1 ring-inset ring-naranja/25',
  TOMADO: 'bg-cafe-50 text-cafe ring-1 ring-inset ring-cafe/25',
  ENTREGADO: 'bg-exito-50 text-exito ring-1 ring-inset ring-exito/25',
  CANCELADO: 'bg-apagado-50 text-apagado ring-1 ring-inset ring-apagado/20',
}

const puntos: Record<EstadoVisible, string> = {
  SIN_ASIGNAR: 'bg-azul',
  ASIGNADO: 'bg-naranja',
  TOMADO: 'bg-cafe',
  ENTREGADO: 'bg-exito',
  CANCELADO: 'bg-apagado',
}

/** Estado del pedido, con el nombre y el color de `estadoVisible`. */
export function EstadoBadge({ pedido, className }: { pedido: Pick<Pedido, 'estado' | 'repartidorId'>; className?: string }) {
  const visual = estadoVisible(pedido)
  return (
    <Badge className={cn(estilos[visual], className)}>
      <span className={cn('size-1.5 rounded-full', puntos[visual])} aria-hidden="true" />
      {estadoLabels[visual]}
    </Badge>
  )
}
