import { useState } from 'react'
import { flushSync } from 'react-dom'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Field, Input } from '@/components/ui/Field'
import { Icon } from '@/components/ui/Icon'
import { useToast } from '@/components/ui/useToast'
import { getErrorMessage } from '@/lib/api/client'
import { formatGs, toISODate } from '@/lib/format'
import { usePagoDelivery, useRendicion } from '../api'
import { puedeRendirse } from '../rendicion'
import { puedePagarse } from '../tercerizado'
import type { Pedido } from '../types'
import { HojasPedidos, type ContactoDelivery } from './HojasPedidos'

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

interface Props {
  seleccionados: Pedido[]
  onLimpiar: () => void
  repartidorPorId?: (id: string) => ContactoDelivery | undefined
}

/**
 * Barra fija con los pedidos seleccionados: se imprimen (una hoja por pedido) y, los entregados por
 * un delivery, se marcan como rendidos en la fecha elegida (CU-18, por defecto hoy) o se desmarcan
 * si fue un error. Los de un delivery tercerizado, además, se marcan como pagados a él (CU-28).
 */
export function SeleccionBar({ seleccionados, onLimpiar, repartidorPorId }: Props) {
  const toast = useToast()
  const rendicion = useRendicion()
  const pago = usePagoDelivery()
  const ocupado = rendicion.isPending || pago.isPending
  const [fecha, setFecha] = useState(() => toISODate())
  const [accion, setAccion] = useState<'marcar' | 'desmarcar' | 'pagar' | 'despagar' | null>(null)
  const [imprimiendo, setImprimiendo] = useState(false)
  const rendibles = seleccionados.filter(puedeRendirse)
  const pendientes = rendibles.filter((pedido) => !pedido.rendidoAt)
  const rendidos = rendibles.filter((pedido) => pedido.rendidoAt)
  const pagables = seleccionados.filter(puedePagarse)
  const sinPagar = pagables.filter((pedido) => !pedido.pagoDeliveryAt)
  const pagados = pagables.filter((pedido) => pedido.pagoDeliveryAt)
  const aPagar = sinPagar.reduce((total, pedido) => total + (pedido.pagoDelivery ?? 0), 0)
  const cobrado = rendibles.reduce((total, pedido) => total + pedido.montoTotal, 0)
  const fechaValida = /^\d{4}-\d{2}-\d{2}$/.test(fecha) && fecha <= toISODate()

  function ejecutar(rendido: boolean) {
    const pedidos = rendido ? pendientes : rendidos
    setAccion(rendido ? 'marcar' : 'desmarcar')
    rendicion.mutate(
      { ids: pedidos.map((pedido) => pedido._id), rendido, ...(rendido ? { fecha } : {}) },
      {
        onSuccess: ({ actualizados }) => {
          toast.success(rendido ? `${plural(actualizados, 'pedido marcado', 'pedidos marcados')} como rendido.` : `${plural(actualizados, 'pedido vuelve', 'pedidos vuelven')} a pendiente de rendir.`)
          onLimpiar()
        },
        onError: (error) => toast.error(getErrorMessage(error)),
        onSettled: () => setAccion(null),
      },
    )
  }

  function pagar(pagado: boolean) {
    const pedidos = pagado ? sinPagar : pagados
    setAccion(pagado ? 'pagar' : 'despagar')
    pago.mutate(
      { ids: pedidos.map((pedido) => pedido._id), pagado, ...(pagado ? { fecha } : {}) },
      {
        onSuccess: ({ actualizados }) => {
          toast.success(pagado ? `${plural(actualizados, 'envío marcado como pagado', 'envíos marcados como pagados')}.` : `${plural(actualizados, 'envío vuelve', 'envíos vuelven')} a pendiente de pago.`)
          onLimpiar()
        },
        onError: (error) => toast.error(getErrorMessage(error)),
        onSettled: () => setAccion(null),
      },
    )
  }

  function imprimir() {
    // Las hojas se montan antes de abrir el diálogo de impresión y se desmontan al cerrarlo.
    flushSync(() => setImprimiendo(true))
    window.addEventListener('afterprint', () => setImprimiendo(false), { once: true })
    window.print()
  }

  return (
    <Card role="region" aria-label="Pedidos seleccionados" className="sticky bottom-24 z-20 mt-4 border-azul/30 p-4 shadow-lg md:bottom-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 basis-48">
          <p className="font-bold text-tinta">{plural(seleccionados.length, 'pedido seleccionado', 'pedidos seleccionados')}</p>
          {rendibles.length > 0 && <p className="tabular text-sm text-gris">Cobrado por el delivery: {formatGs(cobrado)}</p>}
          {sinPagar.length > 0 && <p className="tabular text-sm text-gris">A pagar a tercerizados: {formatGs(aPagar)}</p>}
        </div>
        {rendibles.length > 0 && (
          <Field label={pagables.length > 0 ? 'Fecha de rendición o pago' : 'Fecha de rendición'} className={pagables.length > 0 ? 'w-52' : 'w-44'} error={fechaValida ? undefined : 'Elegí una fecha hasta hoy'}>
            {(a11y) => <Input {...a11y} type="date" value={fecha} max={toISODate()} onChange={(event) => setFecha(event.target.value)} />}
          </Field>
        )}
        <div className="flex flex-wrap gap-2">
          {rendibles.length > 0 && (
            <Button onClick={() => ejecutar(true)} disabled={!pendientes.length || !fechaValida || ocupado} loading={accion === 'marcar'}>
              Marcar como rendidos{pendientes.length > 0 && pendientes.length < seleccionados.length ? ` (${pendientes.length})` : ''}
            </Button>
          )}
          {rendidos.length > 0 && (
            <Button variant="secondary" onClick={() => ejecutar(false)} disabled={ocupado} loading={accion === 'desmarcar'}>
              Desmarcar{rendidos.length < seleccionados.length ? ` (${rendidos.length})` : ''}
            </Button>
          )}
          {sinPagar.length > 0 && (
            <Button variant="secondary" onClick={() => pagar(true)} disabled={!fechaValida || ocupado} loading={accion === 'pagar'}>
              Marcar envío como pagado{sinPagar.length < seleccionados.length ? ` (${sinPagar.length})` : ''}
            </Button>
          )}
          {pagados.length > 0 && (
            <Button variant="secondary" onClick={() => pagar(false)} disabled={ocupado} loading={accion === 'despagar'}>
              Desmarcar pago del envío{pagados.length < seleccionados.length ? ` (${pagados.length})` : ''}
            </Button>
          )}
          <Button variant="secondary" onClick={imprimir}>
            <Icon name="printer" className="size-4" /> Imprimir
          </Button>
          <Button variant="ghost" onClick={onLimpiar} disabled={ocupado}>
            Quitar selección
          </Button>
        </div>
      </div>
      {imprimiendo && <HojasPedidos pedidos={seleccionados} repartidorPorId={repartidorPorId} />}
    </Card>
  )
}
