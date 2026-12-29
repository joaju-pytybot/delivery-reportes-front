import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/Button'
import { Badge, Card, CardSection, EmptyState, ErrorState, PageHeader } from '@/components/ui/Card'
import { cn } from '@/components/ui/cn'
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog'
import { Field, Input } from '@/components/ui/Field'
import { Icon } from '@/components/ui/Icon'
import { Pagination } from '@/components/ui/Pagination'
import { PageLoader } from '@/components/ui/Spinner'
import { Tabs } from '@/components/ui/Tabs'
import { useToast } from '@/components/ui/useToast'
import { EstadoBadge } from '@/features/pedidos/components/EstadoBadge'
import { codigoPedido } from '@/features/pedidos/numero'
import type { Pedido } from '@/features/pedidos/types'
import { useUsuariosPorRol } from '@/features/usuarios/api'
import { getErrorMessage } from '@/lib/api/client'
import { formatFecha, formatFechaHora, formatGs, toISODate } from '@/lib/format'
import { useLiquidacion, usePedidosPorRendir, usePedidosSaldo, useSaldos, type LiquidacionBody, type SaldoVendedor } from './api'
import { agruparPorPago, despuesDelCorte, pedidosDelSaldo, plural, saldoPedido, sentidoSaldo, type Pago } from './saldo'
import { SaldoMonto } from './SaldoMonto'

type Tab = 'pendiente' | 'liquidado'
type Quien = 'admin' | 'vendedor'

interface Props {
  vendedorId: string
  /** El admin liquida y deshace; el vendedor solo consulta el suyo. */
  quien: Quien
  volver?: { to: string; label: string }
}

/** CU-23: saldo de un vendedor y los pedidos entregados que lo forman. */
export function SaldoVendedorPage({ vendedorId, quien, volver }: Props) {
  const [params, setParams] = useSearchParams()
  const tab: Tab = params.get('tab') === 'liquidados' ? 'liquidado' : 'pendiente'
  const pagina = Math.max(1, Number(params.get('pagina')) || 1)
  const liquidado = tab === 'liquidado'
  const esAdmin = quien === 'admin'
  const saldos = useSaldos({ vendedorId: esAdmin ? vendedorId : undefined, liquidado })
  const pedidos = usePedidosSaldo(vendedorId, liquidado, pagina)
  const vendedores = useUsuariosPorRol('VENDEDOR', esAdmin)
  const fila = saldos.data?.datos.find((dato) => dato.vendedorId === vendedorId)
  const nombre = fila?.nombre ?? vendedores.data?.find((usuario) => usuario._id === vendedorId)?.nombre ?? pedidos.data?.datos[0]?.vendedorNombre

  function cambiar(next: { tab?: Tab; pagina?: number }) {
    const nextParams = new URLSearchParams()
    if ((next.tab ?? tab) === 'liquidado') nextParams.set('tab', 'liquidados')
    if (next.pagina && next.pagina > 1) nextParams.set('pagina', String(next.pagina))
    setParams(nextParams, { replace: true })
  }

  return (
    <>
      {volver && (
        <Link to={volver.to} className="mb-3 inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-azul hover:underline">
          <Icon name="back" className="size-4" /> {volver.label}
        </Link>
      )}
      <PageHeader
        title={esAdmin ? `Saldo de ${nombre ?? 'vendedor'}` : 'Mi saldo'}
        description={
          esAdmin
            ? 'Pedidos entregados y rendidos de este vendedor con productos del catálogo, y los envíos de los no recibidos. Marcá el saldo como pagado cuando se lo pagues (o te pague) fuera del sistema.'
            : 'Lo que la empresa te debe (o vos le debés) por tus pedidos entregados con productos del catálogo: lo que rindió el delivery menos esos productos y el fulfillment. Si el cliente no recibió el pedido, debés solo el envío.'
        }
      />
      <div className="mb-5">
        <Tabs
          label="Saldo"
          value={tab}
          onChange={(value) => cambiar({ tab: value })}
          items={[
            { value: 'pendiente', label: 'Pendiente' },
            { value: 'liquidado', label: esAdmin ? 'Liquidados' : 'Ya pagados' },
          ]}
        />
      </div>

      {saldos.isPending || pedidos.isPending ? (
        <PageLoader />
      ) : saldos.isError || pedidos.isError ? (
        <ErrorState
          message={getErrorMessage(saldos.error ?? pedidos.error)}
          onRetry={() => {
            void saldos.refetch()
            void pedidos.refetch()
          }}
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-[320px_minmax(0,1fr)] lg:items-start">
          <ResumenSaldo fila={fila} hasta={liquidado ? undefined : saldos.data.hasta} quien={quien} nombre={nombre} vendedorId={vendedorId} />
          <div className="min-w-0">
            {pedidos.data.total === 0 ? (
              <EmptyState
                title={liquidado ? 'Todavía no hay pagos registrados' : 'No hay pedidos pendientes'}
                description={liquidado ? 'Cuando se marque un saldo como pagado, aparece acá.' : 'Los pedidos con productos del catálogo aparecen acá cuando el delivery rinde lo que cobró, y los no recibidos, hasta que se liquida su saldo.'}
              />
            ) : liquidado ? (
              <Pagos pagos={agruparPorPago(pedidos.data.datos)} quien={quien} />
            ) : (
              <Pendientes pedidos={pedidos.data.datos} hasta={saldos.data.hasta} quien={quien} />
            )}
            <Pagination pagina={pedidos.data.pagina} limite={pedidos.data.limite} total={pedidos.data.total} onChange={(value) => cambiar({ pagina: value })} />
            {!liquidado && fila?.porRendir && fila.porRendir.pedidos > 0 && <PorRendir vendedorId={vendedorId} porRendir={fila.porRendir} quien={quien} />}
          </div>
        </div>
      )}
    </>
  )
}

