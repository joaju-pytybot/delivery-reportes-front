import { FlipCounter } from '@/components/ui/FlipCounter'
import { cn } from '@/components/ui/cn'
import { useUsuario } from '@/features/auth/useAuth'
import type { Rol } from '@/features/usuarios/types'
import { usePedidos } from '../api'

/** El total ya viene recortado por rol desde la API: el vendedor cuenta los suyos, el delivery los que entregó. El proveedor no ve pedidos. */
const etiquetas: Partial<Record<Rol, string>> = {
  VENDEDOR: 'Pedidos tuyos entregados',
  REPARTIDOR: 'Entregas que hiciste',
  ADMIN: 'Pedidos entregados',
}

/**
 * Total de pedidos entregados como contador de fichas. Usa GET /pedidos con `limite: 1`
 * (solo importa `total`) y comparte la clave 'pedidos': cada entrega lo refresca y gira.
 */
export function ContadorEntregados({ className }: { className?: string }) {
  const etiqueta = etiquetas[useUsuario().rol] ?? 'Pedidos entregados'
  const query = usePedidos({ estado: 'ENTREGADO', limite: 1 }, { refetchInterval: 60_000 })
  const total = query.data?.total

  if (query.isError) return null

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <p className="text-xs font-semibold tracking-wide text-gris uppercase">{etiqueta}</p>
      <FlipCounter value={total ?? 0} className="text-2xl sm:text-3xl" />
      <span className="sr-only">{total === undefined ? 'Cargando…' : `${total.toLocaleString('es-PY')} ${etiqueta.toLowerCase()}`}</span>
    </div>
  )
}
