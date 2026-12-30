import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { CardSection } from '@/components/ui/Card'
import { Dialog } from '@/components/ui/Dialog'
import { Field } from '@/components/ui/Field'
import { MoneyInput } from '@/components/ui/MoneyInput'
import { useToast } from '@/components/ui/useToast'
import { useGuardarUsuario } from '@/features/usuarios/api'
import { getErrorMessage } from '@/lib/api/client'
import { formatGs } from '@/lib/format'

interface DatosFulfillment {
  porPedido: number
  porDefecto: number
  /** Un admin le puso su propio monto. */
  personalizado: boolean
}

interface Props {
  usuario: { _id: string; nombre: string }
  quien: 'vendedor' | 'proveedor'
  fulfillment: DatosFulfillment
}

/** Lo que la empresa le cobra por pedido: al vendedor por los suyos (CU-31), al proveedor por los que llevan sus productos (CU-32). Rige para los que se creen desde el cambio. */
export function Fulfillment({ usuario, quien, fulfillment }: Props) {
  const [editando, setEditando] = useState(false)
  const { porPedido, porDefecto, personalizado } = fulfillment
  return (
    <CardSection
      title="Fulfillment por pedido"
      action={
        <Button size="sm" variant="secondary" aria-label="Cambiar el fulfillment" onClick={() => setEditando(true)}>
          Cambiar
        </Button>
      }
    >
      <p className="tabular text-2xl font-extrabold text-azul-900">{formatGs(porPedido)}</p>
      <p className="mt-1 text-sm text-gris">
        {personalizado ? `Monto propio de este ${quien}. El valor por defecto es ${formatGs(porDefecto)}.` : 'Es el valor por defecto.'} {quien === 'vendedor' ? 'Se descuenta de su ganancia en cada pedido.' : 'Se le cobra una vez por cada pedido con productos suyos, además del que paga el vendedor.'}
      </p>
      {editando && <FulfillmentDialog usuario={usuario} fulfillment={fulfillment} onClose={() => setEditando(false)} />}
    </CardSection>
  )
}

const FULFILLMENT_MAXIMO = 1_000_000_000

function FulfillmentDialog({ usuario, fulfillment, onClose }: { usuario: Props['usuario']; fulfillment: DatosFulfillment; onClose: () => void }) {
  const toast = useToast()
  const guardar = useGuardarUsuario()
  const [monto, setMonto] = useState(fulfillment.porPedido)
  const error = Number.isNaN(monto) ? 'Ingresá un monto (0 para no cobrarle)' : monto > FULFILLMENT_MAXIMO ? 'Máximo 1.000.000.000 Gs' : undefined

  function enviar(costoFulfillment: number | null) {
    guardar.mutate(
      { id: usuario._id, input: { costoFulfillment } },
      {
        onSuccess: () => {
          toast.success(`A ${usuario.nombre} se le cobran ${formatGs(costoFulfillment ?? fulfillment.porDefecto)} por cada pedido nuevo.`)
          onClose()
        },
        onError: (causa) => toast.error(getErrorMessage(causa)),
      },
    )
  }

  return (
    <Dialog
      open
      title={`Fulfillment de ${usuario.nombre}`}
      description="Rige para los pedidos que se creen desde ahora. Los que ya existen conservan su monto."
      onClose={() => !guardar.isPending && onClose()}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={guardar.isPending}>
            Volver
          </Button>
          <Button type="submit" form="fulfillment-form" loading={guardar.isPending} disabled={Boolean(error)}>
            Guardar
          </Button>
        </>
      }
    >
      <form
        id="fulfillment-form"
        noValidate
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault()
          if (!error) enviar(monto)
        }}
      >
        <Field label="Monto por pedido" hint="Poné 0 para no cobrarle." error={error} className="max-w-56">
          {(a11y) => <MoneyInput {...a11y} value={monto} onChange={setMonto} />}
        </Field>
        {fulfillment.personalizado && (
          <Button size="sm" variant="ghost" onClick={() => enviar(null)} disabled={guardar.isPending}>
            Volver al valor por defecto ({formatGs(fulfillment.porDefecto)})
          </Button>
        )}
      </form>
    </Dialog>
  )
}
