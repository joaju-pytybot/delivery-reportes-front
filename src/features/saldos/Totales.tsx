import { Link } from 'react-router'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { cn } from '@/components/ui/cn'
import { formatFechaHora, formatGs } from '@/lib/format'
import type { PorRendir } from './api'
import { plural } from './saldo'

interface Props {
  totales: { aPagar: number; aCobrar: number; porRendir?: PorRendir }
  liquidado: boolean
  quienes: 'vendedores' | 'proveedores'
  /** Cuántos pedidos suma: "2 pedidos entregados". */
  resumen: string
  hasta: string
  onActualizar: () => void
  actualizando: boolean
}

/** Encabezado de los saldos: lo que hay que pagar y cobrar, y lo que todavía espera la rendición de los deliverys. */
export function Totales({ totales: { aPagar, aCobrar, porRendir }, liquidado, quienes, resumen, hasta, onActualizar, actualizando }: Props) {
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Total label={`${liquidado ? 'Pagado' : 'A pagar'} a ${quienes}`} valor={aPagar} tono="text-exito" />
        <Total label={`${liquidado ? 'Cobrado' : 'A cobrar'} a ${quienes}`} valor={aCobrar} tono="text-peligro" />
      </div>
      {!liquidado && porRendir && porRendir.pedidos > 0 && (
        <p className="tabular rounded-xl bg-naranja-50 px-4 py-3 text-sm text-tinta">
          <strong>{plural(porRendir.pedidos, 'pedido entregado espera', 'pedidos entregados esperan')} la rendición:</strong> {porRendir.saldo < 0 ? '− ' : ''}
          {formatGs(Math.abs(porRendir.saldo))} que entran en los saldos cuando el delivery rinda lo que cobró.{' '}
          <Link to="/admin/deliverys" className="font-semibold text-azul hover:underline">
            Ver deliverys
          </Link>
        </p>
      )}
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gris">
        {resumen}
        {liquidado ? '.' : ` hasta el ${formatFechaHora(hasta)}.`}
        {!liquidado && (
          <Button size="sm" variant="ghost" onClick={onActualizar} loading={actualizando}>
            Actualizar
          </Button>
        )}
      </p>
    </>
  )
}

function Total({ label, valor, tono }: { label: string; valor: number; tono: string }) {
  return (
    <Card className="p-3 sm:p-4">
      <p className="text-xs font-semibold text-gris">{label}</p>
      <p className={cn('tabular mt-1 text-xl font-extrabold sm:text-2xl', valor ? tono : 'text-gris')}>{formatGs(valor)}</p>
    </Card>
  )
}
