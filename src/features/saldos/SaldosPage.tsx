import { Link, useSearchParams } from 'react-router'
import { Card, EmptyState, ErrorState, PageHeader } from '@/components/ui/Card'
import { Icon } from '@/components/ui/Icon'
import { PageLoader } from '@/components/ui/Spinner'
import { Tabs } from '@/components/ui/Tabs'
import { SaldosProveedores } from '@/features/proveedores/SaldosProveedores'
import { getErrorMessage } from '@/lib/api/client'
import { formatGs } from '@/lib/format'
import { useSaldos, type SaldoVendedor } from './api'
import { pedidosDelSaldo, plural, sentidoSaldo } from './saldo'
import { SaldoMonto } from './SaldoMonto'
import { Totales } from './Totales'

type Tab = 'pendientes' | 'liquidados'
type De = 'vendedores' | 'proveedores'

/** CU-23 y CU-32: cuánto se le debe a cada vendedor y a cada proveedor (o ellos a la empresa) por los pedidos entregados. */
export function SaldosPage() {
  const [params, setParams] = useSearchParams()
  const tab: Tab = params.get('tab') === 'liquidados' ? 'liquidados' : 'pendientes'
  const de: De = params.get('de') === 'proveedores' ? 'proveedores' : 'vendedores'

  function cambiar(next: { tab?: Tab; de?: De }) {
    setParams(
      { ...((next.de ?? de) === 'proveedores' ? { de: 'proveedores' } : {}), ...((next.tab ?? tab) === 'liquidados' ? { tab: 'liquidados' } : {}) },
      { replace: true },
    )
  }

  return (
    <>
      <PageHeader
        title={de === 'proveedores' ? 'Saldos de proveedores' : 'Saldos de vendedores'}
        description={
          de === 'proveedores'
            ? 'Por proveedor, sobre los pedidos entregados y rendidos con sus productos: lo que valen a precio de vendedor menos el fulfillment de cada pedido.'
            : 'Por vendedor, sobre sus pedidos entregados y rendidos con productos del catálogo: lo que hay que rendir menos lo que debe por esos productos y el fulfillment. De los no recibidos, debe el envío.'
        }
      />
      <div className="mb-5 grid gap-3 sm:grid-cols-2">
        <Tabs
          label="De quién"
          value={de}
          onChange={(value) => cambiar({ de: value })}
          items={[
            { value: 'vendedores', label: 'Vendedores' },
            { value: 'proveedores', label: 'Proveedores' },
          ]}
        />
        <Tabs
          label="Saldos"
          value={tab}
          onChange={(value) => cambiar({ tab: value })}
          items={[
            { value: 'pendientes', label: 'Pendientes' },
            { value: 'liquidados', label: 'Liquidados' },
          ]}
        />
      </div>
      {de === 'proveedores' ? <SaldosProveedores liquidado={tab === 'liquidados'} /> : <SaldosVendedores tab={tab} />}
    </>
  )
}

function SaldosVendedores({ tab }: { tab: Tab }) {
  const liquidado = tab === 'liquidados'
  const query = useSaldos({ liquidado })

  if (query.isPending) return <PageLoader />
  if (query.isError) return <ErrorState message={getErrorMessage(query.error)} onRetry={() => query.refetch()} />
  const { datos, totales, hasta } = query.data
  return (
    <div className="space-y-5">
      <Totales
        totales={totales}
        liquidado={liquidado}
        quienes="vendedores"
        resumen={pedidosDelSaldo({ pedidos: totales.pedidos, noRecibidos: datos.reduce((total, fila) => total + (fila.noRecibidos ?? 0), 0) })}
        hasta={hasta}
        onActualizar={() => query.refetch()}
        actualizando={query.isFetching}
      />
      {datos.length === 0 ? (
        <EmptyState
          title={liquidado ? 'Todavía no se liquidó ningún saldo' : 'No hay saldos pendientes'}
          description={liquidado ? 'Cuando marques un saldo como pagado, aparece acá.' : 'Cuando el delivery rinda un pedido con productos del catálogo, el saldo con su vendedor aparece acá.'}
        />
      ) : (
        <TablaSaldos datos={datos} tab={tab} />
      )}
    </div>
  )
}

function EsperaRendicion({ fila }: { fila: SaldoVendedor }) {
  if (!fila.porRendir?.pedidos) return null
  return <span className="tabular block text-xs whitespace-nowrap text-naranja-700">+ {fila.porRendir.pedidos} por rendir</span>
}

