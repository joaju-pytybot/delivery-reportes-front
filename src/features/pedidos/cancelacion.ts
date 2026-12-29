import type { Pedido } from './types'

/** CU-25: el motivo de cancelación es obligatorio, de 1 a 500 caracteres (la API lo recorta). */
export const MAX_MOTIVO = 500

/** Motivos habituales, para no escribirlos; la API recibe el texto tal cual. "Otro" lo agrega el selector. */
export const MOTIVOS_CANCELACION = [
  'El cliente no quiere aceptar el pedido',
  'El cliente no se encuentra en la ubicación',
  'El cliente no responde',
  'El pedido tiene datos incorrectos',
]

export const esMotivoPredefinido = (motivo: string) => MOTIVOS_CANCELACION.includes(motivo)

/** Los cancelados antes de CU-25 llegan con motivo vacío y sin quién canceló. */
export function textoMotivo(pedido: Pick<Pedido, 'motivoCancelacion'>) {
  return pedido.motivoCancelacion?.trim() || 'Sin motivo registrado'
}
