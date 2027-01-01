import { Link } from 'react-router'
import { Card, EmptyState, ErrorState } from '@/components/ui/Card'
import { PageLoader } from '@/components/ui/Spinner'
import { plural, sentidoSaldo } from '@/features/saldos/saldo'
import { SaldoMonto } from '@/features/saldos/SaldoMonto'
import { Totales } from '@/features/saldos/Totales'
import { getErrorMessage } from '@/lib/api/client'
import { formatGs } from '@/lib/format'
import { useSaldosProveedores, type SaldoProveedor } from './api'

const entregados = (pedidos: number) => plural(pedidos, 'pedido entregado', 'pedidos entregados')

/** CU-32 (ADMIN): cuánto se le debe a cada proveedor por sus productos entregados. */
export function SaldosProveedores({ liquidado }: { liquidado: boolean }) {
  const query = useSaldosProveedores({ liquidado })
  if (query.isPending) return <PageLoader />
  if (query.isError) return <ErrorState message={getErrorMessage(query.error)} onRetry={() => query.refetch()} />
  const { datos, totales, hasta } = query.data
  return (
    <div className="space-y-5">
      <Totales
        totales={totales}
        liquidado={liquidado}
        quienes="proveedores"
        resumen={entregados(totales.pedidos)}
        hasta={hasta}
        onActualizar={() => query.refetch()}
        actualizando={query.isFetching}
      />
      {datos.length === 0 ? (
        <EmptyState
          title={liquidado ? 'Todavía no se liquidó ningún saldo' : 'No hay saldos pendientes'}
          description={liquidado ? 'Cuando marques un saldo como pagado, aparece acá.' : 'Cuando se entregue un pedido con productos de un proveedor, aparece acá.'}
        />
      ) : (
        <Tabla datos={datos} liquidado={liquidado} />
      )}
    </div>
  )
}

function Tabla({ datos, liquidado }: { datos: SaldoProveedor[]; liquidado: boolean }) {
  const enlace = (fila: SaldoProveedor) => `/admin/saldos/proveedores/${fila.proveedorId}${liquidado ? '?tab=liquidados' : ''}`
  return (
    <>
      <ul className="space-y-3 md:hidden">
        {datos.map((fila) => (
          <li key={fila.proveedorId}>
            <Link to={enlace(fila)} className="block rounded-2xl border border-linea bg-white p-4 shadow-sm hover:border-celeste">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-bold text-tinta">{fila.nombre}</p>
                  <p className="tabular text-xs text-gris">{entregados(fila.pedidos)}</p>
                  <EsperaRendicion fila={fila} />
                </div>
                <div className="shrink-0 text-right">
                  <SaldoMonto saldo={fila.saldo} className="block text-lg" />
                  <span className="text-xs whitespace-nowrap text-gris">{sentidoSaldo(fila.saldo, 'admin')}</span>
                </div>
              </div>
              <dl className="tabular mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                <dt className="text-gris">Sus productos</dt>
                <dd className="text-right font-semibold">{formatGs(fila.monto)}</dd>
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
              <th scope="col" className="px-4 py-3">Proveedor</th>
              <th scope="col" className="px-4 py-3 text-right">Pedidos</th>
              <th scope="col" className="px-4 py-3 text-right">Sus productos</th>
              <th scope="col" className="px-4 py-3 text-right">Fulfillment</th>
              <th scope="col" className="px-4 py-3 text-right">Saldo</th>
            </tr>
          </thead>
          <tbody className="tabular divide-y divide-linea">
            {datos.map((fila) => (
              <tr key={fila.proveedorId} className="group relative transition-colors hover:bg-crema/50">
                <td className="px-4 py-3">
                  <Link to={enlace(fila)} className="font-semibold text-tinta after:absolute after:inset-0 group-hover:text-azul">
                    {fila.nombre}
                  </Link>
                </td>
                <td className="px-4 py-3 text-right">
                  {fila.pedidos}
                  <EsperaRendicion fila={fila} />
                </td>
                <td className="px-4 py-3 text-right">{formatGs(fila.monto)}</td>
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
    </>
  )
}

function EsperaRendicion({ fila }: { fila: SaldoProveedor }) {
  if (!fila.porRendir.pedidos) return null
  return <span className="tabular block text-xs whitespace-nowrap text-naranja-700">+ {fila.porRendir.pedidos} por rendir</span>
}
