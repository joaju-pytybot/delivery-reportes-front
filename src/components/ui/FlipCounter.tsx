import { useEffect, useState } from 'react'
import { cn } from './cn'

/** Cada paso de una ficha (un dígito que avanza uno) dura esto; el CSS usa la mitad por solapa. */
const PASO_MS = 160

const sinMovimiento = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/**
 * Una ficha de cartel de aeropuerto: para llegar al dígito pedido avanza de a uno (0→1→2…),
 * cada paso con la solapa de arriba cayendo sobre la de abajo.
 */
function FlipDigit({ value, relleno }: { value: number; relleno?: boolean }) {
  const [shown, setShown] = useState(0)
  const [prev, setPrev] = useState(0)

  useEffect(() => {
    if (shown === value) return
    const timer = window.setTimeout(() => {
      // Con movimiento reducido salta directo, sin solapas.
      if (sinMovimiento()) {
        setPrev(value)
        setShown(value)
        return
      }
      setPrev(shown)
      setShown((shown + 1) % 10)
    }, PASO_MS)
    return () => window.clearTimeout(timer)
  }, [shown, value])

  const flipping = prev !== shown

  return (
    <span className={cn('flip-digit', relleno && 'flip-digit-relleno')}>
      <span className="flip-half flip-top">
        <span>{shown}</span>
      </span>
      <span className="flip-half flip-bottom">
        <span>{flipping ? prev : shown}</span>
      </span>
      {flipping && (
        <span key={`${prev}-${shown}`}>
          <span className="flip-half flip-top flip-flap-top">
            <span>{prev}</span>
          </span>
          {/* Al terminar de caer la solapa, la ficha queda quieta (sin solapas montadas). */}
          <span className="flip-half flip-bottom flip-flap-bottom" onAnimationEnd={() => setPrev(shown)}>
            <span>{shown}</span>
          </span>
        </span>
      )}
    </span>
  )
}

/**
 * Contador de fichas que giran. Arranca en ceros y gira hasta `value`; cuando `value` cambia
 * (p. ej. al refrescar), giran solo los dígitos que cambian.
 */
export function FlipCounter({ value, minDigits = 4, className }: { value: number; minDigits?: number; className?: string }) {
  // Se arranca en 0 y se pasa al valor real un instante después, para que se vea girar al entrar.
  const [target, setTarget] = useState(0)
  useEffect(() => {
    const timer = window.setTimeout(() => setTarget(value), 250)
    return () => window.clearTimeout(timer)
  }, [value])

  const numero = String(Math.max(0, Math.trunc(target)))
  const digits = numero.padStart(minDigits, '0').split('').map(Number)

  return (
    <span className={cn('flip-counter', className)} aria-hidden="true">
      {digits.map((digit, index) => {
        const fromRight = digits.length - index
        return (
          <span key={fromRight} className="contents">
            {/* Los ceros de relleno van atenuados: 0087 no se confunde con un número de miles. */}
            <FlipDigit value={digit} relleno={fromRight > numero.length} />
            {/* Separador de miles (como en Paraguay), solo si el número llega a esa cifra: "0.087" se leería como decimal. */}
            {fromRight > 1 && fromRight % 3 === 1 && fromRight <= numero.length && <span className="flip-sep">.</span>}
          </span>
        )
      })}
    </span>
  )
}
