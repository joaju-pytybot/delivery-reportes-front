import { useState } from 'react'
import { Badge, CardSection } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { cn } from '@/components/ui/cn'
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog'
import { Field, FormError, Input } from '@/components/ui/Field'
import { Icon } from '@/components/ui/Icon'
import { MoneyInput } from '@/components/ui/MoneyInput'
import { useToast } from '@/components/ui/useToast'
import { getErrorMessage } from '@/lib/api/client'
import { formatGs, formatNumero } from '@/lib/format'
import { useAgregarVariante, useEditarVariante, useRentabilidad } from '../api'
import { enConsignacion, mismoNombre, nombreVariante, stockSchema } from '../form'
import { MAX_VARIANTES, VARIANTE_UNICA, type ProductoGeneral, type Variante } from '../types'
import { FotoVarianteAdmin } from './FotoVariante'
import { ComprarDialog, InversionInicialDialog, RestarDialog } from './ComprasDialogs'

type Dialogo = { tipo: 'agregar' } | { tipo: 'renombrar'; variante: Variante } | { tipo: 'comprar' | 'restar'; variante: Variante } | { tipo: 'archivar'; variante: Variante }

/**
 * CU-20 (ADMIN, o el proveedor en los suyos, CU-32): variantes con su stock. El stock nunca se escribe: sube con una compra y baja con un
 * motivo (CU-27), así dos cambios a la vez no se pisan ni lo dejan negativo y la inversión queda al día.
 */
