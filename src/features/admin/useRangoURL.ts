import { useSearchParams } from 'react-router'

const FECHA = /^\d{4}-\d{2}-\d{2}$/

/** Fechas "desde" y "hasta" guardadas en la URL. Con un rango al revés, `rango` queda vacío. */
export function useRangoURL() {
  const [params, setParams] = useSearchParams()
  const fecha = (clave: 'desde' | 'hasta') => {
    const valor = params.get(clave)
    return valor && FECHA.test(valor) ? valor : undefined
  }
  const desde = fecha('desde')
  const hasta = fecha('hasta')
  const invalido = Boolean(desde && hasta && desde > hasta)

  function filtrar(clave: 'desde' | 'hasta', valor: string) {
    setParams(
      (actuales) => {
        const nuevos = new URLSearchParams(actuales)
        nuevos.delete('pagina')
        if (valor) nuevos.set(clave, valor)
        else nuevos.delete(clave)
        return nuevos
      },
      { replace: true },
    )
  }

  return { desde, hasta, invalido, rango: invalido ? {} : { desde, hasta }, filtrar, limpiar: () => setParams({}, { replace: true }) }
}
