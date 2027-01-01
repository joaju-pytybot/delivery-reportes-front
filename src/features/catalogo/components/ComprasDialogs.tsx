import { useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Field, FormError, Input } from '@/components/ui/Field'
import { MoneyInput } from '@/components/ui/MoneyInput'
import { useToast } from '@/components/ui/useToast'
import { getErrorMessage } from '@/lib/api/client'
import { formatGs, formatNumero, inicioDiaISO, toISODate } from '@/lib/format'
import { useComprar, useCorregirCompra, useInversionInicial, useRestarStock } from '../api'
import { enConsignacion } from '../form'
import { TIPO_MOVIMIENTO } from '../rentabilidad'
import { MAX_STOCK, MAX_VARIANTES, VARIANTE_UNICA, type MotivoBaja, type Movimiento, type ProductoGeneral, type Rentabilidad, type Variante } from '../types'

const MAX_NOTA = 500
/** "Único" no le dice nada a nadie: sin variantes se nombra el producto. */
const nombreDe = (producto: ProductoGeneral, variante: Variante) => (variante.nombre === VARIANTE_UNICA ? producto.nombre : `${producto.nombre} ${variante.nombre}`)
const unidadesTexto = (cantidad: number) => `${formatNumero(cantidad)} ${cantidad === 1 ? 'unidad' : 'unidades'}`

const esEntero = (texto: string, max: number) => {
  const valor = Number(texto)
  return texto !== '' && Number.isInteger(valor) && valor > 0 && valor <= max
}
const costoValido = (costo: number) => Number.isInteger(costo) && costo >= 0 && costo <= 1_000_000_000

interface FormDialogProps {
  formId: string
  title: string
  description: ReactNode
  submitLabel: string
  tone?: 'primary' | 'danger'
  pending: boolean
  disabled: boolean
  error: unknown
  onSubmit: () => void
  onClose: () => void
  children: ReactNode
}

function FormDialog({ formId, title, description, submitLabel, tone, pending, disabled, error, onSubmit, onClose, children }: FormDialogProps) {
  return (
    <Dialog
      open
      title={title}
      description={description}
      onClose={() => !pending && onClose()}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Volver
          </Button>
          <Button type="submit" form={formId} variant={tone} disabled={disabled} loading={pending}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        noValidate
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          if (!disabled && !pending) onSubmit()
        }}
      >
        <FormError message={error ? getErrorMessage(error) : null} />
        {children}
      </form>
    </Dialog>
  )
}

interface UnidadesFieldProps {
  value: string
  onChange: (value: string) => void
  hint?: ReactNode
  error?: string
  label?: string
}

function UnidadesField({ value, onChange, hint, error, label = 'Unidades' }: UnidadesFieldProps) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(a11y) => <Input {...a11y} type="number" inputMode="numeric" min={1} step={1} className="tabular text-right" value={value} onChange={(event) => onChange(event.target.value)} />}
    </Field>
  )
}

function CostoField({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return (
    <Field label="Costo por unidad" hint="Lo que pagó la empresa.">
      {(a11y) => <MoneyInput {...a11y} value={value} onChange={onChange} />}
    </Field>
  )
}

function NotaField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <Field label="Nota" optional>
      {(a11y) => <Input {...a11y} value={value} maxLength={MAX_NOTA} autoComplete="off" onChange={(event) => onChange(event.target.value)} />}
    </Field>
  )
}

function Total({ children }: { children: ReactNode }) {
  return <p className="tabular rounded-xl bg-crema/60 px-3 py-2 text-sm text-gris">{children}</p>
}

