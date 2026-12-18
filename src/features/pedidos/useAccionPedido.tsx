import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog'
import { useToast } from '@/components/ui/useToast'
import { ApiError, getErrorMessage } from '@/lib/api/client'
import { formatGs } from '@/lib/format'
import { useTransicionPedido, type Transicion } from './api'
import { cobroToPayload, errorTransferencia, metodoCobro, type MetodoCobro } from './cobro'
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
    conflicto: 'El pedido ya no está disponible: otro delivery lo tomó o fue asignado a otro.',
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
        : 'El pedido dejará de estar disponible para los deliverys. Esta acción no se puede deshacer.',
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
  function pedir(pedido: Pedido, accion: Transicion) {
    setMetodo(accion === 'entregar' ? metodoCobro(pedido) : null)
    setTransferencia(pedido.montoTransferencia && !pedido.pagoDirectoVendedor ? pedido.montoTransferencia : Number.NaN)
    setPendiente({ pedido, accion })
  }
  const montoInvalido = Boolean(pendiente && metodo === 'MIXTO' && errorTransferencia(transferencia, pendiente.pedido.totalVenta))

  function ejecutar() {
    if (!pendiente) return
    const { pedido, accion } = pendiente
    if (accion === 'entregar' && (!metodo || montoInvalido)) return
    const body = accion === 'entregar' && metodo ? cobroToPayload(metodo, transferencia) : undefined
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
        totalVenta={pendiente.pedido.totalVenta}
        value={metodo}
        onChange={setMetodo}
        transferencia={transferencia}
        onTransferenciaChange={setTransferencia}
        disabled={mutation.isPending}
      />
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
