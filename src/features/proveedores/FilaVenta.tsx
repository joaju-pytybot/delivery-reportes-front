import { Link } from 'react-router'
import { Badge } from '@/components/ui/Card'
import { cn } from '@/components/ui/cn'
import { codigoPedido } from '@/features/pedidos/numero'
import { SaldoMonto } from '@/features/saldos/SaldoMonto'
import { formatFecha, formatGs, formatNumero } from '@/lib/format'
import type { EstadoVenta, VentaProveedor } from './api'
import { estadoVenta, estadoVentaLabels } from './venta'

export type Quien = 'admin' | 'proveedor'

const estilos: Record<EstadoVenta, string> = {
  enCurso: 'bg-naranja-50 text-naranja-700 ring-1 ring-inset ring-naranja/25',
  entregado: 'bg-exito-50 text-exito ring-1 ring-inset ring-exito/25',
  noRecibido: 'bg-peligro-50 text-peligro ring-1 ring-inset ring-peligro/25',
  cancelado: 'bg-apagado-50 text-apagado ring-1 ring-inset ring-apagado/20',
}

interface Props {
  venta: VentaProveedor
  quien: Quien
  /** undefined = sin casilla. */
  seleccionada?: boolean
  onAlternar?: () => void
}

/** Los productos de un proveedor en un pedido y lo que le quedan. Solo el admin puede abrir el pedido. */
export function FilaVenta({ venta, quien, seleccionada, onAlternar }: Props) {
  const estado = estadoVenta(venta)
  const codigo = codigoPedido(venta)
  const vuelve = estado === 'cancelado' || estado === 'noRecibido'
  return (
    <li className={cn('group relative -mx-3 flex items-start gap-3 rounded-xl px-3 py-3 text-sm', quien === 'admin' && 'transition-colors hover:bg-crema/50', seleccionada && 'bg-celeste-50/50')}>
      {seleccionada !== undefined && (
        <input type="checkbox" className="relative z-10 mt-1 size-4 shrink-0 accent-azul" checked={seleccionada} onChange={onAlternar} aria-label={`Seleccionar ${codigo}`} />
      )}
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {quien === 'admin' ? (
            <Link to={`/admin/pedidos/${venta._id}`} className="font-semibold text-tinta after:absolute after:inset-0 group-hover:text-azul">
              {codigo}
            </Link>
          ) : (
            <span className="font-semibold text-tinta">{codigo}</span>
          )}
          <Badge className={estilos[estado]}>{estadoVentaLabels[estado]}</Badge>
          <span className="tabular text-xs text-gris">{formatFecha(venta.fechaPedido)}</span>
        </p>
        <ul>
          {venta.productos.map((producto, index) => (
            <li key={index} className="break-words text-tinta">
              <span className="tabular">{formatNumero(producto.cantidad)} ×</span> {producto.nombre}
            </li>
          ))}
        </ul>
        <p className="tabular text-xs text-gris">
          {formatGs(venta.monto)}
          {venta.fulfillment > 0 && ` · fulfillment − ${formatGs(venta.fulfillment)}`}
          {venta.vendedorNombre && ` · vendió ${venta.vendedorNombre}`}
        </p>
      </div>
      <div className="max-w-32 shrink-0 text-right">
        {vuelve ? <span className="font-extrabold text-gris">—</span> : <SaldoMonto saldo={venta.saldo} className="block" />}
        <span className="block text-xs text-gris">{vuelve ? 'El stock volvió' : leyendaPago(venta, quien)}</span>
      </div>
    </li>
  )
}

function leyendaPago({ pago, pagadoAt, saldo }: VentaProveedor, quien: Quien) {
  if (pago === 'pagado') return `Pagado el ${formatFecha(pagadoAt)}`
  if (pago === null) return 'Cuando se entregue'
  if (pago === 'porRendir') return 'Falta que rinda el delivery'
  if (saldo < 0) return quien === 'admin' ? 'Lo debe' : 'Lo debés'
  return quien === 'admin' ? 'Por pagarle' : 'Por cobrar'
}
