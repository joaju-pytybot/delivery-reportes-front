import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/Button'
import { Card, CardSection, EmptyState, ErrorState, PageHeader } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/Dialog'
import { Icon } from '@/components/ui/Icon'
import { Pagination } from '@/components/ui/Pagination'
import { PageLoader } from '@/components/ui/Spinner'
import { Tabs } from '@/components/ui/Tabs'
import { useToast } from '@/components/ui/useToast'
import { codigoPedido } from '@/features/pedidos/numero'
import { LiquidarDialog } from '@/features/saldos/LiquidarDialog'
import { plural, sentidoSaldo } from '@/features/saldos/saldo'
import { SaldoMonto } from '@/features/saldos/SaldoMonto'
import { useUsuarioPorId } from '@/features/usuarios/api'
import { getErrorMessage } from '@/lib/api/client'
import { formatFecha, formatFechaHora, formatGs } from '@/lib/format'
import { useLiquidacionProveedor, useSaldosProveedores, useVentasProveedor, type LiquidacionProveedorBody, type SaldoProveedor, type VentaProveedor } from './api'
import { FilaVenta, type Quien } from './FilaVenta'
import { agruparPagos, type PagoProveedor } from './venta'

type Tab = 'pendiente' | 'liquidado'
type Liquidacion = ReturnType<typeof useLiquidacionProveedor>
const POR_PAGINA = 100

interface Props {
  proveedorId: string
  /** El admin paga y deshace; el proveedor solo consulta el suyo. */
  quien: Quien
  volver?: { to: string; label: string }
}

const sentido = (saldo: number, quien: Quien) => sentidoSaldo(saldo, quien === 'admin' ? 'admin' : 'vendedor')
/** "La empresa le debe 72.500 Gs", para los diálogos del admin. */
const saldoEnPalabras = (saldo: number) => (saldo === 0 ? 'Saldo en cero' : `${sentidoSaldo(saldo, 'admin')} ${formatGs(Math.abs(saldo))}`)

/** CU-32: lo que se le debe a un proveedor y los pedidos entregados que lo forman. Es aparte del saldo de cada vendedor. */
export function SaldoProveedorPage({ proveedorId, quien, volver }: Props) {
  const [params, setParams] = useSearchParams()
  const tab: Tab = params.get('tab') === 'liquidados' ? 'liquidado' : 'pendiente'
  const pagina = Math.max(1, Math.trunc(Number(params.get('pagina'))) || 1)
  const liquidado = tab === 'liquidado'
  const esAdmin = quien === 'admin'
  // El proveedor no indica de quién: la API le da lo suyo.
  const deQuien = esAdmin ? proveedorId : undefined
  const saldos = useSaldosProveedores({ proveedorId: deQuien, liquidado })
  const ventas = useVentasProveedor({ proveedorId: deQuien, pago: liquidado ? 'pagado' : 'porPagar', pagina, limite: POR_PAGINA })
  const fila = saldos.data?.datos.find((dato) => dato.proveedorId === proveedorId)
  // Acá y no en cada lista: al pagar (o deshacer) todo, la lista desaparece y se perdería el aviso.
  const liquidacion = useLiquidacionProveedor()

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
        title={esAdmin ? <TituloAdmin proveedorId={proveedorId} /> : 'Mi saldo'}
        description={
          esAdmin
            ? 'Lo que valen sus productos en los pedidos entregados y rendidos, menos el fulfillment de cada uno. Marcá el saldo como pagado cuando se lo pagues (o te pague) fuera del sistema.'
            : 'Lo que la empresa te debe por tus productos vendidos: tu precio menos el fulfillment de cada pedido. Entra cuando el pedido se entregó y el delivery rindió la plata.'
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

      {saldos.isPending || ventas.isPending ? (
        <PageLoader />
      ) : saldos.isError || ventas.isError ? (
        <ErrorState
          message={getErrorMessage(saldos.error ?? ventas.error)}
          onRetry={() => {
            void saldos.refetch()
            void ventas.refetch()
          }}
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-[320px_minmax(0,1fr)] lg:items-start">
          <Resumen fila={fila} hasta={liquidado ? undefined : saldos.data.hasta} quien={quien} proveedorId={proveedorId} liquidacion={liquidacion} />
          <div className="min-w-0">
            {ventas.data.total === 0 ? (
              <EmptyState
                title={liquidado ? 'Todavía no hay pagos registrados' : 'No hay pedidos pendientes'}
                description={liquidado ? 'Cuando se marque un saldo como pagado, aparece acá.' : `Los pedidos con productos ${esAdmin ? 'suyos' : 'tuyos'} aparecen acá cuando el delivery rinde lo que cobró, hasta que se pagan.`}
              />
            ) : liquidado ? (
              <Pagos pagos={agruparPagos(ventas.data.datos)} quien={quien} proveedorId={proveedorId} liquidacion={liquidacion} />
            ) : (
              <Pendientes ventas={ventas.data.datos} quien={quien} proveedorId={proveedorId} liquidacion={liquidacion} />
            )}
            <Pagination pagina={ventas.data.pagina} limite={ventas.data.limite} total={ventas.data.total} onChange={(value) => cambiar({ pagina: value })} />
            {!liquidado && fila && fila.porRendir.pedidos > 0 && <PorRendir proveedorId={deQuien} total={fila.porRendir.pedidos} quien={quien} />}
          </div>
        </div>
      )}
    </>
  )
}

