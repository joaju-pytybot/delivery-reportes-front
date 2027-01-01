import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog'
import { useToast } from '@/components/ui/useToast'
import { ApiError, getErrorMessage } from '@/lib/api/client'
import { formatGs } from '@/lib/format'
import { useTransicionPedido, type Transicion } from './api'
import { esMotivoPredefinido, MAX_MOTIVO, MOTIVOS_NO_RECIBIDO } from './cancelacion'
import { cobroToPayload, errorTransferencia, metodoCobro, totalCliente, type MetodoCobro } from './cobro'
import { MetodoCobroSelector } from './components/MetodoCobroSelector'
import { MotivoCancelacionField } from './components/MotivoCancelacionField'
import { ViajeField } from './components/ViajeField'
import { codigoPedido } from './numero'
import type { Pedido } from './types'

/** Lo que el delivery tiene que cobrar, o el aviso de que no cobra nada (CU-11); en un pago mixto, solo el resto. */
function cobro(pedido: Pedido) {
  if (pedido.pagoDirectoVendedor) return 'No tenés que cobrar nada: el cliente ya le pagó al vendedor.'
  const transferido = pedido.montoTransferencia ?? 0
  return transferido > 0
    ? `Vas a cobrar ${formatGs(pedido.montoTotal)} a ${pedido.nombreCliente} (le transfirió ${formatGs(transferido)} al vendedor).`
    : `Vas a cobrar ${formatGs(pedido.montoTotal)} a ${pedido.nombreCliente}.`
}

const copy: Record<Transicion, { titulo: (pedido: Pedido) => string; descripcion: (pedido: Pedido) => string; confirmar: string; exito: (pedido: Pedido) => string; conflicto?: string; tone: 'primary' | 'danger' | 'accent' }> = {
  tomar: {
    titulo: (pedido) => `¿Tomar el pedido ${codigoPedido(pedido)}?`,
    descripcion: (pedido) => `Quedará a tu cargo. ${cobro(pedido)}`,
    confirmar: 'Tomar pedido',
    exito: (pedido) => `Pedido ${codigoPedido(pedido)} tomado. ¡Buen viaje!`,
    conflicto: 'El pedido ya no está disponible: fue reasignado a otro delivery o cancelado.',
    tone: 'primary',
  },
  entregar: {
    titulo: (pedido) => `¿Marcar el pedido ${codigoPedido(pedido)} como entregado?`,
    descripcion: (pedido) =>
      `Confirmá que entregaste los productos a ${pedido.nombreCliente} e indicá cómo se cobró. ${
        pedido.pagoDirectoVendedor ? 'El vendedor indicó que el cliente ya le pagó.' : `Tenías que cobrar ${formatGs(pedido.montoTotal)}.`
      } Esta acción no se puede deshacer.`,
    confirmar: 'Sí, fue entregado',
    exito: (pedido) => `Pedido ${codigoPedido(pedido)} marcado como entregado.`,
    conflicto: 'No se pudo marcar: el pedido cambió o fue reasignado a otro delivery.',
    tone: 'accent',
  },
  cancelar: {
    titulo: (pedido) => `¿Cancelar el pedido ${codigoPedido(pedido)}?`,
    descripcion: () => 'El pedido no se va a entregar y deja de estar en curso. Esta acción no se puede deshacer.',
    confirmar: 'Cancelar pedido',
    exito: (pedido) => `Pedido ${codigoPedido(pedido)} ${pedido.noRecibidoAt ? 'marcado como no recibido' : 'cancelado'}.`,
    conflicto: 'El pedido ya no se puede cancelar: cambió de estado o fue reasignado.',
    tone: 'danger',
  },
}