function ResumenSaldo({ fila, hasta, quien, nombre, vendedorId }: { fila?: SaldoVendedor; hasta?: string; quien: Quien; nombre?: string; vendedorId: string }) {
  const [pagando, setPagando] = useState(false)
  const saldo = fila?.saldo ?? 0
  const pendiente = hasta !== undefined
  return (
    <Card className="overflow-hidden lg:sticky lg:top-24">
      <div className="px-5 py-4">
        <p className="text-xs font-semibold text-gris">{pendiente ? sentidoSaldo(saldo, quien) : quien === 'admin' ? 'Total liquidado' : 'Total ya pagado'}</p>
        <SaldoMonto saldo={saldo} className="block text-3xl" />
        {pendiente ? (
          <p className="mt-1 text-xs text-gris">Hasta el {formatFechaHora(hasta)}.</p>
        ) : (
          saldo !== 0 && <p className="mt-1 text-xs text-gris">{saldo > 0 ? `A favor ${quien === 'admin' ? 'del vendedor' : 'tuyo'}` : 'A favor de la empresa'}</p>
        )}
      </div>
      <dl className="tabular space-y-2 border-t border-linea px-5 py-4 text-sm">
        <Fila label="Pedidos entregados" valor={String((fila?.pedidos ?? 0) - (fila?.noRecibidos ?? 0))} />
        {fila?.noRecibidos ? <Fila label="Pedidos no recibidos" valor={String(fila.noRecibidos)} /> : null}
        <Fila label="Cobrado por el delivery" valor={formatGs(fila?.cobrado ?? 0)} />
        <Fila label="Delivery" valor={`− ${formatGs(fila?.delivery ?? 0)}`} />
        <Fila label="A rendir" valor={formatGs(fila?.montoARendir ?? 0)} fuerte />
        <Fila label="Productos del catálogo" valor={fila?.costoCatalogo ? `− ${formatGs(fila.costoCatalogo)}` : '—'} />
        <Fila label="Fulfillment" valor={fila?.fulfillment ? `− ${formatGs(fila.fulfillment)}` : '—'} />
      </dl>
      {pendiente && fila?.porRendir && fila.porRendir.pedidos > 0 && (
        <div className="tabular border-t border-linea px-5 py-4 text-sm">
          <Fila label="Espera la rendición" valor={`${fila.porRendir.saldo < 0 ? '− ' : ''}${formatGs(Math.abs(fila.porRendir.saldo))}`} />
          <p className="mt-1 text-xs text-gris">{plural(fila.porRendir.pedidos, 'pedido entregado', 'pedidos entregados')}. Todavía no está en el saldo.</p>
        </div>
      )}
      {quien === 'admin' && pendiente && fila && fila.pedidos > 0 && (
        <div className="border-t border-linea px-5 py-4">
          <Button block onClick={() => setPagando(true)}>
            <Icon name="check" className="size-4" /> Marcar como pagado
          </Button>
          <p className="mt-2 text-xs text-gris">Lo entregado o rendido después del corte queda pendiente para el próximo pago.</p>
        </div>
      )}
      {pagando && fila && hasta && (
        <LiquidarDialog
          titulo={`¿Saldaste las cuentas con ${nombre ?? fila.nombre}?`}
          descripcion={`${saldo === 0 ? 'Saldo en cero' : `${sentidoSaldo(saldo, 'admin')} ${formatGs(Math.abs(saldo))}`} por ${pedidosDelSaldo(fila)} hasta el ${formatFechaHora(hasta)}. Se marcan como pagados.`}
          body={{ vendedorId, hasta, liquidado: true }}
          onClose={() => setPagando(false)}
        />
      )}
    </Card>
  )
}

