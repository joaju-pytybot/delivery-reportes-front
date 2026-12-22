import { useLayoutEffect, useRef, useState, type ClipboardEvent, type InputHTMLAttributes, type Ref } from 'react'
import { formatNumero, parseEntero, sinDecimales } from '@/lib/format'
import { Input } from './Field'

interface MoneyInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'onPaste' | 'type'> {
  value: number | null | undefined
  onChange: (value: number) => void
  ref?: Ref<HTMLInputElement>
  /** Sufijo visual, por defecto "Gs". */
  suffix?: string
}

const contarDigitos = (text: string) => text.replace(/\D/g, '').length

/** Posición en el texto formateado justo después de su n-ésimo dígito. */
function posicionTrasDigitos(text: string, digitos: number) {
  let posicion = 0
  for (let vistos = 0; posicion < text.length && vistos < digitos; posicion++) if (/\d/.test(text[posicion])) vistos++
  return posicion
}

/** Entero en guaraníes mostrado con separador de miles ("45.000"). Vacío → NaN para que la validación lo marque. */
export function MoneyInput({ value, onChange, suffix = 'Gs', className, ...props }: MoneyInputProps) {
  const display = value === null || value === undefined || Number.isNaN(value) ? '' : formatNumero(value)
  // Al reacomodar los puntos, el navegador manda el cursor al final: se lo devuelve a su lugar contando dígitos.
  const cursor = useRef<{ input: HTMLInputElement; digitos: number } | null>(null)
  const [, repintar] = useState(0)
  useLayoutEffect(() => {
    if (!cursor.current) return
    const { input, digitos } = cursor.current
    cursor.current = null
    const posicion = posicionTrasDigitos(input.value, digitos)
    input.setSelectionRange(posicion, posicion)
  })

  function cambiar(input: HTMLInputElement, text: string, digitosAntes: number) {
    const numero = parseEntero(text)
    // Los ceros a la izquierda desaparecen al formatear: no cuentan para ubicar el cursor.
    const sobrantes = numero === null ? 0 : contarDigitos(text) - String(numero).length
    cursor.current = { input, digitos: Math.max(digitosAntes - sobrantes, 0) }
    repintar((n) => n + 1)
    onChange(numero ?? Number.NaN)
  }

  function pegar(event: ClipboardEvent<HTMLInputElement>) {
    const pegado = sinDecimales(event.clipboardData.getData('text'))
    if (pegado === null || props.readOnly || props.disabled) return
    event.preventDefault()
    const input = event.currentTarget
    const antes = input.value.slice(0, input.selectionStart ?? input.value.length) + pegado
    cambiar(input, antes + input.value.slice(input.selectionEnd ?? input.value.length), contarDigitos(antes))
  }

  return (
    <div className="relative">
      <Input
        {...props}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={display}
        onPaste={pegar}
        onChange={(event) => {
          const input = event.target
          cambiar(input, input.value, contarDigitos(input.value.slice(0, input.selectionStart ?? input.value.length)))
        }}
        className={`tabular pr-11 text-right ${className ?? ''}`}
      />
      {suffix && <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-sm text-gris">{suffix}</span>}
    </div>
  )
}
