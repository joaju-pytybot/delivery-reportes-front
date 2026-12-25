import { describe, expect, it } from 'vitest'
import { filenameDesdeHeader, nombreReporte, toReporteQuery } from './api'

describe('nombre del reporte', () => {
  it('usa el filename de Content-Disposition (formato real de la API)', () => {
    expect(filenameDesdeHeader('attachment; filename="reporte-2026-11-01_2026-11-30.pdf"', 'x.pdf')).toBe('reporte-2026-11-01_2026-11-30.pdf')
  })

  it('sin header usa el rango de fechas', () => {
    expect(filenameDesdeHeader(null, nombreReporte({ desde: '2026-11-01', hasta: '2026-11-30' }))).toBe('reporte-2026-11-01_2026-11-30.pdf')
  })

  it('el Excel usa la extensión .xlsx (CU-16)', () => {
    expect(nombreReporte({ desde: '2026-11-01', hasta: '2026-11-30' }, 'xlsx')).toBe('reporte-2026-11-01_2026-11-30.xlsx')
  })
})

describe('query del reporte (CU-05)', () => {
  it('envía los estados separados por comas, en el orden de la API, y formato solo para Excel', () => {
    expect(toReporteQuery({ desde: '2026-11-01', hasta: '2026-11-30', estados: ['cancelado', 'pendiente'] })).toEqual({
      desde: '2026-11-01',
      hasta: '2026-11-30',
      estados: 'pendiente,cancelado',
    })
    expect(toReporteQuery({ desde: '2026-11-01', hasta: '2026-11-30', zonaId: 'z1' }, 'xlsx')).toEqual({
      desde: '2026-11-01',
      hasta: '2026-11-30',
      zonaId: 'z1',
      formato: 'xlsx',
    })
  })

  it('nunca envía anio ni mes (la API los rechaza)', () => {
    const query = toReporteQuery({ desde: '2026-11-01', hasta: '2026-11-30', estados: [] })
    expect(query).not.toHaveProperty('anio')
    expect(query).not.toHaveProperty('mes')
    expect(query).not.toHaveProperty('estados')
  })
})
