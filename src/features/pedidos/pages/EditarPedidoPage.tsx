import { useMemo } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router'
import { ErrorState, PageHeader } from '@/components/ui/Card'
import { Icon } from '@/components/ui/Icon'
import { PageLoader } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/useToast'
import { useUsuario } from '@/features/auth/useAuth'
import { ApiError, getErrorMessage } from '@/lib/api/client'
import { useActualizarPedido, usePedido } from '../api'
import { cobraEnvioAparte } from '../cobro'
import { accionesDisponibles } from '../permisos'
import { PedidoForm } from '../components/PedidoForm'
import { pedidoToForm, toUpdatePayload } from '../form'
import { pagosProveedores } from '../cambioEstado'
import { avisosEdicion } from '../edicion'
import { etiquetaEstado } from '../types'

/** Edición de un pedido: el vendedor, mientras está INICIADO; el admin, en cualquier estado (CU-26). */
export function EditarPedidoPage({ basePath = '/pedidos' }: { basePath?: string }) {
  const { id = '' } = useParams()
  const usuario = useUsuario()
  const navigate = useNavigate()
  const toast = useToast()
  const query = usePedido(id)
  const actualizar = useActualizarPedido(id)
  const original = useMemo(() => (query.data ? pedidoToForm(query.data) : null), [query.data])

  if (query.isPending) return <PageLoader />
  if (query.isError) return <ErrorState message={getErrorMessage(query.error)} onRetry={() => query.refetch()} />
  const pedido = query.data
  if (!original) return null

  // Si ya lo tomaron (o no es suyo), no se puede editar: volver al detalle.
  if (!accionesDisponibles(pedido, usuario).editar) return <Navigate to={`${basePath}/${id}`} replace />
  const avisos = avisosEdicion(pedido)

  return (
    <>
      <PageHeader
        title="Editar pedido"
        description={
          pedido.estado === 'INICIADO'
            ? `Pedido de ${pedido.nombreCliente}. Solo se puede editar mientras nadie lo tomó.`
            : `Pedido de ${pedido.nombreCliente}, ${etiquetaEstado(pedido).toLowerCase()}. Como administrador lo podés corregir igual.`
        }
      />
      {avisos.length > 0 && (
        <div className="mb-4 rounded-xl bg-cafe-50 px-3 py-2.5 text-sm text-cafe">
          <p className="flex items-center gap-2 font-semibold">
            <Icon name="alert" className="size-4 shrink-0" /> Antes de guardar
          </p>
          <ul className="mt-1.5 list-disc space-y-1 pl-5">
            {avisos.map((aviso) => (
              <li key={aviso}>{aviso}</li>
            ))}
          </ul>
        </div>
      )}
      <PedidoForm
        defaultValues={original}
        zonaActual={{
          id: pedido.zonaId,
          nombre: pedido.zonaNombre,
          costoDelivery: pedido.costoDelivery,
          requiereTransportadora: pedido.zonaRequiereTransportadora,
        }}
        // Mientras nadie lo tomó, al guardar se suma el delivery aunque se haya cargado con el envío incluido en el precio.
        envioAparte={pedido.estado === 'INICIADO' || cobraEnvioAparte(pedido)}
        costoFulfillment={pedido.costoFulfillment ?? 0}
        pedidoId={pedido._id}
        submitLabel="Guardar cambios"
        onCancel={() => navigate(`${basePath}/${id}`)}
        onSubmit={async (values) => {
          const cambios = toUpdatePayload(values, original)
          // Sin cambios también se guarda, para que la API recalcule los importes. Como rechaza un body
          // vacío, se reenvía el nombre: no toca el cobro, la fecha ni los costos.
          const payload = Object.keys(cambios).length > 0 ? cambios : { nombreCliente: values.nombreCliente }
          let actualizado
          try {
            actualizado = await actualizar.mutateAsync(payload)
          } catch (error) {
            if (error instanceof ApiError && error.status === 409) {
              // Lo tomaron o lo editaron en paralelo: mostrar el estado real.
              await query.refetch()
              throw new ApiError(409, `${error.message}. Recargamos el pedido con los datos actuales.`)
            }
            throw error
          }
          toast.success('Cambios guardados.')
          if (actualizado.enRevision && !pedido.enRevision) toast.info('El pedido quedó en revisión hasta que un administrador lo apruebe.')
          if (!actualizado.enRevision && pedido.enRevision) toast.info('El pedido salió de revisión: ya no coincide con otro.')
          // CU-26: si el cambio tocó la plata, el backend reabre la rendición o el pago al vendedor.
          if (pedido.rendidoAt && !actualizado.rendidoAt) toast.info('La rendición del delivery volvió a quedar pendiente.')
          if (pedido.liquidadoAt && !actualizado.liquidadoAt) toast.info('El pago al vendedor volvió a quedar pendiente.')
          if (pagosProveedores(actualizado).length < pagosProveedores(pedido).length) toast.info('El pago a un proveedor volvió a quedar pendiente.')
          navigate(`${basePath}/${id}`, { replace: true })
        }}
      />
    </>
  )
}
