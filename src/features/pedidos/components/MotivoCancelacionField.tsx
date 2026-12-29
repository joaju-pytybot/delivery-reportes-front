import { useState } from 'react'
import { Field, Select, Textarea } from '@/components/ui/Field'
import { esMotivoPredefinido, MAX_MOTIVO, MOTIVOS_CANCELACION } from '../cancelacion'

const OTRO = 'OTRO'

interface Props {
  /** El texto que se guarda: el motivo elegido o lo escrito en "Otro". Vacío mientras falta. */
  value: string
  motivos?: readonly string[]
  onChange: (motivo: string) => void
  disabled?: boolean
  autoFocus?: boolean
}

/** Motivo de la cancelación (CU-25): uno de los habituales (`motivos`) o, con "Otro", texto libre. */
export function MotivoCancelacionField({ value, motivos = MOTIVOS_CANCELACION, onChange, disabled, autoFocus }: Props) {
  const [opcion, setOpcion] = useState(() => (!value || esMotivoPredefinido(value) ? value : OTRO))

  function elegir(nueva: string) {
    setOpcion(nueva)
    onChange(nueva === OTRO ? '' : nueva)
  }

  return (
    <div className="space-y-4">
      <Field label="Motivo" hint="Lo ven el vendedor, el delivery y el administrador.">
        {(a11y) => (
          <Select {...a11y} value={opcion} onChange={(event) => elegir(event.target.value)} disabled={disabled} autoFocus={autoFocus}>
            <option value="" disabled>
              Elegí un motivo
            </option>
            {motivos.map((motivo) => (
              <option key={motivo}>{motivo}</option>
            ))}
            <option value={OTRO}>Otro</option>
          </Select>
        )}
      </Field>
      {opcion === OTRO && (
        <Field label="Escribí el motivo" hint={`${value.length}/${MAX_MOTIVO}`}>
          {(a11y) => (
            <Textarea {...a11y} value={value} onChange={(event) => onChange(event.target.value)} maxLength={MAX_MOTIVO} disabled={disabled} autoFocus />
          )}
        </Field>
      )}
    </div>
  )
}
