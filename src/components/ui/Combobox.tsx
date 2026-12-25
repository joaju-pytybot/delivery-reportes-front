import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { cn } from './cn'
import { Input } from './Field'
import { Icon } from './Icon'

export interface ComboboxOpcion {
  value: string
  label: string
  /** Segunda línea para distinguir nombres repetidos (p. ej. el correo). */
  detalle?: string
}

interface Props {
  /** id, aria-describedby y aria-invalid que arma <Field>. */
  a11y: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }
  /** Nombre accesible de la lista. */
  etiquetaLista: string
  opciones: ComboboxOpcion[]
  /** '' = sin elegir. */
  value: string
  onChange: (value: string) => void
  /** Opción que deja el valor vacío (p. ej. "Todos"). */
  opcionVacia: string
  cargando?: boolean
}

/** Sin tildes ni mayúsculas: "benitez" encuentra "Benítez". */
const normalizar = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()

/** Selector con búsqueda. Solo acepta opciones de la lista: un texto sin elegir vuelve a la selección anterior. */
export function Combobox({ a11y, etiquetaLista, opciones, value, onChange, opcionVacia, cargando }: Props) {
  const listboxId = useId()
  const listaRef = useRef<HTMLUListElement>(null)
  const [abierto, setAbierto] = useState(false)
  /** Lo que se está escribiendo; null = muestra la opción elegida. */
  const [texto, setTexto] = useState<string | null>(null)
  const [activo, setActivo] = useState(-1)

  const busqueda = normalizar(texto ?? '')
  const visibles: ComboboxOpcion[] = busqueda
    ? opciones.filter((opcion) => normalizar(opcion.label).includes(busqueda))
    : [{ value: '', label: opcionVacia }, ...opciones]
  const elegida = opciones.find((opcion) => opcion.value === value)

  useEffect(() => {
    if (abierto && activo >= 0) listaRef.current?.children[activo]?.scrollIntoView?.({ block: 'nearest' })
  }, [abierto, activo])

  function abrir() {
    if (abierto) return
    setAbierto(true)
    setActivo(visibles.findIndex((opcion) => opcion.value === value))
  }

  function cerrar() {
    setAbierto(false)
    setTexto(null)
    setActivo(-1)
  }

  function elegir(opcion: ComboboxOpcion) {
    onChange(opcion.value)
    cerrar()
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!abierto) return abrir()
      if (!visibles.length) return
      const paso = event.key === 'ArrowDown' ? 1 : -1
      setActivo((actual) => (actual < 0 ? (paso > 0 ? 0 : visibles.length - 1) : (actual + paso + visibles.length) % visibles.length))
    } else if (event.key === 'Enter' && abierto) {
      // Con la lista abierta, Enter elige; no envía el formulario.
      event.preventDefault()
      if (visibles[activo]) elegir(visibles[activo])
    } else if (event.key === 'Escape' && abierto) {
      event.preventDefault()
      cerrar()
    }
  }

  return (
    <div className="relative">
      <Input
        {...a11y}
        // Cerrado, la opción vacía es un valor más ("Todos"), no una ayuda en gris.
        className={cn('truncate pr-10', !abierto && 'placeholder:text-tinta!')}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={abierto}
        aria-controls={listboxId}
        aria-activedescendant={abierto && visibles[activo] ? `${listboxId}-${activo}` : undefined}
        autoComplete="off"
        placeholder={abierto ? 'Escribí para buscar' : opcionVacia}
        value={texto ?? elegida?.label ?? ''}
        onChange={(event) => {
          const siguiente = event.target.value
          setTexto(siguiente)
          setAbierto(true)
          setActivo(normalizar(siguiente) ? 0 : -1)
        }}
        onFocus={(event) => {
          event.currentTarget.select()
          abrir()
        }}
        onClick={abrir}
        onBlur={() => {
          // Borrar todo el texto y salir equivale a elegir la opción vacía.
          if (texto !== null && !busqueda) onChange('')
          cerrar()
        }}
        onKeyDown={onKeyDown}
      />
      <Icon name="chevron" className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-gris" />
      <div
        hidden={!abierto}
        // Tocar la lista o su barra de scroll no le saca el foco al input.
        onMouseDown={(event) => event.preventDefault()}
        className="absolute inset-x-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-xl border border-linea bg-white py-1 shadow-xl"
      >
        <ul ref={listaRef} id={listboxId} role="listbox" aria-label={etiquetaLista}>
          {visibles.map((opcion, index) => (
            <li
              key={opcion.value}
              id={`${listboxId}-${index}`}
              role="option"
              aria-label={opcion.label}
              aria-selected={opcion.value === value}
              onClick={() => elegir(opcion)}
              className={cn('cursor-pointer px-3 py-2.5 text-sm', index === activo ? 'bg-naranja-50' : 'hover:bg-crema', opcion.value === value && 'font-semibold')}
            >
              <span className="block truncate">{opcion.label}</span>
              {opcion.detalle && <span className="block truncate text-xs font-normal text-gris">{opcion.detalle}</span>}
            </li>
          ))}
        </ul>
        {(cargando || !visibles.length) && (
          <p role="status" className="px-3 py-2.5 text-sm text-gris">
            {cargando ? 'Cargando…' : 'Sin resultados'}
          </p>
        )}
      </div>
    </div>
  )
}
