import { useWatch, type Control } from 'react-hook-form'
import { Link } from 'react-router'
import { Icon } from '@/components/ui/Icon'
import { useDebounced } from '@/lib/useDebounced'
import { useConsultaDuplicados, type ConsultaDuplicados } from '../api'
import type { PedidoFormValues } from '../form'

/**
 * CU-33, en el formulario y solo para el admin: el cliente ya pidió alguno de estos productos a otro vendedor.
 * No impide guardar, y lo que carga un admin no queda retenido: ya está decidido. Al vendedor no se le avisa.
 */
export function AvisoPosibleDuplicado({ control, pedidoId }: { control: Control<PedidoFormValues>; pedidoId?: string }) {
  const [contacto, productos, vendedorId] = useWatch({ control, name: ['contactoCliente', 'productos', 'vendedorId'] })
  const catalogoIds = [...new Set(productos.flatMap(({ catalogoId }) => (catalogoId ? [catalogoId] : [])))]
  const completo = contacto.replace(/\D/g, '').length >= 6 && contacto.trim().length <= 100 && catalogoIds.length > 0
  // Como texto, para que solo cuente como cambio si cambian los datos.
  const consulta = useDebounced(
    completo
      ? JSON.stringify({ contactoCliente: contacto.trim(), catalogoIds, ...(vendedorId ? { vendedorId } : {}), ...(pedidoId ? { pedidoId } : {}) } satisfies ConsultaDuplicados)
      : null,
  )
  const repetidos = useConsultaDuplicados(consulta ? (JSON.parse(consulta) as ConsultaDuplicados) : null).data?.productos ?? []
  const nombres = [...new Set(productos.filter(({ catalogoId }) => repetidos.includes(catalogoId)).map(({ nombre }) => nombre))]
  return (
    <div aria-live="polite">
      {nombres.length > 0 && (
        <div className="rounded-xl bg-naranja-50 px-3 py-2.5 text-sm text-naranja-700">
          <p className="flex items-start gap-2 font-semibold">
            <Icon name="alert" className="mt-0.5 size-4 shrink-0" /> Este cliente ya tiene un pedido del mismo producto con otro vendedor
          </p>
          <p className="mt-1 font-medium">{nombres.join(', ')}</p>
          <p className="mt-1">Si lo guardás igual, sale como cualquier otro pedido.</p>
        </div>
      )}
    </div>
  )
}

/** CU-33, en el detalle: por qué el pedido no avanza y quién lo destraba. */
export function AvisoEnRevision({ esAdmin }: { esAdmin: boolean }) {
  return (
    <div className="mb-5 rounded-xl bg-naranja-50 px-4 py-3 text-sm text-naranja-700">
      <p className="flex items-center gap-2 font-semibold">
        <Icon name="alert" className="size-4 shrink-0" /> Pedido en revisión
      </p>
      <p className="mt-1">
        El cliente ya tiene un pedido del mismo producto con otro vendedor.{' '}
        {esAdmin ? (
          <>
            No sale hasta que decidas cuál queda:{' '}
            <Link to="/admin/pedidos/duplicados" className="font-semibold underline underline-offset-4">
              comparar los pedidos
            </Link>
            .
          </>
        ) : (
          'No sale hasta que un administrador lo apruebe. Si el cliente no lo quiere, cancelalo.'
        )}
      </p>
    </div>
  )
}
