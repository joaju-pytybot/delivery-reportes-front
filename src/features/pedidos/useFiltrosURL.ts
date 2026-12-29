import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router'
import { ESTADOS_VISIBLES, type EstadoVisible, type PedidoFiltros } from './types'

const OBJECT_ID = /^[a-f0-9]{24}$/i
const FECHA = /^\d{4}-\d{2}-\d{2}$/

/** Filtros de pedidos sincronizados con la URL (se pueden compartir y sobreviven al recargar). */
export function useFiltrosURL(limite = 20) {
  const [params, setParams] = useSearchParams()

  const filtros = useMemo<PedidoFiltros>(() => {
    const estado = ESTADOS_VISIBLES.find((visible): visible is EstadoVisible => visible === params.get('estado'))
    const desde = params.get('desde')
    const hasta = params.get('hasta')
    const vendedorId = params.get('vendedorId')
    // "Sin asignar" o "En revisión" y un delivery elegido se contradicen: gana el estado.
    const repartidorId = estado === 'SIN_ASIGNAR' || estado === 'EN_REVISION' ? null : params.get('repartidorId')
    const zonaId = params.get('zonaId')
    const numero = Number(params.get('numero'))
    const rendido = params.get('rendido')
    const envioPagado = params.get('envioPagado')
    const pagina = Number(params.get('pagina'))
    return {
      estado,
      // En pantalla son dos estados; para la API, los no recibidos también son cancelados.
      noRecibido: estado === 'CANCELADO' ? false : undefined,
      numero: Number.isSafeInteger(numero) && numero >= 1 ? numero : undefined,
      zonaId: zonaId && OBJECT_ID.test(zonaId) ? zonaId : undefined,
      activos: params.get('activos') === 'true' || undefined,
      // La API ignora sinAsignar si viene un delivery: no mandar los dos.
      sinAsignar: (!repartidorId && estado !== 'ASIGNADO' && estado !== 'EN_REVISION' && params.get('sinAsignar') === 'true') || undefined,
      desde: desde && FECHA.test(desde) ? desde : undefined,
      hasta: hasta && FECHA.test(hasta) ? hasta : undefined,
      vendedorId: vendedorId && OBJECT_ID.test(vendedorId) ? vendedorId : undefined,
      repartidorId: repartidorId && OBJECT_ID.test(repartidorId) ? repartidorId : undefined,
      rendido: rendido === 'true' ? true : rendido === 'false' ? false : undefined,
      envioPagado: envioPagado === 'true' ? true : envioPagado === 'false' ? false : undefined,
      pagina: Number.isInteger(pagina) && pagina >= 1 && pagina <= 10_000 ? pagina : 1,
      limite,
    }
  }, [params, limite])

  const setFiltros = useCallback(
    (cambios: Partial<PedidoFiltros>) => {
      setParams(
        (previos) => {
          const next = new URLSearchParams(previos)
          for (const [key, value] of Object.entries(cambios)) {
            if (key === 'limite') continue
            if (value === undefined || value === '' || value === null) next.delete(key)
            else next.set(key, String(value))
          }
          // Cualquier cambio de filtro vuelve a la primera página.
          if (!('pagina' in cambios)) next.delete('pagina')
          if (next.get('pagina') === '1') next.delete('pagina')
          return next
        },
        { replace: true },
      )
    },
    [setParams],
  )

  const limpiar = useCallback(() => setParams(new URLSearchParams(), { replace: true }), [setParams])
  const activos = Boolean(
    filtros.estado || filtros.numero || filtros.zonaId || filtros.activos || filtros.sinAsignar || filtros.desde || filtros.hasta || filtros.vendedorId || filtros.repartidorId || filtros.rendido !== undefined || filtros.envioPagado !== undefined,
  )

  return { filtros, setFiltros, limpiar, activos }
}
