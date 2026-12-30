import { Link, useParams } from 'react-router'
import { ButtonLink } from '@/components/ui/Button'
import { Badge, CardSection, ErrorState, PageHeader } from '@/components/ui/Card'
import { Icon } from '@/components/ui/Icon'
import { PageLoader } from '@/components/ui/Spinner'
import { useResumenVendedor, type ResumenVendedor } from '@/features/pedidos/api'
import { TelLink } from '@/features/pedidos/components/PedidoDetalle'
import { getErrorMessage } from '@/lib/api/client'
import { Contador } from './Contador'
import { Fulfillment } from './Fulfillment'
import { RangoFechas } from './RangoFechas'
import { useRangoURL } from './useRangoURL'

/** CU-30: cómo van los pedidos de un vendedor y cuántos entregados falta pagarle (se paga en Saldos, CU-23). También se define su fulfillment (CU-31). */
export function VendedorDetallePage() {
  const { vendedorId = '' } = useParams()
  const fechas = useRangoURL()
  const { rango } = fechas
  const query = useResumenVendedor(vendedorId, rango)

  return (
    <>
      <Link to="/admin/usuarios?rol=VENDEDOR" className="mb-3 inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-azul hover:underline">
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
                {query.data.vendedor.nombre}
                {!query.data.vendedor.activo && <Badge className="bg-apagado-50 text-apagado">Inactivo</Badge>}
              </span>
            }
            description="Cómo van sus pedidos y cuántos entregados falta saldar."
            actions={query.data.vendedor.contacto ? <TelLink contacto={query.data.vendedor.contacto} /> : undefined}
          />
          <div className="space-y-5">
            <CardSection title="Pedidos">
              <RangoFechas {...fechas} />
              <Contadores vendedorId={vendedorId} pedidos={query.data.pedidos} rango={rango} />
            </CardSection>
            <Pagos vendedorId={vendedorId} pagos={query.data.pagos} />
            {query.data.fulfillment && <Fulfillment usuario={query.data.vendedor} quien="vendedor" fulfillment={query.data.fulfillment} />}
          </div>
        </>
      )}
    </>
  )
}

function Contadores({ vendedorId, pedidos, rango }: { vendedorId: string; pedidos: ResumenVendedor['pedidos']; rango: { desde?: string; hasta?: string } }) {
  /** Listado de pedidos con el vendedor, las fechas y el estado ya puestos. */
  const enlace = (filtro: Record<string, string> = {}) => {
    const params = new URLSearchParams({ vendedorId, ...filtro })
    if (rango.desde) params.set('desde', rango.desde)
    if (rango.hasta) params.set('hasta', rango.hasta)
    return `/admin/pedidos?${params}`
  }
  return (
    <ul className="grid grid-cols-2 gap-3 lg:grid-cols-5">
      <Contador label="Creados" valor={pedidos.creados} to={enlace()} />
      <Contador label="En curso" valor={pedidos.enCurso} to={enlace({ activos: 'true' })} />
      <Contador label="Entregados" valor={pedidos.entregados} to={enlace({ estado: 'ENTREGADO' })} />
      <Contador label="No recibidos" valor={pedidos.noRecibidos ?? 0} to={enlace({ estado: 'NO_RECIBIDO' })} />
      <Contador label="Cancelados" valor={pedidos.cancelados} to={enlace({ estado: 'CANCELADO' })} />
    </ul>
  )
}

/** Lo que ya se le pagó y lo que falta, de todas las fechas: un filtro no puede esconder una deuda vieja. */
function Pagos({ vendedorId, pagos }: { vendedorId: string; pagos: ResumenVendedor['pagos'] }) {
  const envios = pagos.noRecibidosPorPagar ?? 0
  const porRendir = pagos.porRendir ?? 0
  return (
    <CardSection
      title="Pagos al vendedor"
      action={
        pagos.porPagar + envios + porRendir > 0 ? (
          <ButtonLink size="sm" to={`/admin/saldos/${vendedorId}`}>
            Ver saldo
          </ButtonLink>
        ) : undefined
      }
    >
      <p className="-mt-2 mb-4 text-sm text-gris">
        {pagos.entregados === 0
          ? 'Todavía no tiene pedidos entregados.'
          : `De ${pagos.entregados === 1 ? 'su único pedido entregado' : `sus ${pagos.entregados} pedidos entregados`}, de todas las fechas.`}
      </p>
      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Contador label="Por pagar" valor={pagos.porPagar} to={`/admin/saldos/${vendedorId}`} destacado={pagos.porPagar > 0} />
        {porRendir > 0 && <Contador label="Esperan la rendición" valor={porRendir} to={`/admin/saldos/${vendedorId}`} nota="Falta que rinda el delivery" />}
        <Contador label="Pagados" valor={pagos.pagados} to={`/admin/saldos/${vendedorId}?tab=liquidados`} />
        {envios > 0 && <Contador label="No recibidos por cobrarle" valor={envios} to={`/admin/saldos/${vendedorId}`} nota="Debe el envío" destacado />}
        {pagos.sinSaldo > 0 && <Contador label="Fuera de Saldos" valor={pagos.sinSaldo} nota="Sin productos del catálogo" />}
      </ul>
    </CardSection>
  )
}
