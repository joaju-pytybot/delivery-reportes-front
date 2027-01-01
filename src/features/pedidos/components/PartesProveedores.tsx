import { Link } from 'react-router'
import { CardSection } from '@/components/ui/Card'
import { useUsuariosPorRol } from '@/features/usuarios/api'
import { formatFecha, formatGs } from '@/lib/format'
import type { ParteProveedor, Pedido } from '../types'

/** CU-32 (solo ADMIN): lo que le corresponde a cada proveedor por sus productos en el pedido y si ya se le pagó. */
export function PartesProveedores({ pedido, partes }: { pedido: Pedido; partes: ParteProveedor[] }) {
  const { porId } = useUsuariosPorRol('PROVEEDOR')
  return (
    <CardSection title={partes.length === 1 ? 'Proveedor' : 'Proveedores'}>
      <ul className="divide-y divide-linea">
        {partes.map((parte) => (
          <li key={parte.proveedorId} className="space-y-1 py-3 text-sm first:pt-0 last:pb-0">
            <Link to={`/admin/usuarios/proveedores/${parte.proveedorId}`} className="font-semibold text-azul hover:underline">
              {porId.get(parte.proveedorId)?.nombre ?? 'Ver proveedor'}
            </Link>
            {pedido.estado === 'CANCELADO' ? (
              <p className="text-xs text-gris">El pedido no se entregó: no cobra ni paga nada.</p>
            ) : (
              <>
                <p className="tabular flex justify-between gap-3">
                  <span className="text-gris">{parte.monto < parte.fulfillment ? 'Debe' : 'Le queda'}</span>
                  <span className={`font-extrabold ${parte.monto < parte.fulfillment ? 'text-peligro' : 'text-azul-900'}`}>{formatGs(Math.abs(parte.monto - parte.fulfillment))}</span>
                </p>
                <p className="tabular text-xs text-gris">
                  {formatGs(parte.monto)} − {formatGs(parte.fulfillment)} de fulfillment · {estadoPago(pedido, parte)}
                </p>
              </>
            )}
          </li>
        ))}
      </ul>
    </CardSection>
  )
}

function estadoPago(pedido: Pedido, { liquidadoAt }: ParteProveedor) {
  if (liquidadoAt) return `pagado el ${formatFecha(liquidadoAt)}`
  return pedido.estado === 'ENTREGADO' ? 'sin pagar' : 'se paga cuando se entregue'
}
