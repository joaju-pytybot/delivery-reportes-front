import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { CardSection, ErrorState } from '@/components/ui/Card'
import { cn } from '@/components/ui/cn'
import { Icon } from '@/components/ui/Icon'
import { Pagination } from '@/components/ui/Pagination'
import { getErrorMessage } from '@/lib/api/client'
import { formatFecha, formatGs, formatNumero } from '@/lib/format'
import { useMovimientos } from '../api'
import { enConsignacion } from '../form'
import { TIPO_MOVIMIENTO } from '../rentabilidad'
import { VARIANTE_UNICA, type Movimiento, type ProductoGeneral } from '../types'
import { CorregirCompraDialog } from './ComprasDialogs'

/** CU-27 (ADMIN): compras, pérdidas y correcciones del producto, de la última a la primera. */
export function HistorialCompras({ producto }: { producto: ProductoGeneral }) {
  const [pagina, setPagina] = useState(1)
  const [corrigiendo, setCorrigiendo] = useState<Movimiento | null>(null)
  const query = useMovimientos(producto._id, pagina)
  if (query.isPending || (query.isSuccess && query.data.total === 0)) return null

  return (
    <CardSection title={enConsignacion(producto) ? 'Historial de stock' : 'Historial de compras'}>
      {query.isError ? (
        <ErrorState message={getErrorMessage(query.error)} onRetry={() => query.refetch()} />
      ) : (
        <>
          <ul className="divide-y divide-linea">
            {query.data.datos.map((movimiento) => (
              <Fila key={movimiento._id} movimiento={movimiento} consignacion={enConsignacion(producto)} onCorregir={() => setCorrigiendo(movimiento)} />
            ))}
          </ul>
          <Pagination pagina={pagina} limite={query.data.limite} total={query.data.total} onChange={setPagina} />
        </>
      )}
      {corrigiendo && <CorregirCompraDialog producto={producto} movimiento={corrigiendo} onClose={() => setCorrigiendo(null)} />}
    </CardSection>
  )
}

function Fila({ movimiento, consignacion, onCorregir }: { movimiento: Movimiento; consignacion: boolean; onCorregir: () => void }) {
  const { tipo, unidades, costoUnitario, inversion, varianteNombre, fecha, nota, porNombre } = movimiento
  const compra = unidades > 0
  const variante = varianteNombre && varianteNombre !== VARIANTE_UNICA ? ` · ${varianteNombre}` : ''
  return (
    <li className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-semibold">
          {TIPO_MOVIMIENTO[tipo]}
          {variante}
        </p>
        <p className="tabular text-gris">
          {formatNumero(unidades)} {Math.abs(unidades) === 1 ? 'unidad' : 'unidades'}
          {!consignacion && tipo !== 'PERDIDA' && ` × ${formatGs(costoUnitario)}`}
        </p>
        <p className="text-xs text-gris">
          {formatFecha(fecha)}
          {porNombre && ` · ${porNombre}`}
        </p>
        {nota && <p className="mt-1 text-xs break-words text-tinta">{nota}</p>}
      </div>
      {/* En consignación solo se mueven unidades: no hay importes ni nada que corregir. */}
      {!consignacion && (
        <span className={cn('tabular text-sm font-semibold whitespace-nowrap', inversion < 0 && 'text-peligro', tipo === 'PERDIDA' && 'font-normal text-gris')}>
          {tipo === 'PERDIDA' ? 'Sin cambios' : formatGs(inversion)}
        </span>
      )}
      {compra && !consignacion && (
        <Button size="sm" variant="ghost" aria-label={`Corregir ${TIPO_MOVIMIENTO[tipo].toLowerCase()} del ${formatFecha(fecha)}`} onClick={onCorregir}>
          <Icon name="edit" className="size-4" />
        </Button>
      )}
    </li>
  )
}
