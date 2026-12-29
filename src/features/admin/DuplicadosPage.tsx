import { useState } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/Button'
import { Badge, Card, EmptyState, ErrorState, PageHeader } from '@/components/ui/Card'
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog'
import { Icon } from '@/components/ui/Icon'
import { PageLoader } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/useToast'
import {
  useDescartarDuplicados,
  useDuplicados,
  useResolverDuplicados,
  type GrupoDuplicado,
  type PedidoDuplicado,
} from '@/features/pedidos/api'
import { EstadoBadge } from '@/features/pedidos/components/EstadoBadge'
import { TelLink } from '@/features/pedidos/components/PedidoDetalle'
import { codigoPedido } from '@/features/pedidos/numero'
import { etiquetaEstado } from '@/features/pedidos/types'
import { textoUbicacion } from '@/features/pedidos/ubicacion'
import { getErrorMessage } from '@/lib/api/client'
import { formatFechaHora, formatGs } from '@/lib/format'

const codigos = (pedidos: PedidoDuplicado[]) => pedidos.map(codigoPedido).join(', ')
const reemplazados = (grupo: GrupoDuplicado, elegido: PedidoDuplicado) => grupo.pedidos.filter(({ _id }) => elegido.reemplaza.includes(_id))

/** CU-33: el mismo cliente (por teléfono) pidió el mismo producto más de una vez. El admin decide cuál queda. */
export function DuplicadosPage() {
  const query = useDuplicados()
  const [quedarse, setQuedarse] = useState<{ grupo: GrupoDuplicado; elegido: PedidoDuplicado } | null>(null)
  const [descartar, setDescartar] = useState<GrupoDuplicado | null>(null)

  return (
    <>
      <Link to="/admin/pedidos" className="mb-3 inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-azul hover:underline">
        <Icon name="back" className="size-4" /> Pedidos
      </Link>
      <PageHeader
        title="Posibles duplicados"
        description="Clientes que pidieron el mismo producto más de una vez y todavía tienen un pedido sin entregar. Confirmá con el cliente cuál quiere."
      />
      {query.isPending ? (
        <PageLoader />
      ) : query.isError ? (
        <ErrorState message={getErrorMessage(query.error)} onRetry={() => query.refetch()} />
      ) : query.data.total === 0 ? (
        <EmptyState title="No hay pedidos duplicados" description="Acá aparecen los pedidos sin entregar con el mismo teléfono y el mismo producto." />
      ) : (
        <ul className="space-y-5">
          {query.data.datos.map((grupo) => (
            <li key={grupo.pedidos.map(({ _id }) => _id).join()}>
              <Grupo grupo={grupo} onQuedarse={(elegido) => setQuedarse({ grupo, elegido })} onDescartar={() => setDescartar(grupo)} />
            </li>
          ))}
        </ul>
      )}
      {quedarse && (
        <QuedarseDialog elegido={quedarse.elegido} cancelados={reemplazados(quedarse.grupo, quedarse.elegido)} onClose={() => setQuedarse(null)} />
      )}
      {descartar && <DescartarDialog grupo={descartar} onClose={() => setDescartar(null)} />}
    </>
  )
}

interface GrupoProps {
  grupo: GrupoDuplicado
  onQuedarse: (elegido: PedidoDuplicado) => void
  onDescartar: () => void
}

function Grupo({ grupo, onQuedarse, onDescartar }: GrupoProps) {
  const ultimo = grupo.pedidos[grupo.pedidos.length - 1]
  return (
    <Card className="p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 space-y-1">
          <h2 className="flex flex-wrap items-center gap-2 text-lg font-bold text-tinta">
            {ultimo.nombreCliente}
            {grupo.posible && <Badge className="bg-apagado-50 text-apagado">Posible</Badge>}
            {grupo.mismoVendedor && <Badge className="bg-celeste-50 text-azul">Mismo vendedor</Badge>}
          </h2>
          <p className="text-sm text-gris">
            {grupo.posible
              ? 'Coincide el teléfono. Hay productos escritos a mano: compará si son los mismos.'
              : `Pidió ${grupo.pedidos.length} veces: ${grupo.productos.join(' y ')}`}
          </p>
        </div>
        <div className="text-sm">
          <TelLink contacto={ultimo.contactoCliente} />
        </div>
      </div>
      <ul className="mt-4 grid gap-3 md:grid-cols-2">
        {grupo.pedidos.map((pedido) => (
          <li key={pedido._id} className="flex flex-col rounded-xl border border-linea p-4">
            <PedidoResumen pedido={pedido} />
            {pedido.reemplaza.length > 0 && (
              <Button block variant="secondary" className="mt-4" aria-label={`Quedarse con el pedido ${codigoPedido(pedido)}`} onClick={() => onQuedarse(pedido)}>
                Quedarse con este
              </Button>
            )}
          </li>
        ))}
      </ul>
      <div className="mt-3 flex justify-end">
        <Button variant="ghost" aria-label={`Son compras distintas: ${codigos(grupo.pedidos)}`} onClick={onDescartar}>
          Son compras distintas
        </Button>
      </div>
    </Card>
  )
}

