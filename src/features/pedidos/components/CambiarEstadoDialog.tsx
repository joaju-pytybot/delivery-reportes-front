import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Field, Input, Select, Textarea } from '@/components/ui/Field'
import { Icon } from '@/components/ui/Icon'
import { useToast } from '@/components/ui/useToast'
import { ApiError, getErrorMessage } from '@/lib/api/client'
import { toISODate } from '@/lib/format'
import { useCambiarEstado } from '../api'
import { esMotivoPredefinido, MAX_MOTIVO, MOTIVOS_NO_RECIBIDO } from '../cancelacion'
import { cambioEstadoBody, consecuencias, opcionesEstado, type Destino } from '../cambioEstado'
import { codigoPedido } from '../numero'
import { etiquetaEstado, type Pedido } from '../types'
import { MotivoCancelacionField } from './MotivoCancelacionField'

/**
 * CU-26: el admin pasa el pedido a cualquier estado para corregir un error, con el motivo. Antes de
 * confirmar ve lo que se deshace (rendición, pago al vendedor) y lo que pasa con el stock.
 */
export function CambiarEstadoDialog({ pedido, onClose }: { pedido: Pedido; onClose: () => void }) {
  const toast = useToast()
  const cambiar = useCambiarEstado()
  const opciones = opcionesEstado(pedido)
  const hoy = toISODate()
  const fechaActual = pedido.entregadoAt ? toISODate(pedido.entregadoAt) : hoy
  const [estado, setEstado] = useState<Destino | ''>('')
  const [fecha, setFecha] = useState(hoy)
  const [motivo, setMotivo] = useState('')

  const opcion = opciones.find((item) => item.estado === estado)
  const entregado = estado === 'ENTREGADO'
  const cancela = estado === 'CANCELADO' || estado === 'NO_RECIBIDO'
  const corrigiendo = entregado && pedido.estado === 'ENTREGADO'
  const errorFecha = !entregado
    ? undefined
    : !fecha
      ? 'Elegí una fecha'
      : fecha > hoy
        ? 'No puede ser una fecha futura'
        : corrigiendo && fecha === fechaActual
          ? 'Es la fecha que ya tiene'
          : undefined
  const motivoListo = motivo.trim().length > 0 && motivo.length <= MAX_MOTIVO
  const listo = Boolean(opcion) && !opcion?.bloqueo && !errorFecha && motivoListo
  // Entregado hoy: sin fecha, y el servidor pone la hora exacta. Al corregir, la fecha es lo que cambia.
  const conFecha = entregado && (corrigiendo || fecha !== hoy)

  function elegir(valor: Destino | '') {
    setEstado(valor)
    // Un motivo elegido de una lista no sirve para otro estado; lo escrito a mano se conserva.
    if (valor !== estado && esMotivoPredefinido(motivo)) setMotivo('')
    if (valor === 'ENTREGADO') setFecha(pedido.estado === 'ENTREGADO' ? fechaActual : hoy)
  }

  function confirmar() {
    if (!listo || !estado) return
    cambiar.mutate(
      { id: pedido._id, body: { ...cambioEstadoBody(pedido, estado), motivo: motivo.trim(), ...(conFecha ? { fecha } : {}) } },
      {
        onSuccess: (actualizado) => {
          toast.success(
            corrigiendo
              ? `Pedido ${codigoPedido(actualizado)}: fecha de entrega corregida.`
              : `Pedido ${codigoPedido(actualizado)} ahora está ${etiquetaEstado(actualizado).toLowerCase()}.`,
          )
          onClose()
        },
        onError: (error) => {
          // 409: falta stock o el delivery, ya estaba en ese estado o cambió en paralelo. El pedido se recarga.
          const conflicto = error instanceof ApiError && error.status === 409
          toast.error(conflicto ? `${error.message}.` : getErrorMessage(error))
          if (conflicto) onClose()
        },
      },
    )
  }

  const cerrar = () => !cambiar.isPending && onClose()

  return (
    <Dialog
      open
      onClose={cerrar}
      title={`Cambiar estado · ${codigoPedido(pedido)}`}
      description={`Hoy está ${etiquetaEstado(pedido).toLowerCase()}. Usalo para corregir errores: queda registrado quién lo cambió, cuándo y por qué.`}
      footer={
        <>
          <Button variant="secondary" onClick={cerrar} disabled={cambiar.isPending}>
            Volver
          </Button>
          <Button variant={cancela ? 'danger' : 'primary'} onClick={confirmar} loading={cambiar.isPending} disabled={!listo}>
            {corrigiendo ? 'Corregir fecha' : 'Cambiar estado'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field
          label="Nuevo estado"
          hint={!pedido.repartidorId ? 'Para pasarlo a Tomado, Entregado o No recibido, primero asigná un delivery.' : undefined}
        >
          {(a11y) => (
            <Select {...a11y} value={estado} onChange={(event) => elegir(event.target.value as Destino | '')} disabled={cambiar.isPending}>
              <option value="">Elegí un estado</option>
              {opciones.map((item) => (
                <option key={item.estado} value={item.estado} disabled={Boolean(item.bloqueo)}>
                  {item.label}
                  {item.bloqueo ? ` (${item.bloqueo})` : ''}
                </option>
              ))}
            </Select>
          )}
        </Field>

        {entregado && (
          <Field label="Fecha de entrega" error={errorFecha} hint="Define en qué período del reporte entra el pedido." className="max-w-56">
            {(a11y) => (
              <Input {...a11y} type="date" max={hoy} value={fecha} onChange={(event) => setFecha(event.target.value)} disabled={cambiar.isPending} />
            )}
          </Field>
        )}

        {estado && (
          <div className="rounded-xl bg-cafe-50 px-3 py-2.5 text-sm text-cafe">
            <p className="flex items-center gap-2 font-semibold">
              <Icon name="alert" className="size-4 shrink-0" /> Qué va a pasar
            </p>
            <ul className="mt-1.5 list-disc space-y-1 pl-5">
              {consecuencias(pedido, estado, conFecha ? fecha : undefined).map((texto) => (
                <li key={texto}>{texto}</li>
              ))}
            </ul>
          </div>
        )}

        {cancela ? (
          <MotivoCancelacionField key={estado} motivos={estado === 'NO_RECIBIDO' ? MOTIVOS_NO_RECIBIDO : undefined} value={motivo} onChange={setMotivo} disabled={cambiar.isPending} />
        ) : (
          <Field
            label="Motivo"
            hint={`${motivo.length}/${MAX_MOTIVO} · Queda en el historial del pedido; solo lo ven los administradores.`}
          >
            {(a11y) => (
              <Textarea
                {...a11y}
                value={motivo}
                onChange={(event) => setMotivo(event.target.value)}
                maxLength={MAX_MOTIVO}
                placeholder="Ej.: se marcó entregado por error"
                disabled={cambiar.isPending}
              />
            )}
          </Field>
        )}
      </div>
    </Dialog>
  )
}
