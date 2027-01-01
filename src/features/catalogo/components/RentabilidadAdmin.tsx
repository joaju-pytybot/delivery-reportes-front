import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { CardSection, DataList, ErrorState } from '@/components/ui/Card'
import { cn } from '@/components/ui/cn'
import { Icon } from '@/components/ui/Icon'
import { Spinner } from '@/components/ui/Spinner'
import { getErrorMessage } from '@/lib/api/client'
import { formatGs, formatNumero } from '@/lib/format'
import { useRentabilidad } from '../api'
import { enConsignacion, margenUnidad } from '../form'
import { recuperacion } from '../rentabilidad'
import type { ProductoGeneral, Rentabilidad } from '../types'
import { InversionInicialDialog } from './ComprasDialogs'

const unidades = (cantidad: number) => `${formatNumero(cantidad)} ${cantidad === 1 ? 'unidad' : 'unidades'}`

/** CU-27: cuánto se invirtió en el producto, cuánto volvió y si ya da ganancia. En los de un proveedor (CU-32) los números son de él. */
export function RentabilidadAdmin({ producto, propio = false }: { producto: ProductoGeneral; propio?: boolean }) {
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
            <Recuperacion producto={producto} datos={query.data} propio={propio} />
          )}
          <Datos producto={producto} datos={query.data} propio={propio} />
        </div>
      )}
      {cargando && <InversionInicialDialog producto={producto} sugerido={query.data?.inicialSugerido} onClose={() => setCargando(false)} />}
    </CardSection>
  )
}

function Recuperacion({ producto, datos, propio }: { producto: ProductoGeneral; datos: Rentabilidad; propio: boolean }) {
  if (!datos.conCompras) return <p className="text-sm text-gris">{enConsignacion(producto) ? 'Todavía no entró stock.' : 'Todavía no hay compras. Registrá la primera desde el stock.'}</p>
  if (datos.inversion === null) {
    return (
      <p className="rounded-xl bg-crema/60 px-3 py-2 text-sm text-gris">
        {propio ? 'Cargá tu costo por unidad (con “Editar”) para ver tu ganancia y si ya recuperaste lo que invertiste.' : 'El proveedor no cargó cuánto le cuesta: no se puede calcular su ganancia.'}
      </p>
    )
  }
  const { recuperada, falta, aFavor, porcentaje, unidadesQueFaltan } = recuperacion({ inversion: datos.inversion, entregado: datos.entregado }, producto)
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

function Datos({ producto, datos, propio }: { producto: ProductoGeneral; datos: Rentabilidad; propio: boolean }) {
  const margen = margenUnidad(producto)
  const { entregado, enCurso, inversion, unidadesCompradas, unidadesPerdidas, inicialPendiente } = datos
  const deProveedor = enConsignacion(producto)
  // De un proveedor, si nada de lo vendido tenía costo no hay ganancia que mostrar.
  const conGanancia = !deProveedor || entregado.unidades === 0 || entregado.unidadesSinCosto < entregado.unidades
  return (
    <>
      <DataList
        items={[
          { label: 'Inversión total', value: inicialPendiente || inversion === null ? '—' : formatGs(inversion) },
          { label: 'Ingresos por ventas', value: formatGs(entregado.ingresos) },
          { label: 'Ganancia por unidad', value: margen === null ? '—' : formatGs(margen) },
          { label: 'Ganancia total', value: conGanancia ? <span className={cn('font-semibold', entregado.ganancia < 0 ? 'text-peligro' : 'text-exito')}>{formatGs(entregado.ganancia)}</span> : '—' },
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
        {deProveedor && ` No descuenta el fulfillment, que se cobra por pedido: ${propio ? 'lo ves en Mis ventas' : 'está en el detalle del proveedor'}.`}
        {entregado.unidadesSinCosto > 0 && ` ${unidades(entregado.unidadesSinCosto)} se vendieron sin precio de compra cargado y no suman a la ganancia.`}
      </p>
    </>
  )
}
