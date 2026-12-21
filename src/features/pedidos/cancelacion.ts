import type { Pedido } from './types'

/** CU-25: el motivo de cancelación es obligatorio, de 1 a 500 caracteres (la API lo recorta). */
export const MAX_MOTIVO = 500

/** Los cancelados antes de CU-25 llegan con motivo vacío y sin quién canceló. */
export function textoMotivo(pedido: Pick<Pedido, 'motivoCancelacion'>) {
  return pedido.motivoCancelacion?.trim() || 'Sin motivo registrado'
}
