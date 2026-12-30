import { useSearchParams } from 'react-router'
import { Card, CardSection, EmptyState, ErrorState } from '@/components/ui/Card'
import { cn } from '@/components/ui/cn'
import { Field, Select } from '@/components/ui/Field'
import { Pagination } from '@/components/ui/Pagination'
import { PageLoader } from '@/components/ui/Spinner'
import { Contador } from '@/features/admin/Contador'
import { RangoFechas } from '@/features/admin/RangoFechas'
import { useRangoURL } from '@/features/admin/useRangoURL'
import { getErrorMessage } from '@/lib/api/client'
import { formatGs, formatNumero } from '@/lib/format'
import { useResumenProveedor, useVentasProveedor, type EstadoVenta, type ResumenProveedor } from './api'
import { FilaVenta, type Quien } from './FilaVenta'
import { estadoVentaLabels } from './venta'

const ESTADOS = Object.keys(estadoVentaLabels) as EstadoVenta[]

/** CU-32: cómo van los pedidos con productos de un proveedor, cuánto le dejaron y cada venta. */
export function VentasProveedor({ proveedorId, quien }: { /** Solo el admin; el proveedor recibe siempre lo suyo. */ proveedorId?: string; quien: Quien }) {
  const fechas = useRangoURL()
  const [params, setParams] = useSearchParams()
  const estado = ESTADOS.find((valor) => valor === params.get('estado'))
  const pagina = Math.max(1, Math.trunc(Number(params.get('pagina'))) || 1)
  const resumen = useResumenProveedor(proveedorId, fechas.rango)
  const ventas = useVentasProveedor({ proveedorId, estado, ...fechas.rango, pagina, limite: 20 })
  const filtrando = Boolean(estado || fechas.desde || fechas.hasta)

  function cambiar(clave: 'estado' | 'pagina', valor: string) {
    setParams(
      (actuales) => {
        const nuevos = new URLSearchParams(actuales)
        nuevos.delete('pagina')
        if (valor) nuevos.set(clave, valor)
        else nuevos.delete(clave)
        return nuevos
      },
      { replace: true },
    )
  }

  return (
    <div className="space-y-5">
      <CardSection title={quien === 'admin' ? 'Pedidos con sus productos' : 'Pedidos con tus productos'}>
        <RangoFechas {...fechas} />
        {resumen.isPending ? (
          <PageLoader />
        ) : resumen.isError ? (
          <ErrorState message={getErrorMessage(resumen.error)} onRetry={() => resumen.refetch()} />
        ) : (
          <div className="space-y-5">
            <ul className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <Contador label="Total" valor={resumen.data.pedidos.total} />
              <Contador label="En curso" valor={resumen.data.pedidos.enCurso} />
              <Contador label="Entregados" valor={resumen.data.pedidos.entregados} />
              <Contador label="No recibidos" valor={resumen.data.pedidos.noRecibidos} />
              <Contador label="Cancelados" valor={resumen.data.pedidos.cancelados} />
            </ul>
            <Entregado resumen={resumen.data} quien={quien} />
          </div>
        )}
      </CardSection>

      <CardSection
        title="Ventas"
        action={
          <Field label={<span className="sr-only">Estado</span>} className="w-40">
            {(a11y) => (
              <Select {...a11y} value={estado ?? ''} onChange={(event) => cambiar('estado', event.target.value)}>
                <option value="">Todas</option>
                {ESTADOS.map((valor) => (
                  <option key={valor} value={valor}>
                    {estadoVentaLabels[valor]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        }
      >
        {ventas.isPending ? (
          <PageLoader />
        ) : ventas.isError ? (
          <ErrorState message={getErrorMessage(ventas.error)} onRetry={() => ventas.refetch()} />
        ) : ventas.data.datos.length === 0 ? (
          <EmptyState
            title={filtrando ? 'No hay ventas con esos filtros' : 'Todavía no hay ventas'}
            description={filtrando ? undefined : `Cuando un vendedor venda ${quien === 'admin' ? 'un producto suyo' : 'un producto tuyo'}, aparece acá.`}
          />
        ) : (
          <>
            <ul className="-my-3 divide-y divide-linea">
              {ventas.data.datos.map((venta) => (
                <FilaVenta key={venta._id} venta={venta} quien={quien} />
              ))}
            </ul>
            <Pagination pagina={ventas.data.pagina} limite={ventas.data.limite} total={ventas.data.total} onChange={(valor) => cambiar('pagina', valor > 1 ? String(valor) : '')} />
          </>
        )}
      </CardSection>
    </div>
  )
}

const unidades = (cantidad: number) => `${formatNumero(cantidad)} ${cantidad === 1 ? 'unidad' : 'unidades'}`

/** La plata de lo entregado: de lo vendido a lo que le queda y, si dijo cuánto le cuesta, lo que gana. */
function Entregado({ resumen: { entregado, enCurso }, quien }: { resumen: ResumenProveedor; quien: Quien }) {
  const tuyo = quien === 'proveedor'
  const conCosto = entregado.unidades > entregado.unidadesSinCosto
  return (
    <div className="space-y-3">
      <Card className="shadow-none">
        <dl className="tabular divide-y divide-linea text-sm">
          <Fila label={`Vendido y entregado (${unidades(entregado.unidades)})`} valor={formatGs(entregado.monto)} />
          <Fila label="Fulfillment" valor={entregado.fulfillment ? `− ${formatGs(entregado.fulfillment)}` : '—'} />
          <Fila label={tuyo ? 'Te queda' : 'Le queda'} valor={formatGs(entregado.neto)} fuerte tono={entregado.neto < 0 ? 'text-peligro' : 'text-azul-900'} />
          {conCosto && (
            <>
              <Fila label={tuyo ? 'Tu costo' : 'Su costo'} valor={`− ${formatGs(entregado.costo)}`} />
              <Fila label={tuyo ? 'Tu ganancia' : 'Su ganancia'} valor={formatGs(entregado.ganancia)} fuerte tono={entregado.ganancia < 0 ? 'text-peligro' : 'text-exito'} />
            </>
          )}
        </dl>
      </Card>
      <p className="text-xs text-gris">
        {enCurso.unidades > 0 && `En pedidos en curso hay ${unidades(enCurso.unidades)} más por ${formatGs(enCurso.monto)}. `}
        {entregado.unidadesSinCosto > 0 &&
          (conCosto
            ? `${unidades(entregado.unidadesSinCosto)} se vendieron sin costo cargado, así que la ganancia real es menor.`
            : tuyo
              ? 'Cargá tu costo en cada producto para ver tu ganancia en las próximas ventas.'
              : 'No cargó cuánto le cuestan sus productos: no se puede calcular su ganancia.')}
      </p>
    </div>
  )
}

function Fila({ label, valor, fuerte, tono }: { label: string; valor: string; fuerte?: boolean; tono?: string }) {
  return (
    <div className="flex justify-between gap-3 px-4 py-2.5">
      <dt className={fuerte ? 'font-semibold' : 'text-gris'}>{label}</dt>
      <dd className={cn('whitespace-nowrap', fuerte ? 'font-extrabold' : 'font-semibold', tono)}>{valor}</dd>
    </div>
  )
}
