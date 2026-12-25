import { useId } from 'react'
import { MoneyInput } from '@/components/ui/MoneyInput'
import { formatGs } from '@/lib/format'
import { errorTransferencia, metodosCobro, type MetodoCobro } from '../cobro'

interface Props {
  /** Todo lo que paga el cliente: la venta y, si va aparte, el delivery. */
  total: number
  value: MetodoCobro | null
  onChange: (metodo: MetodoCobro) => void
  /** En un pago mixto: cuánto le transfirió el cliente al vendedor (NaN = vacío). */
  transferencia: number
  onTransferenciaChange: (monto: number) => void
  /** 'entrega': lo confirma el delivery al entregar (CU-08); 'carga': lo indica el vendedor al cargar el pedido (CU-11). */
  contexto: 'entrega' | 'carga'
  /** Error del monto que ya validó el formulario; si no viene, se valida acá. */
  errorMonto?: string
  disabled?: boolean
  name?: string
}

/** Cómo pagó el cliente: contraentrega, todo por transferencia al vendedor o mixto (una parte transferida y el resto en efectivo). */
export function MetodoCobroSelector({ total, value, onChange, transferencia, onTransferenciaChange, contexto, errorMonto, disabled, name = 'metodoCobro' }: Props) {
  const montoId = useId()
  const entrega = contexto === 'entrega'
  const efectivo = total - Math.min(Math.max(Number.isFinite(transferencia) ? transferencia : 0, 0), total)
  const opciones: Array<{ metodo: MetodoCobro; ayuda: string }> = [
    {
      metodo: 'CONTRAENTREGA',
      ayuda: entrega ? `Le cobré ${formatGs(total)} al cliente al entregar.` : `El delivery le cobra ${formatGs(total)} al cliente al entregar.`,
    },
    {
      metodo: 'TRANSFERENCIA_VENDEDOR',
      ayuda: entrega ? 'El cliente le pagó todo al vendedor. No cobré nada.' : 'El cliente ya le pagó todo al vendedor: el delivery no cobra nada.',
    },
    {
      metodo: 'MIXTO',
      ayuda: entrega ? 'Una parte se la transfirió al vendedor y el resto me lo pagó en efectivo.' : 'Le transfiere una parte al vendedor y el resto se lo paga en efectivo al delivery.',
    },
  ]
  const error = value === 'MIXTO' ? (errorMonto ?? (Number.isNaN(transferencia) ? null : errorTransferencia(transferencia, total))) : null

  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm font-semibold text-tinta">{entrega ? '¿Cómo se cobró el pedido?' : '¿Cómo paga el cliente?'}</legend>
      {opciones.map(({ metodo, ayuda }) => (
        <div key={metodo} className={`rounded-xl border transition-colors ${value === metodo ? 'border-azul bg-celeste-50' : 'border-linea hover:bg-crema/60'}`}>
          <label className="flex min-h-11 cursor-pointer items-start gap-3 px-3.5 py-3 text-sm">
            <input
              type="radio"
              name={name}
              value={metodo}
              checked={value === metodo}
              onChange={() => onChange(metodo)}
              disabled={disabled}
              className="mt-0.5 size-5 accent-azul"
            />
            <span>
              <span className="block font-semibold">{metodosCobro[metodo].label}</span>
              <span className="block text-gris">{ayuda}</span>
            </span>
          </label>
          {metodo === 'MIXTO' && value === 'MIXTO' && (
            <div className="space-y-1.5 px-3.5 pb-3 pl-11.5">
              <label htmlFor={montoId} className="block text-sm font-semibold text-tinta">
                Transferido al vendedor
              </label>
              <MoneyInput
                id={montoId}
                value={transferencia}
                onChange={onTransferenciaChange}
                disabled={disabled}
                aria-invalid={error ? true : undefined}
                aria-describedby={`${montoId}-ayuda`}
              />
              <p id={`${montoId}-ayuda`} className={`text-xs ${error ? 'font-semibold text-peligro' : 'text-gris'}`}>
                {error ?? `${entrega ? 'Cobré' : 'El delivery cobra'} en efectivo: ${formatGs(efectivo)}`}
              </p>
            </div>
          )}
        </div>
      ))}
      {!value && <p className="text-xs text-gris">Elegí una opción para confirmar la entrega.</p>}
    </fieldset>
  )
}
