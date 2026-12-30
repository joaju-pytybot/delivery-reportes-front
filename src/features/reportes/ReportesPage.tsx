import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Card, PageHeader } from '@/components/ui/Card'
import { Combobox } from '@/components/ui/Combobox'
import { Checkbox, Field, FormError, Input, Select } from '@/components/ui/Field'
import { Icon } from '@/components/ui/Icon'
import { useToast } from '@/components/ui/useToast'
import { useUsuario } from '@/features/auth/useAuth'
import { useUsuariosPorRol } from '@/features/usuarios/api'
import type { Rol } from '@/features/usuarios/types'
import { ApiError, getErrorMessage } from '@/lib/api/client'
import { useZonasActivas } from '@/features/zonas/api'
import { inicioMes, toISODate } from '@/lib/format'
import {
  descargarReporte,
  ESTADOS_REPORTE,
  ESTADOS_REPORTE_POR_DEFECTO,
  estadoReporteLabels,
  type EstadoReporte,
  type FormatoReporte,
  type ReporteQuery,
} from './api'

/** El proveedor no tiene reportes: ve lo suyo en Mis ventas. */
const descripcionPorRol: Partial<Record<Rol, string>> = {
  VENDEDOR: 'Tus pedidos del período, con el delivery descontado: lo que tenés que rendir, con costo y ganancia.',
  REPARTIDOR: 'Tus pedidos del período.',
  ADMIN: 'Pedidos del período. Podés filtrar por estado, zona, vendedor o delivery.',
}

