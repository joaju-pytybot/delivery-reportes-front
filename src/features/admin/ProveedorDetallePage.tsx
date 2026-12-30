import { Link, useParams } from 'react-router'
import { ButtonLink } from '@/components/ui/Button'
import { Badge, CardSection, ErrorState, PageHeader } from '@/components/ui/Card'
import { Icon } from '@/components/ui/Icon'
import { PageLoader } from '@/components/ui/Spinner'
import { TelLink } from '@/features/pedidos/components/PedidoDetalle'
import { useResumenProveedor, useSaldosProveedores } from '@/features/proveedores/api'
import { VentasProveedor } from '@/features/proveedores/VentasProveedor'
import { plural, sentidoSaldo } from '@/features/saldos/saldo'
import { SaldoMonto } from '@/features/saldos/SaldoMonto'
import { getErrorMessage } from '@/lib/api/client'
import { formatGs } from '@/lib/format'
import { Fulfillment } from './Fulfillment'
import { useRangoURL } from './useRangoURL'

/** CU-32: cómo le va a un proveedor, cuánto se le debe (se paga en Saldos) y su fulfillment. */
export function ProveedorDetallePage() {
  const { proveedorId = '' } = useParams()
  const { rango } = useRangoURL()
  const query = useResumenProveedor(proveedorId, rango)

  return (
    <>
      <Link to="/admin/usuarios?rol=PROVEEDOR" className="mb-3 inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-azul hover:underline">
        <Icon name="back" className="size-4" /> Usuarios
      </Link>
      {query.isPending ? (
        <PageLoader />
      ) : query.isError ? (
        <ErrorState message={getErrorMessage(query.error)} onRetry={() => query.refetch()} />
      ) : (
        <>
          <PageHeader
            title={
              <span className="flex flex-wrap items-center gap-3">
                {query.data.proveedor.nombre}
                {!query.data.proveedor.activo && <Badge className="bg-apagado-50 text-apagado">Inactivo</Badge>}
              </span>
            }
            description="Cómo se venden sus productos y cuánto falta pagarle."
            actions={
              <>
                {query.data.proveedor.contacto && <TelLink contacto={query.data.proveedor.contacto} />}
                <ButtonLink size="sm" variant="secondary" to={`/admin/catalogo?proveedorId=${proveedorId}`}>
                  <Icon name="store" className="size-4" /> Ver sus productos
                </ButtonLink>
              </>
            }
          />
          <div className="space-y-5">
            <div className="grid gap-5 md:grid-cols-2">
              <Saldo proveedorId={proveedorId} />
              <Fulfillment usuario={query.data.proveedor} quien="proveedor" fulfillment={query.data.fulfillment} />
            </div>
            <VentasProveedor proveedorId={proveedorId} quien="admin" />
          </div>
        </>
      )}
    </>
  )
}

/** De todas las fechas: un filtro no puede esconder una deuda vieja. */
function Saldo({ proveedorId }: { proveedorId: string }) {
  const query = useSaldosProveedores({ proveedorId, liquidado: false })
  const fila = query.data?.datos.find((dato) => dato.proveedorId === proveedorId)
  const saldo = fila?.saldo ?? 0
  return (
    <CardSection
      title="Saldo"
      action={
        <ButtonLink size="sm" variant={fila?.pedidos ? 'primary' : 'secondary'} to={`/admin/saldos/proveedores/${proveedorId}`}>
          Ver saldo
        </ButtonLink>
      }
    >
      {query.isPending ? (
        <PageLoader />
      ) : query.isError ? (
        <ErrorState message={getErrorMessage(query.error)} onRetry={() => query.refetch()} />
      ) : (
        <>
          <SaldoMonto saldo={saldo} className="block text-2xl" />
          <p className="mt-1 text-sm text-gris">
            {sentidoSaldo(saldo, 'admin')}
            {fila?.pedidos ? ` por ${plural(fila.pedidos, 'pedido entregado', 'pedidos entregados')}` : ''}.
            {fila && fila.porRendir.pedidos > 0 && ` Otros ${formatGs(fila.porRendir.saldo)} esperan que el delivery rinda.`}
          </p>
        </>
      )}
    </CardSection>
  )
}
