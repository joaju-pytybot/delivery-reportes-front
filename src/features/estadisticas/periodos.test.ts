import { describe, expect, it } from 'vitest'
import { etiquetaCorta, etiquetaLarga, marcasEje, mejorPeriodo, rangoPorDefecto } from './periodos'

describe('períodos de las estadísticas (CU-29)', () => {
  it('por defecto muestra 30 días, 12 semanas desde un lunes o 12 meses', () => {
    expect(rangoPorDefecto('dia', '2026-12-23')).toEqual({ desde: '2026-11-24', hasta: '2026-12-23' })
    expect(rangoPorDefecto('semana', '2026-12-23')).toEqual({ desde: '2026-10-05', hasta: '2026-12-23' })
    expect(rangoPorDefecto('semana', '2026-12-27')).toEqual({ desde: '2026-10-05', hasta: '2026-12-27' })
    expect(rangoPorDefecto('mes', '2026-12-31')).toEqual({ desde: '2026-01-01', hasta: '2026-12-31' })
    expect(rangoPorDefecto('mes', '2026-03-31')).toEqual({ desde: '2025-04-01', hasta: '2026-03-31' })
  })

  it('no arranca antes de la fecha de inicio configurada', () => {
    const rango = (agrupar: 'dia' | 'semana' | 'mes', hoy: string, inicio: string) => rangoPorDefecto(agrupar, hoy, inicio)
    expect(rango('dia', '2026-12-31', '2026-12-28')).toEqual({ desde: '2026-12-28', hasta: '2026-12-31' })
    expect(rango('semana', '2026-12-31', '2026-12-28')).toEqual({ desde: '2026-12-28', hasta: '2026-12-31' })
    expect(rango('mes', '2026-12-31', '2026-12-28')).toEqual({ desde: '2026-12-28', hasta: '2026-12-31' })
    // Cuando ya pasaron más de 30 días, vuelve a mandar lo reciente.
    expect(rango('dia', '2027-03-01', '2026-12-28')).toEqual({ desde: '2027-01-31', hasta: '2027-03-01' })
    expect(rango('dia', '2026-12-27', '2026-12-28')).toEqual({ desde: '2026-12-27', hasta: '2026-12-27' })
  })

  it('nombra cada período', () => {
    const semana = { desde: '2026-12-21', hasta: '2026-12-27' }
    expect(etiquetaCorta(semana, 'semana')).toBe('21/12')
    expect(etiquetaLarga(semana, 'semana')).toBe('21/12 al 27/12/2026')
    expect(etiquetaLarga({ desde: '2026-11-02', hasta: '2026-11-08' }, 'semana')).toBe('02/11 al 08/11/2026')
    expect(etiquetaLarga({ desde: '2026-12-22', hasta: '2026-12-22' }, 'dia')).toBe('mar 22/12/2026')
    expect(etiquetaCorta({ desde: '2026-12-01' }, 'mes')).toBe('dic 26')
    expect(etiquetaLarga({ desde: '2026-12-01', hasta: '2026-12-31' }, 'mes')).toBe('diciembre 2026')
  })

  it('arma un eje de enteros que cubre el máximo', () => {
    expect(marcasEje(0)).toEqual([0, 1])
    expect(marcasEje(4)).toEqual([0, 1, 2, 3, 4])
    expect(marcasEje(7)).toEqual([0, 2, 4, 6, 8])
    expect(marcasEje(60)).toEqual([0, 20, 40, 60])
    expect(marcasEje(1234)).toEqual([0, 500, 1000, 1500])
  })

  it('elige el período con más entregas, el más reciente si empatan', () => {
    const periodo = (desde: string, entregados: number) => ({ desde, hasta: desde, pedidos: 9, entregados })
    expect(mejorPeriodo([periodo('2026-12-01', 3), periodo('2026-12-02', 3), periodo('2026-12-03', 1)])?.desde).toBe('2026-12-02')
    expect(mejorPeriodo([periodo('2026-12-01', 0)])).toBeNull()
  })
})
