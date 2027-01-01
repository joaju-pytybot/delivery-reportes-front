import { cn } from '@/components/ui/cn'
import { textoMotivo } from '../cancelacion'
import type { Pedido } from '../types'

/** Motivo y autor de la cancelación (CU-25); `compacto` lo deja en una línea para las tarjetas. */
export function MotivoCancelacion({ pedido, compacto, className }: { pedido: Pedido; compacto?: boolean; className?: string }) {
  if (pedido.estado !== 'CANCELADO') return null
  const conMotivo = Boolean(pedido.motivoCancelacion?.trim())
  const autor = pedido.canceladoPorNombre?.trim()
  if (compacto) {
    return (
      <p className={cn('truncate text-xs text-gris', className)} title={conMotivo ? pedido.motivoCancelacion : undefined}>
        <span className="font-semibold text-apagado">Motivo:</span> <span className={conMotivo ? undefined : 'italic'}>{textoMotivo(pedido)}</span>
      </p>
    )
  }
  return (
    <div className={cn('space-y-0.5 rounded-xl bg-apagado-50 px-3 py-2 text-sm', className)}>
      <p className="font-semibold text-apagado">{pedido.noRecibidoAt ? 'Por qué no se recibió' : 'Motivo de la cancelación'}</p>
      <p className={cn('whitespace-pre-line text-tinta', !conMotivo && 'italic text-gris')}>{textoMotivo(pedido)}</p>
      {autor && <p className="text-xs text-gris">{pedido.noRecibidoAt ? 'Lo marcó' : 'Canceló'}: {autor}</p>}
    </div>
  )
}
