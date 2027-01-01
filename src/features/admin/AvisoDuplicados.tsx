import { ButtonLink } from '@/components/ui/Button'
import { Icon } from '@/components/ui/Icon'
import { useDuplicados } from '@/features/pedidos/api'

/** CU-33: avisa en Pedidos que hay clientes con el mismo producto pedido más de una vez. */
export function AvisoDuplicados() {
  const { total = 0, datos = [] } = useDuplicados().data ?? {}
  // Un mismo pedido puede estar en dos grupos.
  const retenidos = new Set(datos.flatMap(({ pedidos }) => pedidos.filter(({ enRevision }) => enRevision).map(({ _id }) => _id))).size
  return (
    // Siempre montado, como el aviso de cuentas: los lectores de pantalla anuncian lo que aparece adentro.
    <div aria-live="polite">
      {total > 0 && (
        <div className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl border border-naranja/25 bg-naranja-50 px-4 py-3 text-naranja-700">
          <Icon name="alert" className="size-5 shrink-0" />
          <p className="min-w-0 flex-1 text-sm font-semibold">
            {total === 1 ? 'Hay 1 posible pedido duplicado.' : `Hay ${total} posibles pedidos duplicados.`}
            {retenidos > 0 && (retenidos === 1 ? ' 1 pedido no sale hasta que decidas.' : ` ${retenidos} pedidos no salen hasta que decidas.`)}
          </p>
          <ButtonLink to="/admin/pedidos/duplicados" size="sm" variant="secondary">
            Revisar
          </ButtonLink>
        </div>
      )}
    </div>
  )
}
