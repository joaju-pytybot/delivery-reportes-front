import { Link, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/Button'
import { Card, EmptyState, ErrorState, PageHeader } from '@/components/ui/Card'
import { cn } from '@/components/ui/cn'
import { Icon } from '@/components/ui/Icon'
import { PageLoader } from '@/components/ui/Spinner'
import { Tabs } from '@/components/ui/Tabs'
import { getErrorMessage } from '@/lib/api/client'
import { formatFechaHora, formatGs } from '@/lib/format'
import { useSaldos, type SaldoVendedor } from './api'
import { pedidosDelSaldo, plural, sentidoSaldo } from './saldo'
import { SaldoMonto } from './SaldoMonto'

type Tab = 'pendientes' | 'liquidados'

/** CU-23: cuánto se le debe a cada vendedor (o él a la empresa) por sus pedidos entregados. */
export function SaldosPage() {
  const [params, setParams] = useSearchParams()
  const tab: Tab = params.get('tab') === 'liquidados' ? 'liquidados' : 'pendientes'
  const liquidado = tab === 'liquidados'
  const query = useSaldos({ liquidado })
  const porRendir = liquidado ? undefined : query.data?.totales.porRendir

  return (
    <>
      <PageHeader
        title="Saldos de vendedores"
        description="Por vendedor, sobre sus pedidos entregados y rendidos con productos del catálogo: lo que hay que rendir menos lo que debe por esos productos y el fulfillment. De los no recibidos, debe el envío."
      />
      <div className="mb-5">
        <Tabs
          label="Saldos"
          value={tab}
          onChange={(value) => setParams(value === 'liquidados' ? { tab: value } : {}, { replace: true })}
          items={[
            { value: 'pendientes', label: 'Pendientes' },
            { value: 'liquidados', label: 'Liquidados' },
          ]}
        />
      </div>

      {query.isPending ? (
        <PageLoader />
      ) : query.isError ? (
        <ErrorState message={getErrorMessage(query.error)} onRetry={() => query.refetch()} />
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3">
            <Total label={liquidado ? 'Pagado a vendedores' : 'A pagar a vendedores'} valor={formatGs(query.data.totales.aPagar)} tono={query.data.totales.aPagar ? 'exito' : 'cero'} />
            <Total label={liquidado ? 'Cobrado a vendedores' : 'A cobrar a vendedores'} valor={formatGs(query.data.totales.aCobrar)} tono={query.data.totales.aCobrar ? 'peligro' : 'cero'} />
          </div>
          {porRendir && porRendir.pedidos > 0 && (
            <p className="tabular rounded-xl bg-naranja-50 px-4 py-3 text-sm text-tinta">
              <strong>{plural(porRendir.pedidos, 'pedido entregado espera', 'pedidos entregados esperan')} la rendición:</strong> {porRendir.saldo < 0 ? '− ' : ''}
              {formatGs(Math.abs(porRendir.saldo))} que entran en los saldos cuando el delivery rinda lo que cobró.{' '}
              <Link to="/admin/deliverys" className="font-semibold text-azul hover:underline">
                Ver deliverys
              </Link>
            </p>
          )}
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gris">
            {pedidosDelSaldo({ pedidos: query.data.totales.pedidos, noRecibidos: query.data.datos.reduce((total, fila) => total + (fila.noRecibidos ?? 0), 0) })}
            {liquidado ? '.' : ` hasta el ${formatFechaHora(query.data.hasta)}.`}
            {!liquidado && (
              <Button size="sm" variant="ghost" onClick={() => query.refetch()} loading={query.isFetching}>
                Actualizar
              </Button>
            )}
          </p>
          {query.data.datos.length === 0 ? (
            <EmptyState
              title={liquidado ? 'Todavía no se liquidó ningún saldo' : 'No hay saldos pendientes'}
              description={liquidado ? 'Cuando marques un saldo como pagado, aparece acá.' : 'Cuando el delivery rinda un pedido con productos del catálogo, el saldo con su vendedor aparece acá.'}
            />
          ) : (
            <TablaSaldos datos={query.data.datos} tab={tab} />
          )}
        </div>
      )}
    </>
  )
}

function Total({ label, valor, tono }: { label: string; valor: string; tono?: 'exito' | 'peligro' | 'cero' }) {
  return (
    <Card className="p-3 sm:p-4">
      <p className="text-xs font-semibold text-gris">{label}</p>
      <p className={cn('tabular mt-1 text-xl font-extrabold sm:text-2xl', tono === 'exito' ? 'text-exito' : tono === 'peligro' ? 'text-peligro' : tono === 'cero' ? 'text-gris' : 'text-azul-900')}>{valor}</p>
    </Card>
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
