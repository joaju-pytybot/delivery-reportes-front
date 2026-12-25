import { useSearchParams } from 'react-router'
import { Button } from '@/components/ui/Button'
import { Card, CardSection, EmptyState, ErrorState, PageHeader } from '@/components/ui/Card'
import { cn } from '@/components/ui/cn'
import { Field, Input } from '@/components/ui/Field'
import { PageLoader } from '@/components/ui/Spinner'
import { Tabs } from '@/components/ui/Tabs'
import { useUsuario } from '@/features/auth/useAuth'
import { getErrorMessage } from '@/lib/api/client'
import { formatNumero } from '@/lib/format'
import { AGRUPACIONES, useEstadisticas, type Agrupacion, type Estadisticas } from './api'
import { GraficoPedidos } from './GraficoPedidos'
import { etiquetaLarga, mejorPeriodo, rangoPorDefecto } from './periodos'

const FECHA = /^\d{4}-\d{2}-\d{2}$/

const textos: Record<Agrupacion, { tab: string; promedio: string; mejor: string; tabla: string; columna: string }> = {
  dia: { tab: 'Diario', promedio: 'Entregados por día', mejor: 'Día con más entregas', tabla: 'Detalle por día', columna: 'Día' },
  semana: { tab: 'Semanal', promedio: 'Entregados por semana', mejor: 'Semana con más entregas', tabla: 'Detalle por semana', columna: 'Semana' },
  mes: { tab: 'Mensual', promedio: 'Entregados por mes', mejor: 'Mes con más entregas', tabla: 'Detalle por mes', columna: 'Mes' },
}

const promedio = new Intl.NumberFormat('es-PY', { maximumFractionDigits: 1 })

/**
 * CU-29: cuántos pedidos entran y cuántos se entregan, por día, semana o mes. El admin ve los de todos;
 * el vendedor, solo los suyos (el alcance lo aplica el backend).
 */
export function EstadisticasPage() {
  const esVendedor = useUsuario().rol === 'VENDEDOR'
  const [params, setParams] = useSearchParams()
  const agrupar = AGRUPACIONES.find((item) => item === params.get('agrupar')) ?? 'dia'
  const porDefecto = rangoPorDefecto(agrupar)
  const fecha = (campo: 'desde' | 'hasta') => {
    const valor = params.get(campo)
    return valor && FECHA.test(valor) ? valor : porDefecto[campo]
  }
  const desde = fecha('desde')
  const hasta = fecha('hasta')
  const elegido = params.has('desde') || params.has('hasta')
  const rangoInvalido = desde > hasta
  const query = useEstadisticas({ desde, hasta, agrupar }, !rangoInvalido)

  function cambiar(cambios: Record<string, string>) {
    setParams(
      (previos) => {
        const next = new URLSearchParams(previos)
        for (const [key, value] of Object.entries(cambios)) {
          if (value) next.set(key, value)
          else next.delete(key)
        }
        return next
      },
      { replace: true },
    )
  }

  return (
    <>
      <PageHeader
        title="Estadísticas"
        description={
          esVendedor
            ? 'Cuántos pedidos cargaste y cuántos se entregaron, y en qué fechas.'
            : 'Cuántos pedidos entran y cuántos se entregan, y en qué fechas.'
        }
      />

      <div className="mb-5 grid items-end gap-4 md:grid-cols-[minmax(0,22rem)_1fr]">
        <Tabs
          label="Agrupar por"
          value={agrupar}
          onChange={(value) => cambiar({ agrupar: value === 'dia' ? '' : value })}
          items={AGRUPACIONES.map((value) => ({ value, label: textos[value].tab }))}
        />
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Desde" className="min-w-0 flex-1 sm:max-w-44">
            {(a11y) => <Input {...a11y} type="date" value={desde} max={hasta} aria-invalid={rangoInvalido || undefined} onChange={(event) => cambiar({ desde: event.target.value })} />}
          </Field>
          <Field label="Hasta" className="min-w-0 flex-1 sm:max-w-44">
            {(a11y) => <Input {...a11y} type="date" value={hasta} min={desde} aria-invalid={rangoInvalido || undefined} onChange={(event) => cambiar({ hasta: event.target.value })} />}
          </Field>
          {elegido && (
            <Button variant="ghost" onClick={() => cambiar({ desde: '', hasta: '' })}>
              Volver a lo reciente
            </Button>
          )}
        </div>
      </div>

      {rangoInvalido ? (
        <p role="alert" className="text-sm font-medium text-peligro">
          "Desde" no puede ser posterior a "Hasta".
        </p>
      ) : query.isPending ? (
        <PageLoader />
      ) : query.isError ? (
        <ErrorState message={getErrorMessage(query.error)} onRetry={() => query.refetch()} />
      ) : (
        <div className={cn('space-y-5 transition-opacity', query.isPlaceholderData && 'opacity-60')} aria-busy={query.isPlaceholderData}>
          <Resultado datos={query.data} />
        </div>
      )}
    </>
  )
}

