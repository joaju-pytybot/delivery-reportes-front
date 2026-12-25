import { useRef } from 'react'
import { Input } from '@/components/ui/Field'
import { Icon } from '@/components/ui/Icon'
import { soloNumero } from './soloNumero'

interface Props {
  value: string
  onChange: (value: string) => void
}

/** Lupa para encontrar un pedido por su número. Solo deja dígitos: se puede pegar "#57". */
export function BuscarPedido({ value, onChange }: Props) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <div role="search" className="relative">
      <Icon name="search" className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-gris" />
      <Input
        ref={ref}
        aria-label="Buscar por número de pedido"
        placeholder="Buscar por n.º de pedido"
        inputMode="numeric"
        enterKeyHint="search"
        autoComplete="off"
        className="px-11"
        value={value}
        onChange={(event) => onChange(soloNumero(event.target.value))}
        // "Buscar" en el teclado del celular: lo cierra para ver el resultado.
        onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
      />
      {value && (
        <button
          type="button"
          aria-label="Borrar búsqueda"
          onClick={() => {
            onChange('')
            ref.current?.focus()
          }}
          className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-xl text-gris hover:text-azul"
        >
          <Icon name="close" className="size-4" />
        </button>
      )}
    </div>
  )
}
