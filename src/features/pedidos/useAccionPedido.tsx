import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog'
import { Field, Textarea } from '@/components/ui/Field'
import { useToast } from '@/components/ui/useToast'
import { ApiError, getErrorMessage } from '@/lib/api/client'
import { formatGs } from '@/lib/format'
import { useTransicionPedido, type Transicion } from './api'
import { MAX_MOTIVO } from './cancelacion'
import { cobroToPayload, errorTransferencia, metodoCobro, totalCliente, type MetodoCobro } from './cobro'
import { MetodoCobroSelector } from './components/MetodoCobroSelector'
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
    descripcion: (pedido) =>
      pedido.estado === 'TOMADO'
        ? 'El pedido no se va a entregar. Si ya retiraste el paquete, coordiná con el vendedor para devolverlo. Esta acción no se puede deshacer.'
        : 'El pedido no se va a entregar y deja de estar en curso. Esta acción no se puede deshacer.',
    confirmar: 'Cancelar pedido',
    exito: (pedido) => `Pedido ${codigoPedido(pedido)} cancelado.`,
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
  function pedir(pedido: Pedido, accion: Transicion) {
    setMetodo(accion === 'entregar' ? metodoCobro(pedido) : null)
    setMotivo('')
    setTransferencia(pedido.montoTransferencia && !pedido.pagoDirectoVendedor ? pedido.montoTransferencia : Number.NaN)
    setPendiente({ pedido, accion })
  }
  const montoInvalido = Boolean(pendiente && metodo === 'MIXTO' && errorTransferencia(transferencia, totalCliente(pendiente.pedido)))
  const motivoListo = motivo.trim().length > 0 && motivo.length <= MAX_MOTIVO

  function ejecutar() {
    if (!pendiente) return
    const { pedido, accion } = pendiente
    if (accion === 'entregar' && (!metodo || montoInvalido)) return
    if (accion === 'cancelar' && !motivoListo) return
    const body =
      accion === 'entregar' && metodo ? cobroToPayload(metodo, transferencia) : accion === 'cancelar' ? { motivo: motivo.trim() } : undefined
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
      title={copy.cancelar.titulo(pendiente.pedido)}
      description={copy.cancelar.descripcion(pendiente.pedido)}
      onClose={cerrar}
      footer={
        <>
          <Button variant="secondary" onClick={cerrar} disabled={mutation.isPending}>
            Volver
          </Button>
          <Button variant="danger" onClick={ejecutar} loading={mutation.isPending} disabled={!motivoListo}>
            {copy.cancelar.confirmar}
          </Button>
        </>
      }
    >
      <Field label="Motivo" hint={`${motivo.length}/${MAX_MOTIVO} · Lo ven el vendedor, el delivery y el administrador.`}>
        {(a11y) => (
          <Textarea
            {...a11y}
            value={motivo}
            onChange={(event) => setMotivo(event.target.value)}
            maxLength={MAX_MOTIVO}
            placeholder="Ej.: el cliente no atiende"
            disabled={mutation.isPending}
            autoFocus
          />
        )}
      </Field>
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
