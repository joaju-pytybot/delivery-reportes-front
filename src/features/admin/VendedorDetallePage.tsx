import { useState, type ReactNode } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Badge, Card, CardSection, ErrorState, PageHeader } from '@/components/ui/Card'
import { cn } from '@/components/ui/cn'
import { Dialog } from '@/components/ui/Dialog'
import { Field, Input } from '@/components/ui/Field'
import { Icon } from '@/components/ui/Icon'
import { MoneyInput } from '@/components/ui/MoneyInput'
import { PageLoader } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/useToast'
import { useResumenVendedor, type ResumenVendedor } from '@/features/pedidos/api'
import { TelLink } from '@/features/pedidos/components/PedidoDetalle'
import { useGuardarUsuario } from '@/features/usuarios/api'
import { getErrorMessage } from '@/lib/api/client'
import { formatGs } from '@/lib/format'

const FECHA = /^\d{4}-\d{2}-\d{2}$/

/** CU-30: cómo van los pedidos de un vendedor y cuántos entregados falta pagarle (se paga en Saldos, CU-23). También se define su fulfillment (CU-31). */
export function VendedorDetallePage() {
  const { vendedorId = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const fecha = (clave: 'desde' | 'hasta') => {
    const valor = params.get(clave)
    return valor && FECHA.test(valor) ? valor : undefined
  }
  const desde = fecha('desde')
  const hasta = fecha('hasta')
  const rangoInvalido = Boolean(desde && hasta && desde > hasta)
  const rango = rangoInvalido ? {} : { desde, hasta }
  const query = useResumenVendedor(vendedorId, rango)

  function filtrar(clave: 'desde' | 'hasta', valor: string) {
    setParams(
      (actuales) => {
        const nuevos = new URLSearchParams(actuales)
        if (valor) nuevos.set(clave, valor)
        else nuevos.delete(clave)
        return nuevos
      },
      { replace: true },
    )
  }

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
              <div className="mb-4 flex flex-wrap items-end gap-3">
                <Field label="Fecha desde" className="w-40">
                  {(a11y) => <Input {...a11y} type="date" value={desde ?? ''} max={hasta} onChange={(event) => filtrar('desde', event.target.value)} />}
                </Field>
                <Field label="Hasta" className="w-40" error={rangoInvalido ? 'Debe ser posterior a "desde"' : undefined}>
                  {(a11y) => <Input {...a11y} type="date" value={hasta ?? ''} min={desde} onChange={(event) => filtrar('hasta', event.target.value)} />}
                </Field>
                {(desde || hasta) && (
                  <Button variant="ghost" onClick={() => setParams({}, { replace: true })}>
                    Ver todo
                  </Button>
                )}
              </div>
              <Contadores vendedorId={vendedorId} pedidos={query.data.pedidos} rango={rango} />
            </CardSection>
            <Pagos vendedorId={vendedorId} pagos={query.data.pagos} />
            {query.data.fulfillment && <Fulfillment vendedor={query.data.vendedor} fulfillment={query.data.fulfillment} />}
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
    <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Contador label="Creados" valor={pedidos.creados} to={enlace()} />
      <Contador label="En curso" valor={pedidos.enCurso} to={enlace({ activos: 'true' })} />
      <Contador label="Entregados" valor={pedidos.entregados} to={enlace({ estado: 'ENTREGADO' })} />
      <Contador label="Cancelados" valor={pedidos.cancelados} to={enlace({ estado: 'CANCELADO' })} />
    </ul>
  )
}