function TituloAdmin({ proveedorId }: { proveedorId: string }) {
  const usuario = useUsuarioPorId(proveedorId)
  return <>Saldo de {usuario.data?.nombre ?? 'proveedor'}</>
}

function Resumen({ fila, hasta, quien, proveedorId, liquidacion }: { fila?: SaldoProveedor; hasta?: string; quien: Quien; proveedorId: string; liquidacion: Liquidacion }) {
  const [pagando, setPagando] = useState(false)
  const saldo = fila?.saldo ?? 0
  const pendiente = hasta !== undefined
  const body: LiquidacionProveedorBody | null = hasta ? { proveedorId, hasta, liquidado: true } : null
  return (
    <Card className="overflow-hidden lg:sticky lg:top-24">
      <div className="px-5 py-4">
        <p className="text-xs font-semibold text-gris">{pendiente ? sentido(saldo, quien) : quien === 'admin' ? 'Total liquidado' : 'Total ya pagado'}</p>
        <SaldoMonto saldo={saldo} className="block text-3xl" />
        {pendiente && <p className="mt-1 text-xs text-gris">Hasta el {formatFechaHora(hasta)}.</p>}
      </div>
      <dl className="tabular space-y-2 border-t border-linea px-5 py-4 text-sm">
        <Fila label="Pedidos entregados" valor={String(fila?.pedidos ?? 0)} />
        <Fila label={quien === 'admin' ? 'Sus productos' : 'Tus productos'} valor={formatGs(fila?.monto ?? 0)} />
        <Fila label="Fulfillment" valor={fila?.fulfillment ? `− ${formatGs(fila.fulfillment)}` : '—'} />
      </dl>
      {pendiente && fila && fila.porRendir.pedidos > 0 && (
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
      {pagando && fila && body && (
        <LiquidarDialog
          titulo={`¿Saldaste las cuentas con ${fila.nombre}?`}
          descripcion={`${saldoEnPalabras(saldo)} por ${plural(fila.pedidos, 'pedido entregado', 'pedidos entregados')} hasta el ${formatFechaHora(hasta)}. Se marcan como pagados.`}
          body={body}
          liquidacion={liquidacion}
          onClose={() => setPagando(false)}
        />
      )}
    </Card>
  )
}

function Fila({ label, valor }: { label: string; valor: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-gris">{label}</dt>
      <dd className="font-semibold">{valor}</dd>
    </div>
  )
}

function Pendientes({ ventas, quien, proveedorId, liquidacion }: { ventas: VentaProveedor[]; quien: Quien; proveedorId: string; liquidacion: Liquidacion }) {
  const [seleccion, setSeleccion] = useState<Set<string>>(() => new Set())
  const [pagando, setPagando] = useState(false)
  const elegidas = ventas.filter((venta) => seleccion.has(venta._id))
  const saldo = elegidas.reduce((total, venta) => total + venta.saldo, 0)
  const body: LiquidacionProveedorBody = { proveedorId, ids: elegidas.map((venta) => venta._id), liquidado: true }

  function alternar(id: string) {
    setSeleccion((actual) => {
      const next = new Set(actual)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  return (
    <CardSection title="Pedidos pendientes">
      {quien === 'admin' && <p className="mb-3 text-xs text-gris">Para pagar solo algunos, marcalos y usá “Marcar seleccionados”.</p>}
      <ul className="-my-3 divide-y divide-linea">
        {ventas.map((venta) => (
          <FilaVenta key={venta._id} venta={venta} quien={quien} seleccionada={quien === 'admin' ? seleccion.has(venta._id) : undefined} onAlternar={() => alternar(venta._id)} />
        ))}
      </ul>
      {elegidas.length > 0 && (
        <div className="sticky bottom-20 z-20 mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-azul px-4 py-3 text-sm text-white shadow-lg md:bottom-4">
          <span className="tabular">
            {plural(elegidas.length, 'seleccionado', 'seleccionados')} · {sentidoSaldo(saldo, 'admin').toLowerCase()} {saldo !== 0 && formatGs(Math.abs(saldo))}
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
          titulo={`¿Marcar ${plural(elegidas.length, 'pedido', 'pedidos')} como pagado${elegidas.length === 1 ? '' : 's'}?`}
          descripcion={`${saldoEnPalabras(saldo)} por ${elegidas.map((venta) => codigoPedido(venta)).join(', ')}.`}
          body={body}
          liquidacion={liquidacion}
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
function PorRendir({ proveedorId, total, quien }: { proveedorId?: string; total: number; quien: Quien }) {
  const ventas = useVentasProveedor({ proveedorId, pago: 'porRendir', limite: POR_PAGINA })
  return (
    <CardSection title="Esperan la rendición" className="mt-5">
      <p className="mb-3 text-xs text-gris">
        Ya se entregaron, pero el delivery todavía no rindió lo que cobró. {quien === 'admin' ? 'Entran en el saldo cuando se marcan como rendidos.' : 'Entran en tu saldo cuando lo rinda.'}
      </p>
      {ventas.isPending ? (
        <PageLoader />
      ) : ventas.isError ? (
        <ErrorState message={getErrorMessage(ventas.error)} onRetry={() => ventas.refetch()} />
      ) : (
        <>
          <ul className="-my-3 divide-y divide-linea">
            {ventas.data.datos.map((venta) => (
              <FilaVenta key={venta._id} venta={venta} quien={quien} />
            ))}
          </ul>
          {total > ventas.data.datos.length && <p className="mt-4 text-xs text-gris">Se muestran los {ventas.data.datos.length} más nuevos de {total}.</p>}
        </>
      )}
    </CardSection>
  )
}

function Pagos({ pagos, quien, proveedorId, liquidacion }: { pagos: PagoProveedor[]; quien: Quien; proveedorId: string; liquidacion: Liquidacion }) {
  const toast = useToast()
  const [deshaciendo, setDeshaciendo] = useState<PagoProveedor | null>(null)
  return (
    <div className="space-y-4">
      {pagos.map((pago) => (
        <CardSection
          key={pago.pagadoAt}
          title={
            <span className="flex flex-wrap items-baseline gap-x-2">
              Pagado el {formatFecha(pago.pagadoAt)}
              <span className="tabular text-sm font-semibold text-gris">
                · {plural(pago.ventas.length, 'pedido', 'pedidos')} · <SaldoMonto saldo={pago.saldo} />
              </span>
            </span>
          }
          action={
            quien === 'admin' ? (
              <Button size="sm" variant="danger" onClick={() => setDeshaciendo(pago)}>
                Deshacer<span className="sr-only"> el pago del {formatFecha(pago.pagadoAt)}</span>
              </Button>
            ) : undefined
          }
        >
          <ul className="-my-3 divide-y divide-linea">
            {pago.ventas.map((venta) => (
              <FilaVenta key={venta._id} venta={venta} quien={quien} />
            ))}
          </ul>
        </CardSection>
      ))}
      {deshaciendo && (
        <ConfirmDialog
          open
          tone="danger"
          title="¿Deshacer este pago?"
          description={`${plural(deshaciendo.ventas.length, 'pedido vuelve', 'pedidos vuelven')} a quedar pendientes de pago (${formatGs(Math.abs(deshaciendo.saldo))}).`}
          confirmLabel="Sí, deshacer"
          loading={liquidacion.isPending}
          onClose={() => !liquidacion.isPending && setDeshaciendo(null)}
          onConfirm={() =>
            liquidacion.mutate(
              { proveedorId, ids: deshaciendo.ventas.map((venta) => venta._id), liquidado: false },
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
