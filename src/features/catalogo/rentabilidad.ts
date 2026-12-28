import type { ProductoGeneral, Rentabilidad, TipoMovimiento } from './types'

export const TIPO_MOVIMIENTO: Record<TipoMovimiento, string> = {
  COMPRA: 'Compra',
  INGRESO: 'Stock sumado',
  INICIAL: 'Inversión inicial',
  PERDIDA: 'Pérdida o rotura',
  CORRECCION: 'Corrección de carga',
}

/**
 * Cuánto de la inversión ya volvió. Se compara con los ingresos y no con la ganancia, que ya tiene el
 * costo descontado: así, al vender todo, lo que queda a favor es la ganancia total.
 */
export function recuperacion(
  { inversion, entregado }: Pick<Rentabilidad, 'inversion'> & { entregado: Pick<Rentabilidad['entregado'], 'ingresos'> },
  { precioProveedor }: Pick<ProductoGeneral, 'precioProveedor'>,
) {
  const falta = Math.max(inversion - entregado.ingresos, 0)
  return {
    recuperada: falta === 0,
    falta,
    aFavor: Math.max(entregado.ingresos - inversion, 0),
    // Hacia abajo: 100 % solo cuando está recuperada del todo.
    porcentaje: falta === 0 ? 100 : Math.floor((entregado.ingresos / inversion) * 100),
    /** Unidades que faltan vender al precio actual; null si se venden a 0. */
    unidadesQueFaltan: precioProveedor !== null && precioProveedor > 0 ? Math.ceil(falta / precioProveedor) : null,
  }
}
