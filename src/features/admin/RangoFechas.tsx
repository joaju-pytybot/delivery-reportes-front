import { Button } from '@/components/ui/Button'
import { Field, Input } from '@/components/ui/Field'
import type { useRangoURL } from './useRangoURL'

type Props = Pick<ReturnType<typeof useRangoURL>, 'desde' | 'hasta' | 'invalido' | 'filtrar' | 'limpiar'>

export function RangoFechas({ desde, hasta, invalido, filtrar, limpiar }: Props) {
  return (
    <div className="mb-4 flex flex-wrap items-end gap-3">
      <Field label="Fecha desde" className="w-40">
        {(a11y) => <Input {...a11y} type="date" value={desde ?? ''} max={hasta} onChange={(event) => filtrar('desde', event.target.value)} />}
      </Field>
      <Field label="Hasta" className="w-40" error={invalido ? 'Debe ser posterior a "desde"' : undefined}>
        {(a11y) => <Input {...a11y} type="date" value={hasta ?? ''} min={desde} onChange={(event) => filtrar('hasta', event.target.value)} />}
      </Field>
      {(desde || hasta) && (
        <Button variant="ghost" onClick={limpiar}>
          Ver todo
        </Button>
      )}
    </div>
  )
}