export function VariantesAdmin({ producto }: { producto: ProductoGeneral }) {
  const toast = useToast()
  const consignacion = enConsignacion(producto)
  // En consignación no hay inversión que declarar (y al proveedor la API no se la da).
  const rentabilidad = useRentabilidad(producto._id, !consignacion)
  // Sin la inversión inicial la API no acepta movimientos: se pide antes.
  const inicialPendiente = rentabilidad.data?.inicialPendiente ?? false
  const editar = useEditarVariante(producto._id)
  const [dialogo, setDialogo] = useState<Dialogo | null>(null)
  const soloUnica = producto.variantes.length === 1 && producto.variantes[0].nombre === VARIANTE_UNICA

  function reactivar(variante: Variante) {
    editar.mutate(
      { varianteId: variante._id, activo: true },
      { onSuccess: () => toast.success(`${variante.nombre} volvió a estar a la venta.`), onError: (error) => toast.error(getErrorMessage(error)) },
    )
  }

  return (
    <CardSection
      title={soloUnica ? 'Stock' : 'Variantes y stock'}
      action={
        <Button size="sm" variant="secondary" disabled={producto.variantes.length >= MAX_VARIANTES} onClick={() => setDialogo({ tipo: 'agregar' })}>
          <Icon name="plus" className="size-4" /> Agregar variante
        </Button>
      }
    >
      <ul className="divide-y divide-linea">
        {producto.variantes.map((variante) => {
          const ocupada = editar.isPending && editar.variables?.varianteId === variante._id
          return (
            <li key={variante._id} className={cn('flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center', !variante.activo && 'opacity-70')}>
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <FotoVarianteAdmin producto={producto} variante={variante} />
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">
                    {variante.nombre}
                    {!variante.activo && <Badge className="bg-apagado-50 text-apagado">Archivada</Badge>}
                    {variante.activo && variante.stock === 0 && <Badge className="bg-peligro-50 text-peligro">Agotada</Badge>}
                  </p>
                  <p className="tabular text-sm text-gris">
                    <span className="font-semibold text-tinta">{formatNumero(variante.stock)}</span> {variante.stock === 1 ? 'unidad' : 'unidades'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button size="sm" variant="secondary" aria-label={`${consignacion ? 'Sumar stock' : 'Registrar compra'} de ${variante.nombre}`} disabled={ocupada} onClick={() => setDialogo({ tipo: 'comprar', variante })}>
                  <Icon name="plus" className="size-4" /> {consignacion ? 'Sumar' : 'Comprar'}
                </Button>
                <Button size="sm" variant="secondary" aria-label={`Restar stock de ${variante.nombre}`} disabled={ocupada || variante.stock === 0} onClick={() => setDialogo({ tipo: 'restar', variante })}>
                  <Icon name="minus" className="size-4" /> Restar
                </Button>
                <Button size="sm" variant="ghost" aria-label={`Renombrar ${variante.nombre}`} disabled={ocupada} onClick={() => setDialogo({ tipo: 'renombrar', variante })}>
                  <Icon name="edit" className="size-4" />
                </Button>
                {variante.activo ? (
                  <Button size="sm" variant="ghost" aria-label={`Archivar ${variante.nombre}`} disabled={ocupada} onClick={() => setDialogo({ tipo: 'archivar', variante })}>
                    Archivar
                  </Button>
                ) : (
                  <Button size="sm" variant="ghost" aria-label={`Reactivar ${variante.nombre}`} loading={ocupada && editar.isPending} onClick={() => reactivar(variante)}>
                    Reactivar
                  </Button>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      {soloUnica && <p className="mt-4 text-xs text-gris">Si el producto tiene talles o colores, agregá cada uno como variante y archivá "{VARIANTE_UNICA}".</p>}

      {dialogo?.tipo === 'agregar' && <AgregarVarianteDialog producto={producto} onClose={() => setDialogo(null)} />}
      {dialogo?.tipo === 'renombrar' && <RenombrarVarianteDialog producto={producto} variante={dialogo.variante} onClose={() => setDialogo(null)} />}
      {(dialogo?.tipo === 'comprar' || dialogo?.tipo === 'restar') &&
        (inicialPendiente ? (
          <InversionInicialDialog producto={producto} sugerido={rentabilidad.data?.inicialSugerido} onClose={() => setDialogo(null)} />
        ) : dialogo.tipo === 'comprar' ? (
          <ComprarDialog producto={producto} variante={dialogo.variante} onClose={() => setDialogo(null)} />
        ) : (
          <RestarDialog producto={producto} variante={dialogo.variante} onClose={() => setDialogo(null)} />
        ))}
      {dialogo?.tipo === 'archivar' && (
        <ConfirmDialog
          open
          title={`¿Archivar ${dialogo.variante.nombre}?`}
          description="Los vendedores dejan de verla y su stock no suma al total. Los pedidos ya cargados no cambian. La podés reactivar cuando quieras."
          confirmLabel="Archivar variante"
          tone="danger"
          loading={editar.isPending}
          onClose={() => !editar.isPending && setDialogo(null)}
          onConfirm={() =>
            editar.mutate(
              { varianteId: dialogo.variante._id, activo: false },
              {
                onSuccess: () => toast.success(`${dialogo.variante.nombre} quedó archivada.`),
                onError: (error) => toast.error(getErrorMessage(error)),
                onSettled: () => setDialogo(null),
              },
            )
          }
        />
      )}
    </CardSection>
  )
}

function errorNombre(producto: ProductoGeneral, nombre: string, propia?: Variante) {
  const parsed = nombreVariante.safeParse(nombre)
  if (!parsed.success) return parsed.error.issues[0].message
  if (producto.variantes.some((variante) => variante._id !== propia?._id && mismoNombre(variante.nombre, nombre))) return 'Ya hay una variante con ese nombre'
  return null
}

function AgregarVarianteDialog({ producto, onClose }: { producto: ProductoGeneral; onClose: () => void }) {
  const toast = useToast()
  const agregar = useAgregarVariante(producto._id)
  const [nombre, setNombre] = useState('')
  const [stock, setStock] = useState('0')
  const [costo, setCosto] = useState(producto.precioCompra ?? Number.NaN)
  const [intentado, setIntentado] = useState(false)
  const errorDelNombre = errorNombre(producto, nombre)
  const stockParsed = stockSchema.safeParse(stock === '' ? Number.NaN : Number(stock))
  const errorDelStock = stockParsed.success ? null : stockParsed.error.issues[0].message
  // El stock inicial es una compra más: hace falta saber cuánto costó. En consignación, no.
  const conStock = !enConsignacion(producto) && stockParsed.success && stockParsed.data > 0
  const errorDelCosto = conStock && !Number.isFinite(costo) ? 'Ingresá cuánto costó' : null

  function guardar() {
    setIntentado(true)
    if (errorDelNombre || !stockParsed.success || errorDelCosto) return
    agregar.mutate(
      { nombre: nombre.trim(), stock: stockParsed.data, ...(conStock ? { costoUnitario: costo } : {}) },
      { onSuccess: () => {
          toast.success(`Variante ${nombre.trim()} agregada.`)
          onClose()
        } },
    )
  }

  return (
    <Dialog
      open
      title="Agregar variante"
      description={`A ${producto.nombre}. Ej.: un talle, un color o una combinación ("Rojo / M").`}
      onClose={() => !agregar.isPending && onClose()}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={agregar.isPending}>
            Volver
          </Button>
          <Button type="submit" form="agregar-variante" loading={agregar.isPending}>
            Agregar
          </Button>
        </>
      }
    >
      <form
        id="agregar-variante"
        noValidate
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          guardar()
        }}
      >
        <FormError message={agregar.error ? getErrorMessage(agregar.error) : null} />
        <Field label="Nombre" error={intentado ? (errorDelNombre ?? undefined) : undefined}>
          {(a11y) => <Input {...a11y} value={nombre} maxLength={80} autoComplete="off" autoFocus onChange={(event) => setNombre(event.target.value)} />}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Stock inicial" error={intentado ? (errorDelStock ?? undefined) : undefined}>
            {(a11y) => <Input {...a11y} type="number" inputMode="numeric" min={0} step={1} className="tabular text-right" value={stock} onChange={(event) => setStock(event.target.value)} />}
          </Field>
          {conStock && (
            <Field
              label="Costo por unidad"
              error={intentado ? (errorDelCosto ?? undefined) : undefined}
              hint={Number.isFinite(costo) ? `Suma ${formatGs(stockParsed.data * costo)} a la inversión.` : 'Lo que pagó la empresa.'}
            >
              {(a11y) => <MoneyInput {...a11y} value={costo} onChange={setCosto} />}
            </Field>
          )}
        </div>
      </form>
    </Dialog>
  )
}

function RenombrarVarianteDialog({ producto, variante, onClose }: { producto: ProductoGeneral; variante: Variante; onClose: () => void }) {
  const toast = useToast()
  const editar = useEditarVariante(producto._id)
  const [nombre, setNombre] = useState(variante.nombre)
  const [intentado, setIntentado] = useState(false)
  const error = errorNombre(producto, nombre, variante)

  function guardar() {
    setIntentado(true)
    if (error) return
    if (nombre.trim() === variante.nombre) return onClose()
    editar.mutate({ varianteId: variante._id, nombre: nombre.trim() }, { onSuccess: () => {
          toast.success('Variante renombrada.')
          onClose()
        } })
  }

  return (
    <Dialog
      open
      title={`Renombrar ${variante.nombre}`}
      description="Los pedidos ya cargados conservan el nombre con el que se vendieron."
      onClose={() => !editar.isPending && onClose()}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={editar.isPending}>
            Volver
          </Button>
          <Button type="submit" form="renombrar-variante" loading={editar.isPending}>
            Guardar
          </Button>
        </>
      }
    >
      <form
        id="renombrar-variante"
        noValidate
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          guardar()
        }}
      >
        <FormError message={editar.error ? getErrorMessage(editar.error) : null} />
        <Field label="Nombre" error={intentado ? (error ?? undefined) : undefined}>
          {(a11y) => <Input {...a11y} value={nombre} maxLength={80} autoComplete="off" autoFocus onChange={(event) => setNombre(event.target.value)} />}
        </Field>
      </form>
    </Dialog>
  )
}