/** CU-05/16: reporte en PDF o Excel por rango de fechas (hora de Paraguay), estados y zona. */
export function ReportesPage() {
  const usuario = useUsuario()
  const toast = useToast()
  const hoy = toISODate()
  const [desde, setDesde] = useState(inicioMes(hoy))
  const [hasta, setHasta] = useState(hoy)
  const [estados, setEstados] = useState<EstadoReporte[]>([...ESTADOS_REPORTE_POR_DEFECTO])
  const [zonaId, setZonaId] = useState('')
  const [vendedorId, setVendedorId] = useState('')
  const [repartidorId, setRepartidorId] = useState('')
  const esAdmin = usuario.rol === 'ADMIN'
  const zonas = useZonasActivas()
  const vendedores = useUsuariosPorRol('VENDEDOR', esAdmin)
  const repartidores = useUsuariosPorRol('REPARTIDOR', esAdmin)

  const descarga = useMutation({
    mutationFn: ({ query, formato }: { query: ReporteQuery; formato: FormatoReporte }) => descargarReporte(query, formato),
    onSuccess: (filename) => toast.success(`Descargado ${filename}`),
  })
  const descargando = descarga.isPending ? descarga.variables.formato : null

  const errorRango = !desde || !hasta ? 'Elegí las dos fechas.' : desde > hasta ? '"Desde" no puede ser posterior a "Hasta".' : null
  const errorEstados = estados.length ? null : 'Elegí al menos un estado.'
  const valido = !errorRango && !errorEstados

  function toggleEstado(estado: EstadoReporte) {
    setEstados((actuales) => (actuales.includes(estado) ? actuales.filter((item) => item !== estado) : [...actuales, estado]))
  }

  function descargar(formato: FormatoReporte) {
    if (!valido) return
    descarga.mutate({
      formato,
      query: {
        desde,
        hasta,
        estados,
        ...(zonaId ? { zonaId } : {}),
        ...(esAdmin && vendedorId ? { vendedorId } : {}),
        ...(esAdmin && repartidorId ? { repartidorId } : {}),
      },
    })
  }

  const error = descarga.error
  const mensajeError = !error
    ? null
    : error instanceof ApiError && error.status === 413
      ? 'El reporte es demasiado grande (más de 5000 pedidos). Acortá el rango de fechas o filtrá por zona, vendedor o delivery.'
      : getErrorMessage(error)

  return (
    <>
      <PageHeader title="Reportes" description={descripcionPorRol[usuario.rol]} />
      <Card className="max-w-xl space-y-5 p-5 sm:p-6">
        <FormError message={mensajeError} />
        <form
          className="space-y-5"
          onSubmit={(event) => {
            event.preventDefault()
            descargar('pdf')
          }}
        >
          <div className="grid grid-cols-2 gap-4">
            <Field label="Desde" error={desde > hasta ? errorRango ?? undefined : undefined}>
              {(a11y) => <Input {...a11y} type="date" required value={desde} max={hasta || undefined} onChange={(event) => setDesde(event.target.value)} />}
            </Field>
            <Field label="Hasta">
              {(a11y) => <Input {...a11y} type="date" required value={hasta} min={desde || undefined} onChange={(event) => setHasta(event.target.value)} />}
            </Field>
            <Field label="Zona" optional className="col-span-2">
              {(a11y) => (
                <Select {...a11y} value={zonaId} onChange={(event) => setZonaId(event.target.value)}>
                  <option value="">Todas</option>
                  {zonas.data?.map((zona) => (
                    <option key={zona._id} value={zona._id}>
                      {zona.nombre}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            {esAdmin && (
              <>
                <Field
                  label="Vendedor"
                  optional
                  className="col-span-2 sm:col-span-1"
                  error={vendedores.isError ? 'No pudimos cargar los vendedores. Recargá la página.' : undefined}
                >
                  {(a11y) => (
                    <Combobox
                      a11y={a11y}
                      etiquetaLista="Vendedores"
                      opcionVacia="Todos"
                      opciones={(vendedores.data ?? []).map((item) => ({ value: item._id, label: item.nombre, detalle: item.correo }))}
                      value={vendedorId}
                      onChange={setVendedorId}
                      cargando={vendedores.isPending}
                    />
                  )}
                </Field>
                <Field label="Delivery" optional className="col-span-2 sm:col-span-1">
                  {(a11y) => (
                    <Select {...a11y} value={repartidorId} onChange={(event) => setRepartidorId(event.target.value)}>
                      <option value="">Todos</option>
                      {repartidores.data?.map((item) => (
                        <option key={item._id} value={item._id}>
                          {item.nombre}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
              </>
            )}
          </div>

          <fieldset className="space-y-1">
            <legend className="text-sm font-semibold text-tinta">Estados</legend>
            <div className="grid sm:grid-cols-2 sm:gap-x-4">
              {ESTADOS_REPORTE.map((estado) => (
                <Checkbox key={estado} label={estadoReporteLabels[estado]} checked={estados.includes(estado)} onChange={() => toggleEstado(estado)} />
              ))}
            </div>
            {errorEstados && <p className="text-xs font-medium text-peligro">{errorEstados}</p>}
          </fieldset>
          {!desde || !hasta ? <p className="text-xs font-medium text-peligro">{errorRango}</p> : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <Button type="submit" size="lg" block loading={descargando === 'pdf'} disabled={!valido || descargando === 'xlsx'}>
              <Icon name="download" /> Descargar PDF
            </Button>
            <Button size="lg" block variant="secondary" loading={descargando === 'xlsx'} disabled={!valido || descargando === 'pdf'} onClick={() => descargar('xlsx')}>
              <Icon name="download" /> Descargar Excel
            </Button>
          </div>
        </form>
        <ul className="space-y-1.5 border-t border-linea pt-4 text-xs text-gris">
          <li>• Entregados y cerrados se filtran por la fecha de entrega; cancelados, por la fecha de cancelación; pendientes, por la fecha del pedido.</li>
          <li>• Los totales suman solo entregados y cerrados. Pendientes y cancelados van en tablas aparte (en el Excel, en sus propias hojas).</li>
          <li>• El cliente paga la venta más el delivery. "A rendir" es lo que cobró el delivery menos su tarifa. Los pedidos cargados con el envío incluido en el precio conservan esa cuenta.</li>
          <li>• Si el cliente le pagó directo al vendedor, el delivery no cobró nada y "A rendir" queda en negativo por el costo del delivery.</li>
          <li>• El Excel trae las mismas columnas, con los importes como números para sumar u ordenar.</li>
          <li>• Si no hay pedidos en el período, se descarga igual con los totales en 0.</li>
        </ul>
      </Card>
    </>
  )
}