/** Hook con el flujo confirmar → ejecutar → avisar (incluye el 409 de concurrencia). */
export function useAccionPedido() {
  const toast = useToast()
  const mutation = useTransicionPedido()
  const [pendiente, setPendiente] = useState<{ pedido: Pedido; accion: Transicion } | null>(null)
  // Al entregar, el delivery confirma cómo se cobró: viene marcado lo que cargó el vendedor y lo puede corregir (CU-08).
  const [metodo, setMetodo] = useState<MetodoCobro | null>(null)
  const [transferencia, setTransferencia] = useState(Number.NaN)
  // CU-25: cancelar exige un motivo (1–500, se recorta) en los tres roles.
  const [motivo, setMotivo] = useState('')
  // CU-34: con el pedido tomado, si el delivery llegó a ir. Sin elegir hasta que responda: decide quién paga el envío.
  const [viaje, setViaje] = useState<boolean | null>(null)
  function pedir(pedido: Pedido, accion: Transicion) {
    setMetodo(accion === 'entregar' ? metodoCobro(pedido) : null)
    setMotivo('')
    setViaje(null)
    setTransferencia(pedido.montoTransferencia && !pedido.pagoDirectoVendedor ? pedido.montoTransferencia : Number.NaN)
    setPendiente({ pedido, accion })
  }
  const montoInvalido = Boolean(pendiente && metodo === 'MIXTO' && errorTransferencia(transferencia, totalCliente(pendiente.pedido)))
  const preguntaViaje = pendiente?.accion === 'cancelar' && pendiente.pedido.estado === 'TOMADO'
  const motivoListo = (!preguntaViaje || viaje !== null) && motivo.trim().length > 0 && motivo.length <= MAX_MOTIVO

  function ejecutar() {
    if (!pendiente) return
    const { pedido, accion } = pendiente
    if (accion === 'entregar' && (!metodo || montoInvalido)) return
    if (accion === 'cancelar' && !motivoListo) return
    const body =
      accion === 'entregar' && metodo ? cobroToPayload(metodo, transferencia) : accion === 'cancelar' ? { motivo: motivo.trim(), ...(preguntaViaje && viaje ? { viajeHecho: true as const } : {}) } : undefined
    mutation.mutate(
      { id: pedido._id, accion, body },
      {
        onSuccess: (actualizado) => toast.success(copy[accion].exito(actualizado)),
        onError: (error) => {
          const conflicto = error instanceof ApiError && error.status === 409
          toast.error(conflicto && copy[accion].conflicto ? copy[accion].conflicto : getErrorMessage(error))
        },
        onSettled: () => setPendiente(null),
      },
    )
  }

  function elegirViaje(hecho: boolean) {
    setViaje(hecho)
    // Cada respuesta tiene su lista de motivos; lo escrito a mano se conserva.
    if (esMotivoPredefinido(motivo)) setMotivo('')
  }

  const cerrar = () => !mutation.isPending && setPendiente(null)

  const dialogo = pendiente && pendiente.accion === 'entregar' ? (
    <Dialog
      open
      title={copy.entregar.titulo(pendiente.pedido)}
      description={copy.entregar.descripcion(pendiente.pedido)}
      onClose={cerrar}
      footer={
        <>
          <Button variant="secondary" onClick={cerrar} disabled={mutation.isPending}>
            Volver
          </Button>
          <Button variant="accent" onClick={ejecutar} loading={mutation.isPending} disabled={!metodo || montoInvalido}>
            {copy.entregar.confirmar}
          </Button>
        </>
      }
    >
      <MetodoCobroSelector
        contexto="entrega"
        total={totalCliente(pendiente.pedido)}
        value={metodo}
        onChange={setMetodo}
        metodoGuardado={metodoCobro(pendiente.pedido)}
        transferencia={transferencia}
        onTransferenciaChange={setTransferencia}
        disabled={mutation.isPending}
      />
    </Dialog>
  ) : pendiente && pendiente.accion === 'cancelar' ? (
    <Dialog
      open
      title={preguntaViaje ? `No se pudo entregar el pedido ${codigoPedido(pendiente.pedido)}` : copy.cancelar.titulo(pendiente.pedido)}
      description={
        preguntaViaje
          ? 'Contanos qué pasó. Coordiná con el vendedor para devolverle el paquete. Esta acción no se puede deshacer.'
          : copy.cancelar.descripcion(pendiente.pedido)
      }
      onClose={cerrar}
      footer={
        <>
          <Button variant="secondary" onClick={cerrar} disabled={mutation.isPending}>
            Volver
          </Button>
          <Button variant="danger" onClick={ejecutar} loading={mutation.isPending} disabled={!motivoListo}>
            {preguntaViaje && viaje ? 'Marcar como no recibido' : copy.cancelar.confirmar}
          </Button>
        </>
      }
    >
      {preguntaViaje ? (
        <div className="space-y-4">
          <ViajeField value={viaje} onChange={elegirViaje} disabled={mutation.isPending} />
          {viaje !== null && (
            <MotivoCancelacionField
              key={String(viaje)}
              motivos={viaje ? MOTIVOS_NO_RECIBIDO : undefined}
              value={motivo}
              onChange={setMotivo}
              disabled={mutation.isPending}
            />
          )}
        </div>
      ) : (
        <MotivoCancelacionField value={motivo} onChange={setMotivo} disabled={mutation.isPending} autoFocus />
      )}
    </Dialog>
  ) : pendiente && (
    <ConfirmDialog
      open
      title={copy[pendiente.accion].titulo(pendiente.pedido)}
      description={copy[pendiente.accion].descripcion(pendiente.pedido)}
      confirmLabel={copy[pendiente.accion].confirmar}
      tone={copy[pendiente.accion].tone}
      loading={mutation.isPending}
      onConfirm={ejecutar}
      onClose={cerrar}
    />
  )

  return {
    pedir,
    enCurso: mutation.isPending ? mutation.variables : undefined,
    dialogo,
  }
}
