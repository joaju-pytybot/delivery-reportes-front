import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { CardSection, DataList, ErrorState } from '@/components/ui/Card'
import { cn } from '@/components/ui/cn'
import { Icon } from '@/components/ui/Icon'
import { Spinner } from '@/components/ui/Spinner'
import { getErrorMessage } from '@/lib/api/client'
import { formatGs, formatNumero } from '@/lib/format'
import { useRentabilidad } from '../api'
import { enConsignacion, margenEmpresa } from '../form'
import { recuperacion } from '../rentabilidad'
import type { ProductoGeneral, Rentabilidad } from '../types'
import { InversionInicialDialog } from './ComprasDialogs'

const unidades = (cantidad: number) => `${formatNumero(cantidad)} ${cantidad === 1 ? 'unidad' : 'unidades'}`

/** CU-27 (ADMIN): cuánto se invirtió en el producto, cuánto volvió y si ya da ganancia. */
export function RentabilidadAdmin({ producto }: { producto: ProductoGeneral }) {
  const query = useRentabilidad(producto._id)
  const [cargando, setCargando] = useState(false)

  return (
    <CardSection title="Rentabilidad">
      {query.isPending ? (
        <div className="grid place-items-center py-6 text-azul">
          <Spinner label="Cargando rentabilidad" />
        </div>
      ) : query.isError ? (
        <ErrorState message={getErrorMessage(query.error)} onRetry={() => query.refetch()} />
      ) : enConsignacion(producto) ? (
        <DatosConsignacion producto={producto} datos={query.data} />
      ) : (
        <div className="space-y-5">
          {query.data.inicialPendiente ? (
            <div className="space-y-3 rounded-xl bg-crema/60 p-4 text-sm">
              <p>
                <strong>Falta la inversión inicial.</strong> Este producto se cargó antes de que se registraran las compras: indicá cuánto se compró para saber si ya se recuperó.
              </p>
              <Button size="sm" onClick={() => setCargando(true)}>
                Cargar inversión inicial
              </Button>
            </div>
          ) : (
            <Recuperacion producto={producto} datos={query.data} />
          )}
          <Datos producto={producto} datos={query.data} />
        </div>
      )}
      {cargando && <InversionInicialDialog producto={producto} sugerido={query.data?.inicialSugerido} onClose={() => setCargando(false)} />}
    </CardSection>
  )
}

/** Producto de un proveedor (CU-32): sin inversión, lo vendido se reparte entre el proveedor y la empresa. */
function DatosConsignacion({ producto, datos: { entregado, enCurso } }: { producto: ProductoGeneral; datos: Rentabilidad }) {
  const margen = margenEmpresa(producto)
  return (
    <div className="space-y-5">
      <p className="text-sm text-gris">Está en consignación: la empresa no invirtió en este stock y le corresponde al proveedor solo lo que se vende.</p>
      <DataList
        items={[
          { label: 'Ingresos por ventas', value: formatGs(entregado.ingresos) },
          { label: 'Corresponde al proveedor', value: formatGs(entregado.ingresos - entregado.ganancia) },
          { label: 'Ganancia por unidad', value: margen === null ? '—' : formatGs(margen) },
          { label: 'Ganancia de la empresa', value: <span className={cn('font-semibold', entregado.ganancia < 0 ? 'text-peligro' : 'text-exito')}>{formatGs(entregado.ganancia)}</span> },
          {
            label: 'Unidades vendidas',
            value: (
              <>
                {formatNumero(entregado.unidades)}
                {enCurso.unidades > 0 && <span className="block text-xs text-gris">{formatNumero(enCurso.unidades)} más en pedidos en curso ({formatGs(enCurso.ingresos)})</span>}
              </>
            ),
          },
        ]}
      />
      <p className="text-xs text-gris">Cuenta los pedidos entregados. No registra lo que ya se le pagó al proveedor.</p>
    </div>
  )
}

function Recuperacion({ producto, datos }: { producto: ProductoGeneral; datos: Rentabilidad }) {
  if (!datos.conCompras) return <p className="text-sm text-gris">Todavía no hay compras. Registrá la primera desde el stock.</p>
  const { recuperada, falta, aFavor, porcentaje, unidadesQueFaltan } = recuperacion(datos, producto)
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <p className={cn('flex items-center gap-1.5 font-bold', recuperada ? 'text-exito' : 'text-tinta')}>
          {recuperada && <Icon name="check" className="size-4" />}
          {recuperada ? 'Inversión recuperada' : `Faltan ${formatGs(falta)}`}
        </p>
        <span className="tabular text-sm font-semibold text-gris">{porcentaje} %</span>
      </div>
      <div role="progressbar" aria-label="Inversión recuperada" aria-valuemin={0} aria-valuemax={100} aria-valuenow={porcentaje} className="h-2.5 overflow-hidden rounded-full bg-celeste-100">
        <div className={cn('h-full rounded-full', recuperada ? 'bg-exito' : 'bg-azul')} style={{ width: `${porcentaje}%` }} />
      </div>
      <p className="tabular text-sm text-gris">
        {recuperada
          ? aFavor > 0
            ? `${formatGs(aFavor)} a favor.`
            : 'Lo que se venda desde ahora es a favor.'
          : unidadesQueFaltan === null
            ? 'Con precio a vendedores de 0 Gs no se recupera.'
            : `Se recupera vendiendo ${unidades(unidadesQueFaltan)} más al precio actual.`}
      </p>
    </div>
  )
}

function Datos({ producto, datos }: { producto: ProductoGeneral; datos: Rentabilidad }) {
  const margen = margenEmpresa(producto)
  const { entregado, enCurso, unidadesCompradas, unidadesPerdidas, inicialPendiente } = datos
  return (
    <>
      <DataList
        items={[
          { label: 'Inversión total', value: inicialPendiente ? '—' : formatGs(datos.inversion) },
          { label: 'Ingresos por ventas', value: formatGs(entregado.ingresos) },
          { label: 'Ganancia por unidad', value: margen === null ? '—' : formatGs(margen) },
          { label: 'Ganancia total', value: <span className={cn('font-semibold', entregado.ganancia < 0 ? 'text-peligro' : 'text-exito')}>{formatGs(entregado.ganancia)}</span> },
          {
            label: 'Unidades vendidas',
            value: (
              <>
                {inicialPendiente ? formatNumero(entregado.unidades) : `${formatNumero(entregado.unidades)} de ${formatNumero(unidadesCompradas)}`}
                {enCurso.unidades > 0 && <span className="block text-xs text-gris">{formatNumero(enCurso.unidades)} más en pedidos en curso ({formatGs(enCurso.ingresos)})</span>}
              </>
            ),
          },
          ...(unidadesPerdidas > 0 ? [{ label: 'Pérdidas', value: unidades(unidadesPerdidas) }] : []),
        ]}
      />
      <p className="text-xs text-gris">
        Cuenta los pedidos entregados. Los ingresos son lo que pagan los vendedores, sin el delivery.
        {entregado.unidadesSinCosto > 0 && ` ${unidades(entregado.unidadesSinCosto)} se vendieron sin precio de compra cargado y no suman a la ganancia.`}
      </p>
    </>
  )
}
