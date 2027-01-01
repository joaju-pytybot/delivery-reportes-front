import { Link, useParams } from 'react-router'
import { ButtonLink } from '@/components/ui/Button'
import { Badge, CardSection, ErrorState, PageHeader } from '@/components/ui/Card'
import { Icon } from '@/components/ui/Icon'
import { PageLoader } from '@/components/ui/Spinner'
import { useConteoRepartidor, useResumenDeliverys, type ConteoRepartidor } from '@/features/pedidos/api'
import { TelLink } from '@/features/pedidos/components/PedidoDetalle'
import { useUsuarioPorId } from '@/features/usuarios/api'
import { getErrorMessage } from '@/lib/api/client'
import { formatGs } from '@/lib/format'
import { Contador } from './Contador'
import { RangoFechas } from './RangoFechas'
import { useRangoURL } from './useRangoURL'

/** Cómo van los pedidos de un delivery, por estado, y lo que falta rendir o pagarle (se registra en Deliverys, CU-18 y CU-28). */
export function RepartidorDetallePage() {
  const { repartidorId = '' } = useParams()
  const fechas = useRangoURL()
  const usuario = useUsuarioPorId(repartidorId)
  const conteo = useConteoRepartidor(repartidorId, fechas.rango)

  return (
    <>
      <Link to="/admin/usuarios?rol=REPARTIDOR" className="mb-3 inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-azul hover:underline">
        <Icon name="back" className="size-4" /> Usuarios
      </Link>
      {usuario.isPending ? (
        <PageLoader />
      ) : usuario.isError ? (
        <ErrorState message={getErrorMessage(usuario.error)} onRetry={() => usuario.refetch()} />
      ) : (
        <>
          <PageHeader
            title={
              <span className="flex flex-wrap items-center gap-3">
                {usuario.data.nombre}
                {usuario.data.tercerizado && <Badge className="bg-cafe-50 text-cafe">Tercerizado</Badge>}
                {!usuario.data.activo && <Badge className="bg-apagado-50 text-apagado">Inactivo</Badge>}
              </span>
            }
            description="Cómo van los pedidos que lleva y lo que falta rendir o pagar."
            actions={usuario.data.contacto ? <TelLink contacto={usuario.data.contacto} /> : undefined}
          />
          <div className="space-y-5">
            <CardSection title="Pedidos">
              <RangoFechas {...fechas} />
              {conteo.isPending ? (
                <PageLoader />
              ) : conteo.isError ? (
                <ErrorState message={getErrorMessage(conteo.error)} onRetry={() => conteo.refetch()} />
              ) : (
                <Contadores repartidorId={repartidorId} conteo={conteo.data} rango={fechas.rango} />
              )}
            </CardSection>
            <Cuentas repartidorId={repartidorId} tercerizado={usuario.data.tercerizado} />
          </div>
        </>
      )}
    </>
  )
}

/** Listado de pedidos con el delivery y los filtros ya puestos. */
const enlace = (repartidorId: string, filtro: Record<string, string> = {}) => `/admin/pedidos?${new URLSearchParams({ repartidorId, ...filtro })}`

function Contadores({ repartidorId, conteo, rango }: { repartidorId: string; conteo: ConteoRepartidor; rango: { desde?: string; hasta?: string } }) {
  const { asignados, tomados, entregados, noRecibidos, cancelados } = conteo
  const pendientes = asignados + tomados
  const conFechas = (filtro: Record<string, string> = {}) =>
    enlace(repartidorId, { ...filtro, ...(rango.desde ? { desde: rango.desde } : {}), ...(rango.hasta ? { hasta: rango.hasta } : {}) })
  return (
    <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3">
      <Contador label="Total" valor={pendientes + entregados + noRecibidos + cancelados} to={conFechas()} nota="Todos los que tiene a su nombre" />
      <Contador label="Pendientes" valor={pendientes} to={conFechas({ activos: 'true' })} nota="Asignados + tomados" />
      <Contador label="Asignados" valor={asignados} to={conFechas({ estado: 'ASIGNADO' })} nota="Todavía sin retirar" />
      <Contador label="Tomados" valor={tomados} to={conFechas({ estado: 'TOMADO' })} nota="Los está llevando" />
      <Contador label="Entregados" valor={entregados} to={conFechas({ estado: 'ENTREGADO' })} />
      <Contador label="No recibidos" valor={noRecibidos} to={conFechas({ estado: 'NO_RECIBIDO' })} nota="Hizo el viaje" />
      <Contador label="Cancelados" valor={cancelados} to={conFechas({ estado: 'CANCELADO' })} />
    </ul>
  )
}

/** Lo que debe rendir y, si es tercerizado, lo que se le debe. De todas las fechas: un filtro no puede esconder una deuda vieja. */
function Cuentas({ repartidorId, tercerizado }: { repartidorId: string; tercerizado?: boolean }) {
  const query = useResumenDeliverys()
  // Un delivery inactivo y sin nada pendiente no viene en el resumen: no debe ni se le debe.
  const delivery = query.data?.datos.find((carga) => carga.repartidorId === repartidorId)
  const rendir = delivery?.pendienteRendir ?? { pedidos: 0, monto: 0 }
  const pagar = delivery?.pendientePagar ?? { pedidos: 0, monto: 0, sinTarifa: 0 }
  return (
    <CardSection
      title="Rendición y pagos"
      action={
        rendir.pedidos + pagar.pedidos > 0 ? (
          <ButtonLink size="sm" to="/admin/deliverys">
            Ir a Deliverys
          </ButtonLink>
        ) : undefined
      }
    >
      <p className="-mt-2 mb-4 text-sm text-gris">Pedidos entregados y viajes no recibidos, de todas las fechas.</p>
      {query.isPending ? (
        <PageLoader />
      ) : query.isError ? (
        <ErrorState message={getErrorMessage(query.error)} onRetry={() => query.refetch()} />
      ) : (
        <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <Contador
            label="Sin rendir"
            valor={rendir.pedidos}
            to={enlace(repartidorId, { estado: 'ENTREGADO', rendido: 'false' })}
            nota={formatGs(rendir.monto)}
            destacado={rendir.pedidos > 0}
          />
          {(tercerizado || pagar.pedidos > 0) && (
            <Contador
              label="Envíos por pagarle"
              valor={pagar.pedidos}
              to={enlace(repartidorId, { envioPagado: 'false' })}
              nota={pagar.sinTarifa > 0 ? `${formatGs(pagar.monto)} · ${pagar.sinTarifa} sin tarifa` : formatGs(pagar.monto)}
              destacado={pagar.pedidos > 0}
            />
          )}
        </ul>
      )}
    </CardSection>
  )
}
