import { describe, expect, it } from 'vitest'
import { finDiaExclusivoISO, formatFechaCorta, formatGs, formatGsCorto, inicioDiaISO, inicioMes, parseEntero, sinDecimales, toISODate } from './format'

describe('formatGs', () => {
  it('usa punto como separador de miles, también con 4 dígitos', () => {
    expect(formatGs(350000)).toBe('350.000 Gs')
    expect(formatGs(5000)).toBe('5.000 Gs')
    expect(formatGs(0)).toBe('0 Gs')
  })

  it('muestra importes negativos (a rendir puede ser negativo)', () => {
    expect(formatGs(-25000)).toMatch(/^[-−]25\.000 Gs$/)
  })
})

describe('formatos cortos para tablas', () => {
  it('usa el símbolo ₲ y el año con dos dígitos, en hora de Paraguay', () => {
    expect(formatGsCorto(109000)).toBe('109.000₲')
    expect(formatFechaCorta('2026-12-29T02:00:00.000Z')).toBe('28/12/26')
    expect(formatFechaCorta(null)).toBe('—')
  })
})

describe('parseEntero', () => {
  it('ignora separadores y caracteres no numéricos', () => {
    expect(parseEntero('1.250.000')).toBe(1250000)
    expect(parseEntero('45.000 Gs')).toBe(45000)
  })

  it('devuelve null si no hay dígitos', () => {
    expect(parseEntero('')).toBeNull()
    expect(parseEntero('abc')).toBeNull()
  })
})

describe('sinDecimales', () => {
  it('saca los decimales de un importe pegado y deja pasar los que no tienen', () => {
    expect(parseEntero(sinDecimales('45.000,00')!)).toBe(45000)
    expect(parseEntero(sinDecimales('45,000.50 Gs')!)).toBe(45000)
    expect(parseEntero(sinDecimales('45000.5')!)).toBe(45000)
    for (const texto of ['45.000', '1.250.000 Gs', '45000', '']) expect(sinDecimales(texto)).toBeNull()
  })
})

describe('fechas en hora de Paraguay', () => {
  it('convierte un día en un rango ISO [desde, hasta) con offset', () => {
    expect(inicioDiaISO('2026-11-05')).toBe('2026-11-05T00:00:00-03:00')
    expect(finDiaExclusivoISO('2026-11-05')).toBe('2026-11-06T00:00:00-03:00')
    expect(finDiaExclusivoISO('2026-12-31')).toBe('2027-01-01T00:00:00-03:00')
    expect(finDiaExclusivoISO('2028-02-28')).toBe('2028-02-29T00:00:00-03:00')
  })

  it('calcula la fecha calendario en America/Asuncion, no en UTC', () => {
    // 02:00 UTC del 15 = 23:00 del 14 en Paraguay.
    expect(toISODate('2026-11-15T02:00:00.000Z')).toBe('2026-11-14')
    expect(inicioMes(toISODate('2026-12-01T01:00:00.000Z'))).toBe('2026-11-01')
  })
})
