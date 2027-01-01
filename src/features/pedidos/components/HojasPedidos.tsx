import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Usuario } from '@/features/usuarios/types'
import { formatFecha, formatFechaHora, formatGs } from '@/lib/format'
import { cobraEnvioAparte, etiquetaDelivery } from '../cobro'
import { codigoPedido } from '../numero'
import { etiquetaEstado, type Pedido } from '../types'
import { ubicacionImpresa } from '../ubicacion'

export type ContactoDelivery = Pick<Usuario, 'nombre' | 'contacto'>

interface Props {
  pedidos: Pedido[]
  repartidorPorId?: (id: string) => ContactoDelivery | undefined
}

/**
 * Una hoja por pedido, solo visible al imprimir (ver `.impresion-pedidos` en index.css). Va directo
 * en el body para que la regla de impresión pueda ocultar el resto de la app. No lleva costos ni
 * ganancias: la hoja puede terminar en manos del delivery o del cliente.
 */
export function HojasPedidos({ pedidos, repartidorPorId }: Props) {
  const ordenados = [...pedidos].sort((a, b) => (a.numero ?? 0) - (b.numero ?? 0) || a.createdAt.localeCompare(b.createdAt))
  return createPortal(
    <div className="impresion-pedidos hidden bg-white text-sm text-black print:block" data-testid="impresion-pedidos">
      {ordenados.map((pedido) => (
        <HojaPedido key={pedido._id} pedido={pedido} repartidor={pedido.repartidorId ? repartidorPorId?.(pedido.repartidorId) : undefined} />
      ))}
    </div>,
    document.body,
  )
}

function HojaPedido({ pedido, repartidor }: { pedido: Pedido; repartidor?: ContactoDelivery }) {
  const transferido = !pedido.pagoDirectoVendedor ? (pedido.montoTransferencia ?? 0) : 0
  return (
    <article className="break-after-page break-inside-avoid last:break-after-auto" aria-label={`Pedido ${codigoPedido(pedido)}`}>
      <header className="flex items-end justify-between gap-4 border-b-2 border-black pb-2">
        <div>
          <p className="text-xs font-semibold tracking-wide uppercase">Ato Logística</p>
          <h1 className="text-2xl font-extrabold">Pedido {codigoPedido(pedido)}</h1>
        </div>
        <div className="text-right">
          <p className="font-bold uppercase">{etiquetaEstado(pedido)}</p>
          <p className="tabular">Fecha del pedido: {formatFecha(pedido.fechaPedido)}</p>
        </div>
      </header>

      {pedido.estado === 'CANCELADO' && (
        <p className="mt-3 border border-black px-3 py-2 font-semibold">
          {pedido.noRecibidoAt ? 'El cliente no recibió el pedido. Registrado' : 'Pedido cancelado'} el {formatFechaHora(pedido.canceladoAt)}
          {pedido.motivoCancelacion ? `: ${pedido.motivoCancelacion}` : '.'}
        </p>
      )}

      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3">
        <Dato label="Cliente">{pedido.nombreCliente}</Dato>
        <Dato label="Contacto">{pedido.contactoCliente}</Dato>
        <Dato label="Entrega" completo>
          <span className="break-all">{ubicacionImpresa(pedido.ubicacionEntrega)}</span>
        </Dato>
        <Dato label="Zona">
          {pedido.zonaNombre}
          {pedido.zonaRequiereTransportadora && ' (transportadora)'}
        </Dato>
        <Dato label="Delivery">
          {pedido.repartidorId ? (repartidor?.nombre ?? 'Asignado') : 'Sin asignar'}
          {repartidor?.contacto && ` · ${repartidor.contacto}`}
        </Dato>
        <Dato label="Vendedor">
          {pedido.vendedorNombre}
          {pedido.vendedorContacto && ` · ${pedido.vendedorContacto}`}
        </Dato>
        <Dato label="Retiro">
          <span className="break-all">{ubicacionImpresa(pedido.ubicacionRetiro)}</span>
        </Dato>
      </dl>

      <table className="tabular mt-5 w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-black text-xs uppercase">
            <th scope="col" className="py-1.5 pr-2">Producto</th>
            <th scope="col" className="py-1.5 pr-2 text-right">Cant.</th>
            <th scope="col" className="py-1.5 pr-2 text-right">Precio</th>
            <th scope="col" className="py-1.5 text-right">Subtotal</th>
          </tr>
        </thead>
        <tbody>
          {pedido.productos.map((producto, index) => (
            <tr key={index} className="border-b border-gray-300">
              <td className="py-1.5 pr-2">{producto.nombre}</td>
              <td className="py-1.5 pr-2 text-right">{producto.cantidad}</td>
              <td className="py-1.5 pr-2 text-right whitespace-nowrap">{formatGs(producto.precioUnitario)}</td>
              <td className="py-1.5 text-right whitespace-nowrap">{formatGs(producto.cantidad * producto.precioUnitario)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <Total label="Total de la venta" valor={formatGs(pedido.totalVenta)} />
          <Total label={etiquetaDelivery(cobraEnvioAparte(pedido))} valor={formatGs(pedido.costoDelivery)} />
          {transferido > 0 && <Total label="Transferido al vendedor" valor={`− ${formatGs(transferido)}`} />}
          <tr className="border-t-2 border-black text-base">
            <th scope="row" colSpan={3} className="py-2 pr-2 text-right">
              Cobrar al cliente
            </th>
            <td className="py-2 text-right font-extrabold whitespace-nowrap">{pedido.pagoDirectoVendedor ? 'No cobrar' : formatGs(pedido.montoTotal)}</td>
          </tr>
        </tfoot>
      </table>
      {pedido.pagoDirectoVendedor && <p className="mt-1 text-right font-semibold">El cliente ya le pagó todo al vendedor.</p>}

      {pedido.observaciones && (
        <section className="mt-5">
          <h2 className="text-xs font-semibold uppercase">Observaciones</h2>
          <p className="mt-1 whitespace-pre-line">{pedido.observaciones}</p>
        </section>
      )}
    </article>
  )
}

function Dato({ label, children, completo }: { label: string; children: ReactNode; completo?: boolean }) {
  return (
    <div className={completo ? 'col-span-2' : undefined}>
      <dt className="text-xs font-semibold uppercase">{label}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  )
}

function Total({ label, valor }: { label: string; valor: string }) {
  return (
    <tr>
      <th scope="row" colSpan={3} className="py-1 pr-2 text-right font-normal">
        {label}
      </th>
      <td className="py-1 text-right font-semibold whitespace-nowrap">{valor}</td>
    </tr>
  )
}