/** CU-27: entra mercadería. Suma al stock de la variante y a la inversión del producto; en consignación (CU-32), solo al stock. */
export function ComprarDialog({ producto, variante, onClose }: { producto: ProductoGeneral; variante: Variante; onClose: () => void }) {
  const toast = useToast()
  const comprar = useComprar(producto._id, variante._id)
  const consignacion = enConsignacion(producto)
  const hoy = toISODate()
  const [unidades, setUnidades] = useState('')
  const [costo, setCosto] = useState(producto.precioCompra ?? Number.NaN)
  const [fecha, setFecha] = useState(hoy)
  const [nota, setNota] = useState('')
  const cantidad = Number(unidades)
  const cantidadLista = esEntero(unidades, MAX_STOCK)
  const errorFecha = !fecha ? 'Elegí una fecha' : fecha > hoy ? 'No puede ser una fecha futura' : undefined
  const lista = cantidadLista && (consignacion || costoValido(costo))

  return (
    <FormDialog
      formId="registrar-compra"
      title={`${consignacion ? 'Sumar stock' : 'Registrar compra'} de ${nombreDe(producto, variante)}`}
      description={consignacion ? 'Son unidades del proveedor que entran al depósito de la empresa para venderse.' : 'Las unidades se suman al stock y lo pagado, a la inversión.'}
      submitLabel={consignacion ? 'Sumar stock' : 'Registrar compra'}
      pending={comprar.isPending}
      disabled={!lista || Boolean(errorFecha)}
      error={comprar.error}
      onClose={onClose}
      onSubmit={() =>
        comprar.mutate(
          // De hoy: sin fecha, y el servidor pone la hora exacta.
          { unidades: cantidad, ...(consignacion ? {} : { costoUnitario: costo }), ...(fecha !== hoy ? { fecha: inicioDiaISO(fecha) } : {}), ...(nota.trim() ? { nota: nota.trim() } : {}) },
          {
            onSuccess: () => {
              toast.success(`${consignacion ? 'Stock sumado' : 'Compra registrada'}: ${unidadesTexto(cantidad)} de ${nombreDe(producto, variante)}.`)
              onClose()
            },
          },
        )
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <UnidadesField value={unidades} onChange={setUnidades} />
        {!consignacion && <CostoField value={costo} onChange={setCosto} />}
      </div>
      <Field label={consignacion ? 'Fecha' : 'Fecha de la compra'} error={errorFecha}>
        {(a11y) => <Input {...a11y} type="date" max={hoy} value={fecha} onChange={(event) => setFecha(event.target.value)} />}
      </Field>
      <NotaField value={nota} onChange={setNota} />
      {lista && !consignacion && (
        <Total>
          Suma <strong className="text-tinta">{formatGs(cantidad * costo)}</strong> a la inversión.
          {typeof producto.precioCompra === 'number' && costo !== producto.precioCompra && ' El precio de compra pasa a ser el promedio con lo que queda en stock.'}
        </Total>
      )}
    </FormDialog>
  )
}

const hintsConsignacion: Record<MotivoBaja, string> = {
  PERDIDA: 'Se rompió, se perdió o se retiró del depósito.',
  CORRECCION: 'Se cargaron unidades de más.',
}

const motivos: Array<{ value: MotivoBaja; hint: string }> = [
  { value: 'PERDIDA', hint: 'Se rompió, se perdió o se regaló. La plata ya se gastó: la inversión no cambia.' },
  { value: 'CORRECCION', hint: 'Se cargaron unidades de más. Se descuentan también de la inversión.' },
]

/** CU-20: salen unidades sin venderse; el motivo decide si la inversión cambia. */
export function RestarDialog({ producto, variante, onClose }: { producto: ProductoGeneral; variante: Variante; onClose: () => void }) {
  const toast = useToast()
  const restar = useRestarStock(producto._id, variante._id)
  const [unidades, setUnidades] = useState('')
  const [motivo, setMotivo] = useState<MotivoBaja | null>(null)
  const [nota, setNota] = useState('')
  const cantidad = Number(unidades)
  // El stock puede cambiar con el diálogo abierto (otro admin, un pedido): se lee del producto.
  const actual = producto.variantes.find((item) => item._id === variante._id)?.stock ?? variante.stock
  const entera = esEntero(unidades, MAX_STOCK)
  const deMas = entera && cantidad > actual

  return (
    <FormDialog
      formId="restar-stock"
      title={`Restar stock de ${nombreDe(producto, variante)}`}
      description={`Hay ${unidadesTexto(actual)}. Lo vendido se descuenta solo con los pedidos.`}
      submitLabel="Restar"
      tone="danger"
      pending={restar.isPending}
      disabled={!entera || deMas || !motivo}
      error={restar.error}
      onClose={onClose}
      onSubmit={() =>
        motivo &&
        restar.mutate(
          { unidades: cantidad, motivo, ...(nota.trim() ? { nota: nota.trim() } : {}) },
          {
            onSuccess: () => {
              toast.success(`${cantidad === 1 ? 'Restada' : 'Restadas'} ${unidadesTexto(cantidad)} de ${nombreDe(producto, variante)}.`)
              onClose()
            },
          },
        )
      }
    >
      <UnidadesField
        value={unidades}
        onChange={setUnidades}
        error={deMas ? `No podés restar más de las ${formatNumero(actual)} que hay.` : undefined}
        hint={entera ? `Quedarían ${formatNumero(actual - cantidad)}.` : undefined}
      />
      <div role="radiogroup" aria-label="Motivo" className="grid gap-2">
        {motivos.map(({ value, hint }) => (
          <label key={value} className="flex cursor-pointer items-start gap-3 rounded-xl border border-linea p-3 has-checked:border-azul has-checked:bg-celeste-50">
            <input type="radio" name="motivo-baja" className="mt-0.5 size-4 accent-azul" checked={motivo === value} onChange={() => setMotivo(value)} />
            <span>
              <span className="block text-sm font-semibold">{TIPO_MOVIMIENTO[value]}</span>
              <span className="block text-xs text-gris">{enConsignacion(producto) ? hintsConsignacion[value] : hint}</span>
            </span>
          </label>
        ))}
      </div>
      <NotaField value={nota} onChange={setNota} />
    </FormDialog>
  )
}

/** CU-27: productos de antes de este registro. Se declara una vez todo lo comprado; no mueve el stock. */
export function InversionInicialDialog({ producto, sugerido, onClose }: { producto: ProductoGeneral; sugerido: Rentabilidad['inicialSugerido']; onClose: () => void }) {
  const toast = useToast()
  const cargar = useInversionInicial(producto._id)
  const [unidades, setUnidades] = useState(sugerido?.unidades ? String(sugerido.unidades) : '')
  const [costo, setCosto] = useState(sugerido?.costoUnitario ?? Number.NaN)
  const lista = esEntero(unidades, MAX_STOCK * MAX_VARIANTES) && costoValido(costo)

  return (
    <FormDialog
      formId="inversion-inicial"
      title="Cargar inversión inicial"
      description="Este producto es anterior al registro de compras. Indicá una sola vez todo lo que se compró hasta hoy, incluido lo ya vendido. El stock no cambia."
      submitLabel="Guardar inversión"
      pending={cargar.isPending}
      disabled={!lista}
      error={cargar.error}
      onClose={onClose}
      onSubmit={() =>
        cargar.mutate(
          { unidades: Number(unidades), costoUnitario: costo },
          {
            onSuccess: () => {
              toast.success('Inversión inicial guardada.')
              onClose()
            },
          },
        )
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <UnidadesField label="Unidades compradas" value={unidades} onChange={setUnidades} hint={sugerido ? `En stock y en pedidos hay ${formatNumero(sugerido.unidades)}.` : undefined} />
        <CostoField value={costo} onChange={setCosto} />
      </div>
      {lista && (
        <Total>
          Inversión: <strong className="text-tinta">{formatGs(Number(unidades) * costo)}</strong>
        </Total>
      )}
    </FormDialog>
  )
}

/** Corrige lo que se cargó mal. Las unidades solo en la inversión inicial: las de una compra ya movieron el stock. */
export function CorregirCompraDialog({ producto, movimiento, onClose }: { producto: ProductoGeneral; movimiento: Movimiento; onClose: () => void }) {
  const toast = useToast()
  const corregir = useCorregirCompra(producto._id, movimiento._id)
  const inicial = movimiento.tipo === 'INICIAL'
  const [unidades, setUnidades] = useState(String(movimiento.unidades))
  const [costo, setCosto] = useState(movimiento.costoUnitario)
  const cantidad = Number(unidades)
  const lista = costoValido(costo) && esEntero(unidades, MAX_STOCK * MAX_VARIANTES)
  const cambios = {
    ...(costo !== movimiento.costoUnitario ? { costoUnitario: costo } : {}),
    ...(inicial && cantidad !== movimiento.unidades ? { unidades: cantidad } : {}),
  }

  return (
    <FormDialog
      formId="corregir-compra"
      title={inicial ? 'Corregir inversión inicial' : 'Corregir compra'}
      description={
        inicial
          ? 'Los pedidos ya cargados conservan el costo con el que se vendieron.'
          : `${unidadesTexto(movimiento.unidades)} de ${movimiento.varianteNombre && movimiento.varianteNombre !== VARIANTE_UNICA ? movimiento.varianteNombre : producto.nombre}. Los pedidos ya cargados conservan el costo con el que se vendieron. Si sobran unidades, restalas del stock como corrección.`
      }
      submitLabel="Guardar"
      pending={corregir.isPending}
      disabled={!lista || Object.keys(cambios).length === 0}
      error={corregir.error}
      onClose={onClose}
      onSubmit={() =>
        corregir.mutate(cambios, {
          onSuccess: () => {
            toast.success('Compra corregida.')
            onClose()
          },
        })
      }
    >
      {inicial && <UnidadesField label="Unidades compradas" value={unidades} onChange={setUnidades} />}
      <CostoField value={costo} onChange={setCosto} />
      {lista && (
        <Total>
          Inversión: <strong className="text-tinta">{formatGs(cantidad * costo)}</strong>
        </Total>
      )}
    </FormDialog>
  )
}
