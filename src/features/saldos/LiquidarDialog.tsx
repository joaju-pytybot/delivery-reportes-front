import type { UseMutationResult } from '@tanstack/react-query'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Field, Input } from '@/components/ui/Field'
import { useToast } from '@/components/ui/useToast'
import { getErrorMessage } from '@/lib/api/client'
import { toISODate } from '@/lib/format'
import { plural } from './saldo'

interface Props<Body> {
  titulo: string
  descripcion: string
  body: Body
  /** El pago al vendedor (CU-23) o al proveedor (CU-32). */
  liquidacion: UseMutationResult<{ actualizados: number }, Error, Body>
  onClose: () => void
}

/** Confirma el pago con la fecha en que se hizo (por defecto hoy, y entonces la pone el servidor). */
export function LiquidarDialog<Body extends { fecha?: string }>({ titulo, descripcion, body, liquidacion, onClose }: Props<Body>) {
  const toast = useToast()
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