function Fila({ label, valor, fuerte }: { label: string; valor: string; fuerte?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className={fuerte ? 'font-semibold' : 'text-gris'}>{label}</dt>
      <dd className={fuerte ? 'font-extrabold' : 'font-semibold'}>{valor}</dd>
    </div>
  )
}

/** Confirma el pago con la fecha en que se hizo (por defecto hoy, y entonces la pone el servidor). */
function LiquidarDialog({ titulo, descripcion, body, onClose }: { titulo: string; descripcion: string; body: LiquidacionBody; onClose: () => void }) {
  const toast = useToast()
  const liquidacion = useLiquidacion()
  const hoy = toISODate()
  const [fecha, setFecha] = useState(hoy)
  const fechaInvalida = !fecha || fecha > hoy
  return (
    <Dialog
      open
      title={titulo}
      description={descripcion}
      onClose={() => !liquidacion.isPending && onClose()}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={liquidacion.isPending}>
            Volver
          </Button>
          <Button
            loading={liquidacion.isPending}
            disabled={fechaInvalida}
            onClick={() =>
              liquidacion.mutate(fecha === hoy ? body : { ...body, fecha }, {
                onSuccess: ({ actualizados }) =>
                  actualizados > 0
                    ? toast.success(`${plural(actualizados, 'pedido marcado', 'pedidos marcados')} como pagado.`)
                    : toast.info('No había pedidos para marcar: ya estaban pagados.'),
                onError: (error) => toast.error(getErrorMessage(error)),
                onSettled: onClose,
              })
            }
          >
            Marcar como pagado
          </Button>
        </>
      }
    >
      <Field label="Fecha del pago" error={fecha > hoy ? 'No puede ser una fecha futura' : !fecha ? 'Elegí una fecha' : undefined} className="max-w-56">
        {(a11y) => <Input {...a11y} type="date" max={hoy} value={fecha} onChange={(event) => setFecha(event.target.value)} />}
      </Field>
    </Dialog>
  )
}

