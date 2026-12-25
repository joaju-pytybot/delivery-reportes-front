import { env } from '@/lib/env'
import { inicioMes, toISODate } from '@/lib/format'
import type { Agrupacion, PeriodoEstadisticas } from './api'

// Las fechas calendario se manejan a mediodía UTC: así ningún huso las corre de día.
const aFecha = (date: string) => new Date(`${date}T12:00:00Z`)
const aISO = (date: Date) => date.toISOString().slice(0, 10)

function sumarDias(date: string, dias: number) {
  const fecha = aFecha(date)
  fecha.setUTCDate(fecha.getUTCDate() + dias)
  return aISO(fecha)
}

/**
 * Rango que se muestra al entrar: el reciente, sin empezar antes de `inicio` (VITE_ESTADISTICAS_DESDE).
 * Un `inicio` futuro deja solo hoy.
 */
export function rangoPorDefecto(agrupar: Agrupacion, hoy: string = toISODate(), inicio: string = env.VITE_ESTADISTICAS_DESDE) {
  const { desde, hasta } = rangoReciente(agrupar, hoy)
  if (inicio <= desde) return { desde, hasta }
  return { desde: inicio < hasta ? inicio : hasta, hasta }
}

/** 30 días, 12 semanas o 12 meses, con el período en curso incluido. */
function rangoReciente(agrupar: Agrupacion, hoy: string) {
  if (agrupar === 'dia') return { desde: sumarDias(hoy, -29), hasta: hoy }
  if (agrupar === 'semana') {
    const desdeLunes = (aFecha(hoy).getUTCDay() + 6) % 7
    return { desde: sumarDias(hoy, -desdeLunes - 11 * 7), hasta: hoy }
  }
  const mes = aFecha(inicioMes(hoy))
  mes.setUTCMonth(mes.getUTCMonth() - 11)
  return { desde: aISO(mes), hasta: hoy }
}

const formato = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('es-PY', { timeZone: 'UTC', ...options })
// A mano: es-PY ignora el '2-digit' cuando la fecha va sin año ("2/11").
const diaMes = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`
const completa = formato({ day: '2-digit', month: '2-digit', year: 'numeric' })
const diaSemana = formato({ weekday: 'short' })
const mesCorto = formato({ month: 'short' })
const mesLargo = formato({ month: 'long' })

/** Para el eje: "22/12", o "dic 26" en meses. */
export function etiquetaCorta({ desde }: Pick<PeriodoEstadisticas, 'desde'>, agrupar: Agrupacion) {
  const fecha = aFecha(desde)
  return agrupar === 'mes' ? `${mesCorto.format(fecha).replace('.', '')} ${desde.slice(2, 4)}` : diaMes(desde)
}

/** Para la tabla y el detalle: "mar 22/12/2026", "21/12 al 27/12/2026" o "diciembre 2026". */
export function etiquetaLarga({ desde, hasta }: Pick<PeriodoEstadisticas, 'desde' | 'hasta'>, agrupar: Agrupacion) {
  const inicio = aFecha(desde)
  if (agrupar === 'mes') return `${mesLargo.format(inicio)} ${desde.slice(0, 4)}`
  if (agrupar === 'dia' || desde === hasta) return `${diaSemana.format(inicio).replace('.', '')} ${completa.format(inicio)}`
  return `${diaMes(desde)} al ${completa.format(aFecha(hasta))}`
}

/** Marcas del eje vertical: enteros redondos (1, 2, 5, 10…) desde 0 hasta cubrir el máximo, en 5 tramos o menos. */
export function marcasEje(maximo: number) {
  const tope = Math.max(maximo, 1)
  let paso = 1
  for (let base = 1; tope / paso > 5; base *= 10) {
    paso = [base, 2 * base, 5 * base].find((valor) => tope / valor <= 5) ?? 10 * base
  }
  return Array.from({ length: Math.ceil(tope / paso) + 1 }, (_, index) => index * paso)
}

/** El período con más entregas (el más reciente si empatan); null si no hubo ninguna. */
export function mejorPeriodo(datos: PeriodoEstadisticas[]) {
  return datos.reduce<PeriodoEstadisticas | null>(
    (mejor, periodo) => (periodo.entregados > 0 && periodo.entregados >= (mejor?.entregados ?? 0) ? periodo : mejor),
    null,
  )
}
