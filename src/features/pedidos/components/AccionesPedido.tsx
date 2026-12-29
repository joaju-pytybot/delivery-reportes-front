import { useState } from 'react'
import { Button, ButtonLink } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/Dialog'
import { Icon } from '@/components/ui/Icon'
import { useToast } from '@/components/ui/useToast'
import { useUsuariosPorRol } from '@/features/usuarios/api'
import type { Usuario } from '@/features/usuarios/types'
import { getErrorMessage } from '@/lib/api/client'
import { useAprobarPedido } from '../api'
import { codigoPedido } from '../numero'
import { accionesDisponibles } from '../permisos'
import type { Pedido } from '../types'
import { useAccionPedido } from '../useAccionPedido'
import { AsignarDeliveryDialog } from './AsignarDeliveryDialog'
import { CambiarEstadoDialog } from './CambiarEstadoDialog'

export function AccionesPedido({ pedido, usuario, editarPath }: { pedido: Pedido; usuario: Usuario; editarPath?: string }) {
  const { pedir, dialogo } = useAccionPedido()
  const puede = accionesDisponibles(pedido, usuario)
  const [asignando, setAsignando] = useState(false)
  const [aprobando, setAprobando] = useState(false)
  const [cambiandoEstado, setCambiandoEstado] = useState(false)
  const repartidores = useUsuariosPorRol('REPARTIDOR', puede.asignar)
  if (!puede.editar && !puede.cancelar && !puede.tomar && !puede.entregar && !puede.asignar && !puede.aprobar && !puede.cambiarEstado) return null

  return (
    <>
      {puede.tomar && (
        <Button block size="lg" onClick={() => pedir(pedido, 'tomar')}>
          Tomar pedido
        </Button>
      )}
      {puede.entregar && (
        <Button block size="lg" variant="accent" onClick={() => pedir(pedido, 'entregar')}>
          Marcar como entregado
        </Button>
      )}
      {puede.aprobar && (
        <Button block size="lg" onClick={() => setAprobando(true)}>
          Aprobar pedido
        </Button>
      )}
      {puede.asignar && (
        <Button block variant="secondary" onClick={() => setAsignando(true)} disabled={repartidores.isPending}>
          <Icon name="truck" className="size-4" /> {pedido.repartidorId ? 'Cambiar delivery' : 'Asignar delivery'}
        </Button>
      )}
      {puede.editar && editarPath && (
        <ButtonLink block to={editarPath} variant="secondary">
          Editar pedido
        </ButtonLink>
      )}
      {puede.cambiarEstado && (
        <Button block variant="secondary" onClick={() => setCambiandoEstado(true)}>
          Cambiar estado
        </Button>
      )}
      {puede.cancelar && (
        <Button block variant="danger" onClick={() => pedir(pedido, 'cancelar')}>
          {pedido.estado === 'TOMADO' ? 'No se pudo entregar' : 'Cancelar pedido'}
        </Button>
      )}
      {dialogo}
      {cambiandoEstado && <CambiarEstadoDialog pedido={pedido} onClose={() => setCambiandoEstado(false)} />}
      {aprobando && <AprobarDialog pedido={pedido} onClose={() => setAprobando(false)} />}
      {asignando && <AsignarDeliveryDialog pedido={pedido} repartidores={repartidores.data ?? []} onClose={() => setAsignando(false)} />}
    </>
  )
}

/** CU-33: aprobar es decir que son compras distintas; para cancelar el otro pedido está la lista de duplicados. */
function AprobarDialog({ pedido, onClose }: { pedido: Pedido; onClose: () => void }) {
  const toast = useToast()
  const aprobar = useAprobarPedido()
  return (
    <ConfirmDialog
      open
      title={`¿Aprobar el pedido ${codigoPedido(pedido)}?`}
      description="Se entrega además del que el cliente ya tenía con otro vendedor. Pasa al delivery de su zona, o queda sin asignar si la zona no tiene uno."
      confirmLabel="Sí, aprobar"
      loading={aprobar.isPending}
      onClose={() => !aprobar.isPending && onClose()}
      onConfirm={() =>
        aprobar.mutate(pedido._id, {
          onSuccess: (actualizado) => toast.success(`Pedido ${codigoPedido(actualizado)} aprobado.`),
          onError: (error) => toast.error(getErrorMessage(error)),
          onSettled: onClose,
        })
      }
    />
  )
}
