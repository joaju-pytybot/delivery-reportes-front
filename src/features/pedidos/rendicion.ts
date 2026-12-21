import type { Pedido } from './types'

/** CU-18: solo los entregados por un delivery tienen algo que rendir. */
export const puedeRendirse = (pedido: Pedido) => pedido.estado === 'ENTREGADO' && Boolean(pedido.repartidorId)