function Pendientes({ pedidos, hasta, quien }: { pedidos: Pedido[]; hasta: string; quien: Quien }) {
  const [seleccion, setSeleccion] = useState<Set<string>>(() => new Set())
  const [pagando, setPagando] = useState(false)
  const elegidos = pedidos.filter((pedido) => seleccion.has(pedido._id))
  const saldoElegidos = elegidos.reduce((total, pedido) => total + saldoPedido(pedido), 0)

  function alternar(id: string) {
    setSeleccion((actual) => {
      const next = new Set(actual)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  return (
    <CardSection title={`Pedidos pendientes`}>
      {quien === 'admin' && (
        <p className="mb-3 text-xs text-gris">Para pagar solo algunos (por ejemplo, los que ya se pagaron antes de usar esta pantalla), marcalos y usá “Marcar seleccionados”.</p>
      )}
      <ul className="-my-3 divide-y divide-linea">
        {pedidos.map((pedido) => (
          <PedidoSaldoFila
            key={pedido._id}
            pedido={pedido}
            quien={quien}
            despues={despuesDelCorte(pedido, hasta)}
            seleccionado={quien === 'admin' ? seleccion.has(pedido._id) : undefined}
            onAlternar={() => alternar(pedido._id)}
          />
        ))}
      </ul>
      {elegidos.length > 0 && (
        <div className="sticky bottom-20 mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-azul px-4 py-3 text-sm text-white shadow-lg md:bottom-4">
          <span className="tabular">
            {plural(elegidos.length, 'seleccionado', 'seleccionados')} · {sentidoSaldo(saldoElegidos, 'admin').toLowerCase()} {saldoElegidos !== 0 && formatGs(Math.abs(saldoElegidos))}
          </span>
          <span className="flex gap-2">
            <Button size="sm" variant="ghost" className="text-white hover:bg-white/10" onClick={() => setSeleccion(new Set())}>
              Quitar selección
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setPagando(true)}>
              Marcar seleccionados
            </Button>
          </span>
        </div>
      )}
      {pagando && (
        <LiquidarDialog
          titulo={`¿Marcar ${plural(elegidos.length, 'pedido', 'pedidos')} como pagado${elegidos.length === 1 ? '' : 's'}?`}
          descripcion={`${saldoElegidos === 0 ? 'Saldo en cero' : `${sentidoSaldo(saldoElegidos, 'admin')} ${formatGs(Math.abs(saldoElegidos))}`} por ${elegidos.map((pedido) => codigoPedido(pedido)).join(', ')}.`}
          body={{ ids: elegidos.map((pedido) => pedido._id), liquidado: true }}
          onClose={() => {
            setPagando(false)
            setSeleccion(new Set())
          }}
        />
      )}
    </CardSection>
  )
}

/** Entregados que todavía no están en el saldo: falta que el delivery rinda lo que cobró. No se pueden pagar. */
function PorRendir({ vendedorId, porRendir, quien }: { vendedorId: string; porRendir: { pedidos: number }; quien: Quien }) {
  const pedidos = usePedidosPorRendir(vendedorId)
  return (
    <CardSection title="Esperan la rendición" className="mt-5">
      <p className="mb-3 text-xs text-gris">
        Ya se entregaron, pero el delivery todavía no rindió lo que cobró. {quien === 'admin' ? 'Entran en el saldo cuando se marcan como rendidos.' : 'Entran en tu saldo cuando lo rinda.'}
      </p>
      {pedidos.isPending ? (
        <PageLoader />
      ) : pedidos.isError ? (
        <ErrorState message={getErrorMessage(pedidos.error)} onRetry={() => pedidos.refetch()} />
      ) : (
        <>
          <ul className="-my-3 divide-y divide-linea">
            {pedidos.data.datos.map((pedido) => (
              <PedidoSaldoFila key={pedido._id} pedido={pedido} quien={quien} />
            ))}
          </ul>
          {porRendir.pedidos > pedidos.data.datos.length && (
            <p className="mt-4 text-xs text-gris">Se muestran los {pedidos.data.datos.length} más nuevos de {porRendir.pedidos}.</p>
          )}
        </>
      )}
    </CardSection>
  )
}

function Pagos({ pagos, quien }: { pagos: Pago[]; quien: Quien }) {
  const toast = useToast()
  const liquidacion = useLiquidacion()
  const [deshaciendo, setDeshaciendo] = useState<Pago | null>(null)
  return (
    <div className="space-y-4">
      {pagos.map((pago) => (
        <CardSection
          key={pago.liquidadoAt}
          title={
            <span className="flex flex-wrap items-baseline gap-x-2">
              Pagado el {formatFecha(pago.liquidadoAt)}
              <span className="tabular text-sm font-semibold text-gris">
                · {plural(pago.pedidos.length, 'pedido', 'pedidos')} · <SaldoMonto saldo={pago.saldo} />
              </span>
            </span>
          }
          action={
            quien === 'admin' ? (
              <Button size="sm" variant="danger" onClick={() => setDeshaciendo(pago)}>
                Deshacer<span className="sr-only"> el pago del {formatFecha(pago.liquidadoAt)}</span>
              </Button>
            ) : undefined
          }
        >
          <ul className="-my-3 divide-y divide-linea">
            {pago.pedidos.map((pedido) => (
              <PedidoSaldoFila key={pedido._id} pedido={pedido} quien={quien} />
            ))}
          </ul>
        </CardSection>
      ))}
      {deshaciendo && (
        <ConfirmDialog
          open
          tone="danger"
          title="¿Deshacer este pago?"
          description={`${plural(deshaciendo.pedidos.length, 'pedido vuelve', 'pedidos vuelven')} a quedar pendientes de pago (${formatGs(Math.abs(deshaciendo.saldo))}).`}
          confirmLabel="Sí, deshacer"
          loading={liquidacion.isPending}
          onClose={() => !liquidacion.isPending && setDeshaciendo(null)}
          onConfirm={() =>
            liquidacion.mutate(
              { ids: deshaciendo.pedidos.map((pedido) => pedido._id), liquidado: false },
              {
                onSuccess: ({ actualizados }) => toast.success(`${plural(actualizados, 'pedido volvió', 'pedidos volvieron')} a pendiente.`),
                onError: (error) => toast.error(getErrorMessage(error)),
                onSettled: () => setDeshaciendo(null),
              },
            )
          }
        />
      )}
    </div>
  )
}

function PedidoSaldoFila({
  pedido,
  quien,
  despues,
  seleccionado,
  onAlternar,
}: {
  pedido: Pedido
  quien: Quien
  despues?: boolean
  /** undefined = sin casilla (vendedor o historial). */
  seleccionado?: boolean
  onAlternar?: () => void
}) {
  const saldo = saldoPedido(pedido)
  const enlace = quien === 'admin' ? `/admin/pedidos/${pedido._id}` : `/pedidos/${pedido._id}`
  return (
    <li className={cn('group relative -mx-3 flex items-start gap-3 rounded-xl px-3 py-3 text-sm transition-colors hover:bg-crema/50', seleccionado && 'bg-celeste-50/50')}>
      {seleccionado !== undefined && (
        <input
          type="checkbox"
          className="relative z-10 mt-1 size-4 shrink-0 accent-azul"
          checked={seleccionado}
          onChange={onAlternar}
          aria-label={`Seleccionar ${codigoPedido(pedido)}`}
        />
      )}
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Link to={enlace} className="font-semibold text-tinta after:absolute after:inset-0 group-hover:text-azul">
            {codigoPedido(pedido)}
          </Link>
          <span className="min-w-0 truncate">{pedido.nombreCliente}</span>
          {pedido.noRecibidoAt && <EstadoBadge pedido={pedido} />}
          {despues && <Badge className="bg-naranja-50 text-naranja-700">Después del corte</Badge>}
        </p>
        <p className="tabular text-xs text-gris">
          {pedido.noRecibidoAt ? (
            `Registrado ${formatFecha(pedido.noRecibidoAt)} · envío − ${formatGs(pedido.costoDelivery)}: el delivery hizo el viaje`
          ) : (
            <>
              Entregado {formatFecha(pedido.entregadoAt)} · a rendir {formatGs(pedido.montoARendir)}
              {pedido.totalCostoCatalogo ? ` · catálogo − ${formatGs(pedido.totalCostoCatalogo)}` : ''}
              {pedido.costoFulfillment ? ` · fulfillment − ${formatGs(pedido.costoFulfillment)}` : ''}
            </>
          )}
        </p>
      </div>
      <div className="shrink-0 text-right">
        <SaldoMonto saldo={saldo} className="block" />
        <span className="text-xs text-gris">{saldo < 0 ? (quien === 'admin' ? 'debe' : 'debés') : saldo > 0 ? 'a favor' : ''}</span>
      </div>
    </li>
  )
}