function PedidoResumen({ pedido }: { pedido: PedidoDuplicado }) {
  const filas = [
    { label: 'Vendedor', value: <>{pedido.vendedorNombre}{pedido.vendedorContacto && <div><TelLink contacto={pedido.vendedorContacto} /></div>}</> },
    { label: 'Cliente', value: pedido.nombreCliente },
    { label: 'Entrega', value: `${pedido.zonaNombre} · ${textoUbicacion(pedido.ubicacionEntrega)}` },
    { label: 'Cargado', value: formatFechaHora(pedido.createdAt) },
    ...(pedido.entregadoAt ? [{ label: 'Entregado', value: formatFechaHora(pedido.entregadoAt) }] : []),
    { label: 'Delivery', value: pedido.repartidor?.nombre ?? 'Sin asignar' },
  ]
  return (
    <div className="flex-1 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <Link to={`/admin/pedidos/${pedido._id}`} className="tabular font-bold text-azul hover:underline">
          Pedido {codigoPedido(pedido)}
        </Link>
        <EstadoBadge pedido={pedido} />
      </div>
      <ul className="space-y-1 text-sm font-medium text-tinta">
        {pedido.productos.map((producto, index) => (
          <li key={index} className="flex justify-between gap-3">
            <span className="min-w-0 break-words">{producto.cantidad} × {producto.nombre}</span>
            <span className="tabular shrink-0">{formatGs(producto.cantidad * producto.precioUnitario)}</span>
          </li>
        ))}
      </ul>
      <dl className="space-y-1.5 text-sm">
        {filas.map(({ label, value }) => (
          <div key={label} className="flex gap-3">
            <dt className="w-20 shrink-0 text-gris">{label}</dt>
            <dd className="min-w-0 break-words text-tinta">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

function QuedarseDialog({ elegido, cancelados, onClose }: { elegido: PedidoDuplicado; cancelados: PedidoDuplicado[]; onClose: () => void }) {
  const toast = useToast()
  const resolver = useResolverDuplicados()
  const tomados = cancelados.filter(({ estado }) => estado === 'TOMADO')
  const aprueba = elegido.enRevision
  const devuelveStock = cancelados.some(({ productos }) => productos.some(({ catalogoId }) => catalogoId))
  const cerrar = () => !resolver.isPending && onClose()

  function confirmar() {
    resolver.mutate(
      { conservar: elegido._id, cancelar: cancelados.map(({ _id, estado }) => ({ id: _id, estado })) },
      {
        onSuccess: () => toast.success(`Queda el pedido ${codigoPedido(elegido)}. Cancelado: ${codigos(cancelados)}.`),
        onError: (error) => toast.error(getErrorMessage(error)),
        onSettled: onClose,
      },
    )
  }

  return (
    <Dialog
      open
      onClose={cerrar}
      title={`Quedarse con el pedido ${codigoPedido(elegido)}`}
      description={`Es el de ${elegido.vendedorNombre}. ${cancelados.length === 1 ? 'Se cancela el otro' : 'Se cancelan los otros'}:`}
      footer={
        <>
          <Button variant="secondary" onClick={cerrar} disabled={resolver.isPending}>
            Volver
          </Button>
          <Button variant="danger" onClick={confirmar} loading={resolver.isPending}>
            Cancelar {codigos(cancelados)}
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-sm">
        <ul className="space-y-1 font-medium text-tinta">
          {cancelados.map((pedido) => (
            <li key={pedido._id}>
              {codigoPedido(pedido)} de {pedido.vendedorNombre} · {etiquetaEstado(pedido)} · {formatGs(pedido.totalVenta)}
            </li>
          ))}
        </ul>
        {tomados.length > 0 && (
          <div className="rounded-xl bg-naranja-50 px-3 py-2.5 text-naranja-700">
            <p className="flex items-center gap-2 font-semibold">
              <Icon name="alert" className="size-4 shrink-0" /> El delivery ya lo tiene: avisale antes de cancelar
            </p>
            <ul className="mt-1.5 space-y-1">
              {tomados.map((pedido) => (
                <li key={pedido._id}>
                  {codigoPedido(pedido)}: {pedido.repartidor?.nombre ?? 'sin datos del delivery'}{' '}
                  {pedido.repartidor?.contacto && <TelLink contacto={pedido.repartidor.contacto} />}
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="text-gris">
          El vendedor va a ver el motivo “Duplicado: el cliente se quedó con {elegido.numero ? `el pedido #${elegido.numero}` : 'otro pedido'}”.
          {aprueba && ` El ${codigoPedido(elegido)} sale de revisión y pasa al delivery de su zona.`}
          {devuelveStock && ' Las unidades vuelven al stock del catálogo.'}
        </p>
      </div>
    </Dialog>
  )
}

function DescartarDialog({ grupo, onClose }: { grupo: GrupoDuplicado; onClose: () => void }) {
  const toast = useToast()
  const descartar = useDescartarDuplicados()
  const retenidos = grupo.pedidos.filter(({ enRevision }) => enRevision)
  return (
    <ConfirmDialog
      open
      title="¿Son compras distintas?"
      description={
        retenidos.length > 0
          ? `Se entregan todos: ${codigos(retenidos)} sale de revisión y pasa al delivery de su zona. No vuelven a aparecer juntos en esta lista.`
          : `Los pedidos ${codigos(grupo.pedidos)} siguen como están y no vuelven a aparecer juntos en esta lista.`
      }
      confirmLabel="Sí, son distintas"
      loading={descartar.isPending}
      onClose={() => !descartar.isPending && onClose()}
      onConfirm={() =>
        descartar.mutate(
          grupo.pedidos.map(({ _id }) => _id),
          {
            onSuccess: () => toast.success(`Pedidos ${codigos(grupo.pedidos)}: compras distintas.`),
            onError: (error) => toast.error(getErrorMessage(error)),
            onSettled: onClose,
          },
        )
      }
    />
  )
}
