import { cn } from '@/components/ui/cn'

const opciones = [
  { hecho: true, label: 'Sí, hice el viaje', detalle: 'Queda como No recibido. No cobrás nada y el envío lo paga el vendedor.' },
  { hecho: false, label: 'No llegué a ir', detalle: 'Queda como Cancelado. No se le cobra nada a nadie.' },
]

interface Props {
  /** null: todavía no respondió. */
  value: boolean | null
  onChange: (hecho: boolean) => void
  disabled?: boolean
}

/** CU-34: de esto depende que se le cobre el envío al vendedor, así que se pregunta y no se supone. */
export function ViajeField({ value, onChange, disabled }: Props) {
  return (
    <fieldset disabled={disabled}>
      <legend className="mb-1.5 text-sm font-semibold text-tinta">¿Fuiste hasta el cliente?</legend>
      <div className="grid gap-2">
        {opciones.map(({ hecho, label, detalle }) => (
          <label
            key={label}
            className={cn(
              'flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-3 text-sm',
              value === hecho ? 'border-azul bg-celeste-50' : 'border-linea bg-white hover:border-celeste',
            )}
          >
            <input type="radio" name="viaje" className="mt-0.5 size-4 accent-azul" checked={value === hecho} onChange={() => onChange(hecho)} />
            <span>
              <span className="block font-semibold text-tinta">{label}</span>
              <span className="block text-xs text-gris">{detalle}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