/** Lo que ya se le pagó y lo que falta, de todas las fechas: un filtro no puede esconder una deuda vieja. */
function Pagos({ vendedorId, pagos }: { vendedorId: string; pagos: ResumenVendedor['pagos'] }) {
  return (
    <CardSection
      title="Pagos al vendedor"
      action={
        pagos.porPagar > 0 ? (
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
        <Contador label="Pagados" valor={pagos.pagados} to={`/admin/saldos/${vendedorId}?tab=liquidados`} />
        {pagos.sinSaldo > 0 && <Contador label="Fuera de Saldos" valor={pagos.sinSaldo} nota="Sin productos del catálogo" />}
      </ul>
    </CardSection>
  )
}

type DatosFulfillment = NonNullable<ResumenVendedor['fulfillment']>

/** CU-31: lo que la empresa le cobra por cada pedido. Rige para los que se creen desde el cambio. */
function Fulfillment({ vendedor, fulfillment }: { vendedor: ResumenVendedor['vendedor']; fulfillment: DatosFulfillment }) {
  const [editando, setEditando] = useState(false)
  const { porPedido, porDefecto, personalizado } = fulfillment
  return (
    <CardSection
      title="Fulfillment por pedido"
      action={
        <Button size="sm" variant="secondary" aria-label="Cambiar el fulfillment" onClick={() => setEditando(true)}>
          Cambiar
        </Button>
      }
    >
      <p className="tabular text-2xl font-extrabold text-azul-900">{formatGs(porPedido)}</p>
      <p className="mt-1 text-sm text-gris">
        {personalizado ? `Monto propio de este vendedor. El valor por defecto es ${formatGs(porDefecto)}.` : 'Es el valor por defecto.'} Se descuenta de su ganancia en cada pedido.
      </p>
      {editando && <FulfillmentDialog vendedor={vendedor} fulfillment={fulfillment} onClose={() => setEditando(false)} />}
    </CardSection>
  )
}

const FULFILLMENT_MAXIMO = 1_000_000_000

function FulfillmentDialog({ vendedor, fulfillment, onClose }: { vendedor: ResumenVendedor['vendedor']; fulfillment: DatosFulfillment; onClose: () => void }) {
  const toast = useToast()
  const guardar = useGuardarUsuario()
  const [monto, setMonto] = useState(fulfillment.porPedido)
  const error = Number.isNaN(monto) ? 'Ingresá un monto (0 para no cobrarle)' : monto > FULFILLMENT_MAXIMO ? 'Máximo 1.000.000.000 Gs' : undefined

  function enviar(costoFulfillment: number | null) {
    guardar.mutate(
      { id: vendedor._id, input: { costoFulfillment } },
      {
        onSuccess: () => {
          toast.success(`A ${vendedor.nombre} se le cobran ${formatGs(costoFulfillment ?? fulfillment.porDefecto)} por cada pedido nuevo.`)
          onClose()
        },
        onError: (causa) => toast.error(getErrorMessage(causa)),
      },
    )
  }

  return (
    <Dialog
      open
      title={`Fulfillment de ${vendedor.nombre}`}
      description="Rige para los pedidos que se creen desde ahora. Los que ya existen conservan su monto."
      onClose={() => !guardar.isPending && onClose()}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={guardar.isPending}>
            Volver
          </Button>
          <Button type="submit" form="fulfillment-form" loading={guardar.isPending} disabled={Boolean(error)}>
            Guardar
          </Button>
        </>
      }
    >
      <form
        id="fulfillment-form"
        noValidate
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault()
          if (!error) enviar(monto)
        }}
      >
        <Field label="Monto por pedido" hint="Poné 0 para no cobrarle." error={error} className="max-w-56">
          {(a11y) => <MoneyInput {...a11y} value={monto} onChange={setMonto} />}
        </Field>
        {fulfillment.personalizado && (
          <Button size="sm" variant="ghost" onClick={() => enviar(null)} disabled={guardar.isPending}>
            Volver al valor por defecto ({formatGs(fulfillment.porDefecto)})
          </Button>
        )}
      </form>
    </Dialog>
  )
}

function Contador({ label, valor, to, nota, destacado }: { label: string; valor: number; to?: string; nota?: ReactNode; destacado?: boolean }) {
  return (
    <li>
      <Card className={cn('relative h-full p-3 shadow-none sm:p-4', destacado && 'border-naranja/30 bg-naranja-50/40', to && 'transition-colors hover:border-celeste hover:bg-celeste-50/50')}>
        {to ? (
          <Link to={to} className="text-sm font-semibold text-azul after:absolute after:inset-0 after:rounded-2xl">
            {label}
            <span className="sr-only">: {valor}</span>
          </Link>
        ) : (
          <p className="text-sm font-semibold text-gris">{label}</p>
        )}
        <p aria-hidden={to ? true : undefined} className={cn('tabular mt-1 text-2xl font-extrabold', destacado ? 'text-naranja-700' : valor ? 'text-azul-900' : 'text-gris')}>
          {valor}
        </p>
        {nota && <p className="text-xs text-gris">{nota}</p>}
      </Card>
    </li>
  )
}