function TablaSaldos({ datos, tab }: { datos: SaldoVendedor[]; tab: Tab }) {
  const enlace = (fila: SaldoVendedor) => `/admin/saldos/${fila.vendedorId}${tab === 'liquidados' ? '?tab=liquidados' : ''}`
  return (
    <>
      <ul className="space-y-3 md:hidden">
        {datos.map((fila) => (
          <li key={fila.vendedorId}>
            <Link to={enlace(fila)} className="block rounded-2xl border border-linea bg-white p-4 shadow-sm hover:border-celeste">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-bold text-tinta">{fila.nombre}</p>
                  <p className="tabular text-xs text-gris">{pedidosDelSaldo(fila)}</p>
                  <EsperaRendicion fila={fila} />
                </div>
                <div className="shrink-0 text-right">
                  <SaldoMonto saldo={fila.saldo} className="block text-lg" />
                  <span className="text-xs whitespace-nowrap text-gris">{sentidoSaldo(fila.saldo, 'admin')}</span>
                </div>
              </div>
              <dl className="tabular mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                <dt className="text-gris">A rendir</dt>
                <dd className="text-right font-semibold">{formatGs(fila.montoARendir)}</dd>
                <dt className="text-gris">Catálogo</dt>
                <dd className="text-right font-semibold">{fila.costoCatalogo ? `− ${formatGs(fila.costoCatalogo)}` : '—'}</dd>
                <dt className="text-gris">Fulfillment</dt>
                <dd className="text-right font-semibold">{fila.fulfillment ? `− ${formatGs(fila.fulfillment)}` : '—'}</dd>
              </dl>
            </Link>
          </li>
        ))}
      </ul>

      <Card className="hidden overflow-x-auto md:block">
        <table className="w-full text-sm">
          <thead className="border-b border-linea text-left text-xs font-semibold tracking-wide text-gris uppercase">
            <tr>
              <th scope="col" className="px-4 py-3">Vendedor</th>
              <th scope="col" className="px-4 py-3 text-right">Pedidos</th>
              <th scope="col" className="px-4 py-3 text-right">Cobrado</th>
              <th scope="col" className="px-4 py-3 text-right">Delivery</th>
              <th scope="col" className="px-4 py-3 text-right">A rendir</th>
              <th scope="col" className="px-4 py-3 text-right">Catálogo</th>
              <th scope="col" className="px-4 py-3 text-right">Fulfillment</th>
              <th scope="col" className="px-4 py-3 text-right">Saldo</th>
            </tr>
          </thead>
          <tbody className="tabular divide-y divide-linea">
            {datos.map((fila) => (
              <tr key={fila.vendedorId} className="group relative transition-colors hover:bg-crema/50">
                <td className="px-4 py-3">
                  <Link to={enlace(fila)} className="font-semibold text-tinta after:absolute after:inset-0 group-hover:text-azul">
                    {fila.nombre}
                  </Link>
                </td>
                <td className="px-4 py-3 text-right">
                  {fila.pedidos}
                  {fila.noRecibidos ? <span className="block text-xs whitespace-nowrap text-gris">{plural(fila.noRecibidos, 'no recibido', 'no recibidos')}</span> : null}
                  <EsperaRendicion fila={fila} />
                </td>
                <td className="px-4 py-3 text-right">{formatGs(fila.cobrado)}</td>
                <td className="px-4 py-3 text-right">{formatGs(fila.delivery)}</td>
                <td className="px-4 py-3 text-right">{formatGs(fila.montoARendir)}</td>
                <td className="px-4 py-3 text-right">{fila.costoCatalogo ? `− ${formatGs(fila.costoCatalogo)}` : '—'}</td>
                <td className="px-4 py-3 text-right">{fila.fulfillment ? `− ${formatGs(fila.fulfillment)}` : '—'}</td>
                <td className="px-4 py-3 text-right">
                  <SaldoMonto saldo={fila.saldo} className="block" />
                  <span className="text-xs text-gris">{sentidoSaldo(fila.saldo, 'admin')}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <p className="flex items-center gap-1.5 text-xs text-gris">
        <Icon name="alert" className="size-3.5 shrink-0" />
        Saldo = a rendir − catálogo − fulfillment. Lo entregado desde el 01/01/2027 entra cuando el delivery rinde; si no cobró nada, al entregarse.
      </p>
    </>
  )
}
