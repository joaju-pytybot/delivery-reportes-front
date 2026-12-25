import { CardSection } from '@/components/ui/Card'
import { formatFechaHora } from '@/lib/format'
import { describirCambio } from '../cambioEstado'
import type { CambioPedido } from '../types'

/** CU-26 (solo ADMIN): las correcciones hechas a mano, de la más reciente a la más vieja. */
export function HistorialCambios({ cambios }: { cambios: CambioPedido[] }) {
  return (
    <CardSection title="Historial de cambios">
      <ol className="space-y-4 text-sm">
        {[...cambios].reverse().map((cambio) => {
          const { titulo, detalles } = describirCambio(cambio)
          return (
            <li key={`${cambio.at}-${cambio.tipo}`} className="border-l-2 border-linea pl-3">
              <p className="font-semibold text-tinta">{titulo}</p>
              <p className="tabular text-xs text-gris">
                {formatFechaHora(cambio.at)} · {cambio.porNombre || 'Administrador'}
              </p>
              {cambio.motivo && <p className="mt-1 text-tinta">Motivo: {cambio.motivo}</p>}
              {detalles.map((detalle) => (
                <p key={detalle} className="mt-0.5 text-xs text-cafe">
                  {detalle}
                </p>
              ))}
            </li>
          )
        })}
      </ol>
    </CardSection>
  )
}