function Resultado({ datos: { agrupar, totales, datos } }: { datos: Estadisticas }) {
  const texto = textos[agrupar]
  const mejor = mejorPeriodo(datos)
  if (!totales.pedidos && !totales.entregados) {
    return <EmptyState title="No hubo pedidos ni entregas en estas fechas" description="Probá con un rango más amplio." />
  }
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Dato label="Pedidos" valor={formatNumero(totales.pedidos)} />
        <Dato label="Entregados" valor={formatNumero(totales.entregados)} />
        <Dato label={texto.promedio} valor={promedio.format(totales.entregados / datos.length)} detalle="en promedio" />
        <Dato label={texto.mejor} valor={mejor ? formatNumero(mejor.entregados) : '—'} detalle={mejor ? etiquetaLarga(mejor, agrupar) : undefined} />
      </div>

      <CardSection title="Pedidos y entregados">
        <GraficoPedidos datos={datos} agrupar={agrupar} />
        <p className="mt-4 text-xs text-gris">
          Los pedidos cuentan por su fecha de pedido, también los cancelados; los entregados, por su fecha de entrega. Un pedido del lunes entregado el martes suma en los dos días.
        </p>
      </CardSection>

      <CardSection title={texto.tabla}>
        <Tabla datos={datos} agrupar={agrupar} />
      </CardSection>
    </>
  )
}

function Dato({ label, valor, detalle }: { label: string; valor: string; detalle?: string }) {
  return (
    <Card className="p-3 sm:p-4">
      <p className="text-xs font-semibold text-gris">{label}</p>
      <p className="mt-1 text-2xl font-extrabold text-azul-900 sm:text-3xl">{valor}</p>
      {detalle && <p className="mt-0.5 text-xs text-gris">{detalle}</p>}
    </Card>
  )
}

/** Lo más reciente primero, sin los períodos en cero. */
function Tabla({ datos, agrupar }: Pick<Estadisticas, 'datos' | 'agrupar'>) {
  const filas = datos.filter((periodo) => periodo.pedidos || periodo.entregados).reverse()
  return (
    <>
      <table className="w-full text-sm">
        <thead className="border-b border-linea text-left text-xs font-semibold tracking-wide text-gris uppercase">
          <tr>
            <th scope="col" className="py-2 pr-3">{textos[agrupar].columna}</th>
            <th scope="col" className="px-3 py-2 text-right">Pedidos</th>
            <th scope="col" className="py-2 pl-3 text-right">Entregados</th>
          </tr>
        </thead>
        <tbody className="tabular divide-y divide-linea">
          {filas.map((periodo) => (
            <tr key={periodo.desde}>
              <th scope="row" className="py-2.5 pr-3 text-left font-semibold text-tinta first-letter:uppercase">{etiquetaLarga(periodo, agrupar)}</th>
              <td className="px-3 py-2.5 text-right">{formatNumero(periodo.pedidos)}</td>
              <td className="py-2.5 pl-3 text-right">{formatNumero(periodo.entregados)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {filas.length < datos.length && <p className="mt-3 text-xs text-gris">Solo se listan las fechas con movimiento.</p>}
    </>
  )
}
