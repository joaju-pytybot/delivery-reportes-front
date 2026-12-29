import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Field, Select } from '@/components/ui/Field'
import { Icon } from '@/components/ui/Icon'
import { useToast } from '@/components/ui/useToast'
import type { Usuario } from '@/features/usuarios/types'
import { useZonas } from '@/features/zonas/api'
import { ApiError, getErrorMessage } from '@/lib/api/client'
import { formatFecha, formatGs } from '@/lib/format'
import { useAsignarPedido } from '../api'
import { codigoPedido } from '../numero'
import type { Estado, Pedido } from '../types'

/** Cómo describir al delivery actual según en qué quedó el pedido. */
const situacion: Record<Estado, string> = {
  INICIADO: ' (asignado, todavía sin retirar)',
  TOMADO: ' (ya lo tomó)',
  ENTREGADO: ' (lo entregó)',
  CANCELADO: ' (el pedido está cancelado)',
}

interface Props {
  pedido: Pedido
  /** Deliverys para elegir (se muestran solo los activos, más el actual si está inactivo). */
  repartidores: Usuario[]
  /** Recibe el pedido como quedó. */
  onAsignado?: (pedido: Pedido) => void
  onClose: () => void
}

/**
 * CU-12/26: el admin asigna, cambia o libera el delivery, en cualquier estado. Un pedido entregado no
 * puede quedar sin delivery, y pasarlo a otro deshace su rendición: ahora le debe el cobro el nuevo.
 */
export function AsignarDeliveryDialog({ pedido, repartidores, onAsignado, onClose }: Props) {
  const toast = useToast()
  const asignar = useAsignarPedido()
  const [elegido, setElegido] = useState(pedido.repartidorId ?? '')
  const tomado = pedido.estado === 'TOMADO'
  const noRecibido = Boolean(pedido.noRecibidoAt)
  const entregado = pedido.estado === 'ENTREGADO'
  // Alguien hizo el viaje: puede ser otro, pero no nadie.
  const necesitaDelivery = entregado || noRecibido
  const cambia = elegido !== (pedido.repartidorId ?? '')
  const nuevo = repartidores.find((usuario) => usuario._id === elegido)
  // CU-28: sin tarifa se puede asignar igual, pero no se sabría cuánto pagarle.
  const zonas = useZonas({ limite: 100 }, Boolean(nuevo?.tercerizado))
  const sinTarifa = Boolean(nuevo?.tercerizado) && zonas.data?.datos.some((zona) => zona._id === pedido.zonaId && typeof zona.costoTercerizado !== 'number')
  const opciones = repartidores.filter((usuario) => usuario.activo || usuario._id === pedido.repartidorId)
  const actual = repartidores.find((usuario) => usuario._id === pedido.repartidorId)

  function confirmar() {
    const repartidorId = elegido || null
    if (repartidorId === (pedido.repartidorId ?? null)) return onClose()
    asignar.mutate(
      { id: pedido._id, repartidorId },
      {
        onSuccess: (actualizado) => {
          onAsignado?.(actualizado)
          const nombre = repartidores.find((usuario) => usuario._id === repartidorId)?.nombre
          toast.success(
            nombre
              ? `Pedido ${codigoPedido(actualizado)} asignado a ${nombre}.`
              : `Pedido ${codigoPedido(actualizado)} sin asignar: ningún delivery lo ve hasta que lo asignes.`,
          )
          onClose()
        },
        onError: (error) => {
          toast.error(
            error instanceof ApiError && error.status === 409
              ? `${error.message}. Actualizamos el pedido con su estado actual.`
              : getErrorMessage(error),
          )
          if (error instanceof ApiError && error.status === 409) onClose()
        },
      },
    )
  }

  return (
    <Dialog
      open
      onClose={() => !asignar.isPending && onClose()}
      title={`${pedido.repartidorId ? 'Cambiar' : 'Asignar'} delivery · ${codigoPedido(pedido)}`}
      description={
        actual
          ? `Hoy lo tiene ${actual.nombre}${noRecibido ? ' (hizo el viaje y el cliente no lo recibió)' : situacion[pedido.estado]}.`
          : 'Elegí quién lleva este pedido. Solo ese delivery lo va a ver y lo toma al retirarlo.'
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={asignar.isPending}>
            Volver
          </Button>
          <Button onClick={confirmar} loading={asignar.isPending} disabled={necesitaDelivery && !elegido}>
            Guardar
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Delivery">
          {(a11y) => (
            <Select {...a11y} value={elegido} onChange={(event) => setElegido(event.target.value)} disabled={asignar.isPending}>
              {(!necesitaDelivery || !pedido.repartidorId) && <option value="">{necesitaDelivery ? 'Elegí un delivery' : 'Sin asignar'}</option>}
              {opciones.map((usuario) => (
                <option key={usuario._id} value={usuario._id}>
                  {usuario.nombre}
                  {usuario.tercerizado ? ' (tercerizado)' : ''}
                  {usuario.activo ? '' : ' (inactivo)'}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {entregado && cambia && nuevo && (pedido.rendidoAt || pedido.montoTotal > 0) && (
          <p className="flex items-start gap-2 rounded-xl bg-cafe-50 px-3 py-2.5 text-sm text-cafe">
            <Icon name="alert" className="mt-0.5 size-4 shrink-0" />
            {pedido.rendidoAt
              ? `Ya se rindió el ${formatFecha(pedido.rendidoAt)}: la rendición se deshace y ${nuevo.nombre} pasa a deber lo que se cobró (${formatGs(pedido.montoTotal)}).`
              : `${nuevo.nombre} pasa a deber lo que se cobró (${formatGs(pedido.montoTotal)}) en su rendición.`}
          </p>
        )}
        {cambia && pedido.pagoDeliveryAt && (
          <p className="flex items-start gap-2 rounded-xl bg-cafe-50 px-3 py-2.5 text-sm text-cafe">
            <Icon name="alert" className="mt-0.5 size-4 shrink-0" />
            {`El envío ya se le pagó${actual ? ` a ${actual.nombre}` : ''} el ${formatFecha(pedido.pagoDeliveryAt)} (${formatGs(pedido.pagoDelivery ?? 0)}): ese pago se deshace.`}
          </p>
        )}
        {cambia && sinTarifa && (
          <p className="flex items-start gap-2 rounded-xl bg-cafe-50 px-3 py-2.5 text-sm text-cafe">
            <Icon name="alert" className="mt-0.5 size-4 shrink-0" />
            {pedido.zonaNombre} no tiene tarifa para tercerizados. Podés asignarlo igual y cargarla después en Zonas.
          </p>
        )}
        {tomado && (
          <p className="flex items-start gap-2 rounded-xl bg-cafe-50 px-3 py-2.5 text-sm text-cafe">
            <Icon name="alert" className="mt-0.5 size-4 shrink-0" />
            {elegido
              ? 'El pedido ya fue tomado: el delivery anterior puede tener el paquete en la mano. Avisale antes de reasignarlo.'
              : 'El pedido queda "Sin asignar" y ningún delivery lo ve hasta que lo asignes. El delivery anterior puede tener el paquete en la mano.'}
          </p>
        )}
      </div>
    </Dialog>
  )
}
