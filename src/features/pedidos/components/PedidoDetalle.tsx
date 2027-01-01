import type { ReactNode } from 'react'
import { CardSection, DataList } from '@/components/ui/Card'
import { Icon } from '@/components/ui/Icon'
import { formatFecha, formatFechaHora, formatGs } from '@/lib/format'
import { telefonoParaLlamar, whatsappUrl } from '@/lib/telefono'
import { cobraEnvioAparte, etiquetaDelivery, metodoCobro, metodosCobro, transferido } from '../cobro'
import { ganancia } from '../form'
import { esEnvioTercerizado, gananciaEnvio } from '../tercerizado'
import { fechaAsignacion, type Pedido, type Ubicacion } from '../types'
import { enlaceMapa, textoUbicacion } from '../ubicacion'
import { EstadoBadge } from './EstadoBadge'
import { HistorialCambios } from './HistorialCambios'
import { PartesProveedores } from './PartesProveedores'
import { MotivoCancelacion } from './MotivoCancelacion'

/** Abre la ubicación: el link de Maps tal cual, o una búsqueda por coordenadas/dirección. */
export function UbicacionLink({ ubicacion }: { ubicacion: Ubicacion }) {
  return (
    <a href={enlaceMapa(ubicacion)} target="_blank" rel="noreferrer" className="inline-flex items-start gap-1.5 font-medium text-azul underline-offset-4 hover:underline">
      <Icon name="map" className="mt-0.5 size-4 shrink-0" />
      <span>
        {textoUbicacion(ubicacion)}
        <span className="sr-only"> (abre Google Maps)</span>
      </span>
    </a>
  )
}

/** Teléfono con acceso directo para llamar y para abrir WhatsApp. */
export function TelLink({ contacto }: { contacto: string }) {
  const telefono = telefonoParaLlamar(contacto)
  if (!telefono) return <>{contacto}</>
  const whatsapp = whatsappUrl(contacto)
  return (
    <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
      <a href={`tel:${telefono}`} className="inline-flex min-h-9 items-center gap-1.5 font-medium text-azul underline-offset-4 hover:underline">
        <Icon name="phone" className="size-4" /> {contacto}
        <span className="sr-only"> (llamar)</span>
      </a>
      {whatsapp && (
        <a
          href={whatsapp}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-exito-50 px-3 text-xs font-semibold text-exito ring-1 ring-exito/20 ring-inset hover:bg-exito/15"
        >
          <Icon name="chat" className="size-4" /> WhatsApp
          <span className="sr-only"> con {contacto} (abre WhatsApp)</span>
        </a>
      )}
    </span>
  )
}

