import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Field, Input } from '@/components/ui/Field'
import { useToast } from '@/components/ui/useToast'
import { getErrorMessage } from '@/lib/api/client'
import { formatGs, toISODate } from '@/lib/format'
import { useRendicion } from '../api'
import type { Pedido } from '../types'

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

/**
 * CU-18: barra fija con los entregados seleccionados. Los marca como rendidos en la fecha elegida
 * (por defecto hoy) o los desmarca si fue un error.
 */
export function RendicionBar({ seleccionados, onLimpiar }: { seleccionados: Pedido[]; onLimpiar: () => void }) {
  const toast = useToast()
  const rendicion = useRendicion()
  const [fecha, setFecha] = useState(() => toISODate())
  const [accion, setAccion] = useState<'marcar' | 'desmarcar' | null>(null)
  const pendientes = seleccionados.filter((pedido) => !pedido.rendidoAt)
  const rendidos = seleccionados.filter((pedido) => pedido.rendidoAt)
  const cobrado = seleccionados.reduce((total, pedido) => total + pedido.montoTotal, 0)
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

  return (
    <Card role="region" aria-label="Rendición de los pedidos seleccionados" className="sticky bottom-24 z-20 mt-4 border-azul/30 p-4 shadow-lg md:bottom-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 basis-48">
          <p className="font-bold text-tinta">{plural(seleccionados.length, 'pedido seleccionado', 'pedidos seleccionados')}</p>
          <p className="tabular text-sm text-gris">Cobrado por el delivery: {formatGs(cobrado)}</p>
        </div>
        <Field label="Fecha de rendición" className="w-44" error={fechaValida ? undefined : 'Elegí una fecha hasta hoy'}>
          {(a11y) => <Input {...a11y} type="date" value={fecha} max={toISODate()} onChange={(event) => setFecha(event.target.value)} />}
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => ejecutar(true)} disabled={!pendientes.length || !fechaValida || rendicion.isPending} loading={accion === 'marcar'}>
            Marcar como rendidos{rendidos.length > 0 && pendientes.length > 0 ? ` (${pendientes.length})` : ''}
          </Button>
          {rendidos.length > 0 && (
            <Button variant="secondary" onClick={() => ejecutar(false)} disabled={rendicion.isPending} loading={accion === 'desmarcar'}>
              Desmarcar{pendientes.length > 0 ? ` (${rendidos.length})` : ''}
            </Button>
          )}
          <Button variant="ghost" onClick={onLimpiar} disabled={rendicion.isPending}>
            Quitar selección
          </Button>
        </div>
      </div>
    </Card>
  )
}