/** Cuerpo completo del pedido; `acciones` y `extra` los decide cada vista según el rol. */
export function PedidoDetalle({
  pedido,
  acciones,
  extra,
  esAdmin = false,
}: {
  pedido: Pedido
  acciones?: ReactNode
  extra?: ReactNode
  /** Solo el admin ve lo que le costó a la empresa y cuánto ganó (CU-22). */
  esAdmin?: boolean
}) {
  const asignadoAt = fechaAsignacion(pedido)
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
      <div className="space-y-5">
        <CardSection title="Cliente y entrega" action={<EstadoBadge pedido={pedido} />}>
          <DataList
            items={[
              { label: 'Cliente', value: pedido.nombreCliente },
              { label: 'Contacto', value: <TelLink contacto={pedido.contactoCliente} /> },
              { label: 'Retiro', value: <UbicacionLink ubicacion={pedido.ubicacionRetiro} /> },
              { label: 'Entrega', value: <UbicacionLink ubicacion={pedido.ubicacionEntrega} /> },
              {
                label: 'Zona',
                value: (
                  <span className="inline-flex flex-wrap items-center gap-2">
                    {pedido.zonaNombre}
                    {pedido.zonaRequiereTransportadora && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-cafe-50 px-2 py-0.5 text-xs font-semibold text-cafe">
                        <Icon name="truck" className="size-3.5" /> Transportadora
                      </span>
                    )}
                  </span>
                ),
              },
              {
                label: 'Vendedor',
                value: (
                  <span className="inline-flex flex-col gap-1">
                    <span>{pedido.vendedorNombre}</span>
                    {pedido.vendedorContacto && <TelLink contacto={pedido.vendedorContacto} />}
                  </span>
                ),
              },
              ...(pedido.observaciones ? [{ label: 'Observaciones', value: <span className="whitespace-pre-line">{pedido.observaciones}</span>, full: true }] : []),
            ]}
          />
        </CardSection>

        <CardSection title={`Productos (${pedido.productos.length})`}>
          <ul className="divide-y divide-linea">
            {pedido.productos.map((producto, index) => (
              <li key={index} className="flex items-baseline justify-between gap-4 py-2.5 text-sm first:pt-0 last:pb-0">
                <span className="min-w-0">
                  <span className="font-semibold">{producto.nombre}</span>
                  <span className="tabular text-gris">
                    {' '}
                    · {producto.cantidad} × {formatGs(producto.precioUnitario)}
                  </span>
                  {producto.catalogoId && (
                    <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-celeste-50 px-2 py-0.5 align-middle text-xs font-semibold text-azul">
                      <Icon name="store" className="size-3.5" /> Catálogo
                    </span>
                  )}
                </span>
                <span className="text-right">
                  <span className="tabular block font-semibold whitespace-nowrap">{formatGs(producto.cantidad * producto.precioUnitario)}</span>
                  {producto.costoUnitario !== undefined && (
                    <span className="tabular block text-xs whitespace-nowrap text-gris">Costo {formatGs(producto.cantidad * producto.costoUnitario)}</span>
                  )}
                  {esAdmin && producto.costoCompraUnitario !== undefined && (
                    <span className="tabular block text-xs whitespace-nowrap text-gris">
                      {producto.proveedorId ? 'Costo del proveedor' : 'Compra'} {formatGs(producto.cantidad * producto.costoCompraUnitario)}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </CardSection>

        {extra}
      </div>

      <div className="space-y-5 lg:sticky lg:top-24">
        <CardSection title="Importes">
          <dl className="tabular space-y-2.5 text-sm">
            <Fila label="Total de la venta" valor={formatGs(pedido.totalVenta)} />
            <Fila label={etiquetaDelivery(cobraEnvioAparte(pedido))} valor={formatGs(pedido.costoDelivery)} />
            {pedido.noRecibidoAt ? (
              <NoRecibido pedido={pedido} />
            ) : (
              <>
                {!pedido.pagoDirectoVendedor && (pedido.montoTransferencia ?? 0) > 0 && (
                  <Fila label="Transferido al vendedor" valor={formatGs(pedido.montoTransferencia ?? 0)} />
                )}
                <div className="flex justify-between gap-3 border-t border-linea pt-2.5">
                  <dt className="font-semibold">El delivery cobra</dt>
                  <dd className="font-extrabold text-azul-900">{formatGs(pedido.montoTotal)}</dd>
                </div>
                {pedido.estado === 'ENTREGADO' ? <CobroEntregado pedido={pedido} /> : pedido.pagoDirectoVendedor && <NoCobrar />}
                <div className="rounded-lg bg-cafe-50 px-3 py-2">
                  <div className="flex justify-between gap-3">
                    <dt className="font-semibold text-cafe">A rendir</dt>
                    <dd className="font-extrabold text-cafe">{formatGs(pedido.montoARendir)}</dd>
                  </div>
                </div>
                {pedido.totalCosto !== null && pedido.totalCosto !== undefined && (
                  <>
                    <Fila label="Costo de los productos" valor={formatGs(pedido.totalCosto)} />
                    {(pedido.costoFulfillment ?? 0) > 0 && <Fila label="Fulfillment" valor={formatGs(pedido.costoFulfillment ?? 0)} />}
                    <div className="flex justify-between gap-3">
                      <dt className="font-semibold text-exito">Ganancia</dt>
                      <dd className="font-extrabold text-exito">{formatGs(ganancia(pedido, pedido.totalCosto) ?? 0)}</dd>
                    </div>
                  </>
                )}
                {esAdmin && <GananciaEmpresa pedido={pedido} />}
              </>
            )}
            {esAdmin && esEnvioTercerizado(pedido) && <EnvioTercerizado pedido={pedido} />}
          </dl>
        </CardSection>

        {acciones && <div className="space-y-2">{acciones}</div>}

        {esAdmin && pedido.proveedores?.length ? <PartesProveedores pedido={pedido} partes={pedido.proveedores} /> : null}

        <CardSection title="Seguimiento">
          <ol className="space-y-3 text-sm">
            <Hito label="Fecha del pedido" valor={formatFecha(pedido.fechaPedido)} hecho />
            <Hito label="Creado" valor={formatFechaHora(pedido.createdAt)} hecho />
            {/* Con delivery pero sin fecha conocida (pedidos viejos, vista del delivery) no se muestra. */}
            {(asignadoAt || (!pedido.repartidorId && pedido.estado !== 'CANCELADO')) && (
              <Hito label="Asignado" valor={formatFechaHora(asignadoAt)} hecho={Boolean(asignadoAt)} />
            )}
            {pedido.estado === 'CANCELADO' ? (
              <>
                {pedido.noRecibidoAt && pedido.tomadoAt && <Hito label="Tomado" valor={formatFechaHora(pedido.tomadoAt)} hecho />}
                <Hito label={pedido.noRecibidoAt ? 'No recibido' : 'Cancelado'} valor={formatFechaHora(pedido.noRecibidoAt ?? pedido.canceladoAt)} hecho cancelado />
                <li>
                  <MotivoCancelacion pedido={pedido} />
                </li>
                {esAdmin && esEnvioTercerizado(pedido) && (
                  <Hito label="Envío pagado al delivery" valor={formatFecha(pedido.pagoDeliveryAt)} hecho={Boolean(pedido.pagoDeliveryAt)} />
                )}
              </>
            ) : (
              <>
                <Hito label="Tomado" valor={formatFechaHora(pedido.tomadoAt)} hecho={Boolean(pedido.tomadoAt)} />
                <Hito label="Entregado" valor={formatFechaHora(pedido.entregadoAt)} hecho={Boolean(pedido.entregadoAt)} />
                {pedido.estado === 'ENTREGADO' && pedido.repartidorId && (
                  <Hito label="Rendido por el delivery" valor={pedido.rendidoAt ? formatFecha(pedido.rendidoAt) : 'Pendiente'} hecho={Boolean(pedido.rendidoAt)} />
                )}
                {esAdmin && esEnvioTercerizado(pedido) && (
                  <Hito label="Envío pagado al delivery" valor={formatFecha(pedido.pagoDeliveryAt)} hecho={Boolean(pedido.pagoDeliveryAt)} />
                )}
              </>
            )}
          </ol>
        </CardSection>

        {esAdmin && pedido.historialCambios?.length ? <HistorialCambios cambios={pedido.historialCambios} /> : null}
      </div>
    </div>
  )
}

/** CU-34: el delivery fue y el cliente no lo recibió. No se cobró nada y queda el envío, a cargo del vendedor. */
function NoRecibido({ pedido }: { pedido: Pedido }) {
  return (
    <div className="rounded-lg bg-peligro-50 px-3 py-2">
      <div className="flex justify-between gap-3">
        <dt className="font-semibold text-peligro">Debe el vendedor</dt>
        <dd className="font-extrabold text-peligro">{formatGs(pedido.costoDelivery)}</dd>
      </div>
      <p className="mt-0.5 text-xs text-gris">Solo el envío: el delivery hizo el viaje y no cobró nada.</p>
    </div>
  )
}

/** Aviso para el delivery cuando el cliente ya le pagó al vendedor (CU-11). */
export function NoCobrar({ className = '' }: { className?: string }) {
  return (
    <p className={`flex items-start gap-2 rounded-lg bg-exito-50 px-3 py-2 text-sm font-semibold text-exito ${className}`}>
      <Icon name="check" className="mt-0.5 size-4 shrink-0" />
      No cobrar: el cliente ya le pagó al vendedor.
    </p>
  )
}

/** Cómo se cobró un pedido entregado, según lo que indicó el delivery al entregarlo (CU-08). */
export function CobroEntregado({ pedido }: { pedido: Pedido }) {
  const clave = metodoCobro(pedido)
  const metodo = metodosCobro[clave]
  const detalle =
    clave === 'MIXTO' ? `${formatGs(transferido(pedido))} por transferencia al vendedor y ${formatGs(pedido.montoTotal)} en efectivo.` : metodo.detalle
  return (
    <div className="rounded-lg bg-celeste-50 px-3 py-2">
      <div className="flex justify-between gap-3">
        <dt className="font-semibold text-azul-900">Cobro</dt>
        <dd className="text-right">
          <span className="block font-extrabold text-azul-900">{metodo.label}</span>
          <span className="block text-xs text-gris">{detalle}</span>
        </dd>
      </div>
    </div>
  )
}

function Fila({ label, valor }: { label: string; valor: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-gris">{label}</dt>
      <dd className="font-semibold whitespace-nowrap">{valor}</dd>
    </div>
  )
}

function Hito({ label, valor, hecho, cancelado }: { label: string; valor: string; hecho: boolean; cancelado?: boolean }) {
  return (
    <li className="flex items-center gap-3">
      <span
        aria-hidden="true"
        className={`grid size-6 shrink-0 place-items-center rounded-full ${cancelado ? 'bg-apagado-50 text-apagado' : hecho ? 'bg-azul text-white' : 'bg-crema text-gris ring-1 ring-linea'}`}
      >
        {hecho && <Icon name="check" className="size-3.5" />}
      </span>
      <span className="flex-1 font-medium">{label}</span>
      <span className="tabular text-gris">{hecho ? valor : 'Pendiente'}</span>
    </li>
  )
}

/**
 * Solo ADMIN: lo que gana la empresa con sus productos, fijado al vender, más el fulfillment que le cobra al
 * vendedor (CU-31) y a cada proveedor (CU-32). Los productos dan "—" si ninguno tiene precio de compra (pedidos
 * viejos o sin catálogo); pueden dar pérdida.
 */
function GananciaEmpresa({ pedido }: { pedido: Pedido }) {
  const productos = pedido.gananciaEmpresa ?? null
  const fulfillment = pedido.costoFulfillment ?? 0
  // Si el pedido no se entregó, al proveedor no se le cobra (ver PartesProveedores).
  const deProveedores = pedido.estado === 'CANCELADO' ? 0 : (pedido.proveedores ?? []).reduce((suma, parte) => suma + parte.fulfillment, 0)
  const total = productos === null && !fulfillment && !deProveedores ? null : (productos ?? 0) + fulfillment + deProveedores
  return (
    <div className="space-y-2.5 border-t border-dashed border-linea pt-2.5">
      {fulfillment + deProveedores > 0 && (
        <>
          <Fila label="Margen de los productos" valor={productos === null ? '—' : formatGs(productos)} />
          <Fila label={deProveedores ? 'Fulfillment del vendedor' : 'Fulfillment cobrado'} valor={formatGs(fulfillment)} />
          {deProveedores > 0 && <Fila label="Fulfillment de proveedores" valor={formatGs(deProveedores)} />}
        </>
      )}
      <div className="flex justify-between gap-3">
        <dt className="text-gris">Ganancia empresa</dt>
        <dd className={total === null ? 'text-gris' : `font-semibold ${total < 0 ? 'text-peligro' : 'text-azul-900'}`}>{total === null ? '—' : formatGs(total)}</dd>
      </div>
    </div>
  )
}

/** Solo ADMIN (CU-28): lo que se le paga al delivery tercerizado y lo que queda del envío. */
function EnvioTercerizado({ pedido }: { pedido: Pedido }) {
  const queda = gananciaEnvio(pedido)
  if (queda === null) {
    return <p className="border-t border-dashed border-linea pt-2.5 text-xs text-cafe">Lo entregó un tercerizado, pero {pedido.zonaNombre} no tiene su tarifa. Cargala en Zonas.</p>
  }
  return (
    <div className="space-y-2.5 border-t border-dashed border-linea pt-2.5">
      <Fila label="Pago al tercerizado" valor={formatGs(pedido.pagoDelivery ?? 0)} />
      <div className="flex justify-between gap-3">
        <dt className="text-gris">Ganancia del envío</dt>
        <dd className={`font-semibold ${queda < 0 ? 'text-peligro' : 'text-azul-900'}`}>{formatGs(queda)}</dd>
      </div>
    </div>
  )
}
