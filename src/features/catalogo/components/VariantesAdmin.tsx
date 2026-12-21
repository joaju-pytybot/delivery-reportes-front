import { useState } from 'react'
import { Badge, CardSection } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { cn } from '@/components/ui/cn'
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog'
import { Field, FormError, Input } from '@/components/ui/Field'
import { Icon } from '@/components/ui/Icon'
import { useToast } from '@/components/ui/useToast'
import { getErrorMessage } from '@/lib/api/client'
import { formatNumero } from '@/lib/format'
import { useAgregarVariante, useAjustarStock, useEditarVariante } from '../api'
import { mismoNombre, nombreVariante, stockSchema } from '../form'
import { MAX_STOCK, MAX_VARIANTES, VARIANTE_UNICA, type ProductoGeneral, type Variante } from '../types'

type Dialogo = { tipo: 'agregar' } | { tipo: 'renombrar'; variante: Variante } | { tipo: 'ajustar'; variante: Variante } | { tipo: 'archivar'; variante: Variante }

/**
 * CU-20 (ADMIN): variantes con su stock. El stock nunca se escribe: se suma o resta (ajuste atómico),
 * así dos cambios a la vez no se pisan ni lo dejan negativo.
 */
export function VariantesAdmin({ producto }: { producto: ProductoGeneral }) {
  const toast = useToast()
  const ajustar = useAjustarStock(producto._id)
  const editar = useEditarVariante(producto._id)
  const [dialogo, setDialogo] = useState<Dialogo | null>(null)
  const soloUnica = producto.variantes.length === 1 && producto.variantes[0].nombre === VARIANTE_UNICA

  function ajusteRapido(variante: Variante, ajuste: number) {
    ajustar.mutate({ varianteId: variante._id, ajuste }, { onError: (error) => toast.error(getErrorMessage(error)) })
  }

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
          const ocupada = (ajustar.isPending && ajustar.variables?.varianteId === variante._id) || (editar.isPending && editar.variables?.varianteId === variante._id)
          return (
            <li key={variante._id} className={cn('flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center', !variante.activo && 'opacity-70')}>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  {variante.nombre}
                  {!variante.activo && <Badge className="bg-apagado-50 text-apagado">Archivada</Badge>}
                  {variante.activo && variante.stock === 0 && <Badge className="bg-peligro-50 text-peligro">Agotada</Badge>}
                </p>
                <p className="tabular text-sm text-gris">
                  <span className="font-semibold text-tinta">{formatNumero(variante.stock)}</span> {variante.stock === 1 ? 'unidad' : 'unidades'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label={`Restar una unidad a ${variante.nombre}`}
                  disabled={ocupada || variante.stock === 0}
                  onClick={() => ajusteRapido(variante, -1)}
                >
                  <Icon name="minus" className="size-4" />
                </Button>
                <Button size="sm" variant="secondary" aria-label={`Sumar una unidad a ${variante.nombre}`} disabled={ocupada || variante.stock >= MAX_STOCK} onClick={() => ajusteRapido(variante, 1)}>
                  <Icon name="plus" className="size-4" />
                </Button>
                <Button size="sm" variant="ghost" aria-label={`Ajustar el stock de ${variante.nombre}`} disabled={ocupada} onClick={() => setDialogo({ tipo: 'ajustar', variante })}>
                  Ajustar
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
      {dialogo?.tipo === 'ajustar' && <AjustarStockDialog producto={producto} variante={dialogo.variante} onClose={() => setDialogo(null)} />}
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
  const [intentado, setIntentado] = useState(false)
  const errorDelNombre = errorNombre(producto, nombre)
  const stockParsed = stockSchema.safeParse(stock === '' ? Number.NaN : Number(stock))
  const errorDelStock = stockParsed.success ? null : stockParsed.error.issues[0].message

  function guardar() {
    setIntentado(true)
    if (errorDelNombre || !stockParsed.success) return
    agregar.mutate(
      { nombre: nombre.trim(), stock: stockParsed.data },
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
        <Field label="Stock inicial" error={intentado ? (errorDelStock ?? undefined) : undefined} className="max-w-40">
          {(a11y) => <Input {...a11y} type="number" inputMode="numeric" min={0} step={1} className="tabular text-right" value={stock} onChange={(event) => setStock(event.target.value)} />}
        </Field>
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

/** Suma o resta varias unidades de una vez (entra mercadería, se rompió algo…). */
function AjustarStockDialog({ producto, variante, onClose }: { producto: ProductoGeneral; variante: Variante; onClose: () => void }) {
  const toast = useToast()
  const ajustar = useAjustarStock(producto._id)
  const [unidades, setUnidades] = useState('')
  const cantidad = Number(unidades)
  const valida = unidades !== '' && Number.isInteger(cantidad) && cantidad > 0 && cantidad <= MAX_STOCK
  // El stock actual puede cambiar mientras el diálogo está abierto (otro admin, un pedido): se lee del producto.
  const actual = producto.variantes.find((item) => item._id === variante._id)?.stock ?? variante.stock

  function aplicar(signo: 1 | -1) {
    if (!valida) return
    ajustar.mutate(
      { varianteId: variante._id, ajuste: signo * cantidad },
      { onSuccess: () => {
          toast.success(`${signo > 0 ? 'Sumadas' : 'Restadas'} ${formatNumero(cantidad)} unidades a ${variante.nombre}.`)
          onClose()
        } },
    )
  }

  return (
    <Dialog
      open
      title={`Ajustar stock de ${variante.nombre}`}
      description={`Hay ${formatNumero(actual)} ${actual === 1 ? 'unidad' : 'unidades'}. Indicá cuántas entran o salen, no el total.`}
      onClose={() => !ajustar.isPending && onClose()}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={ajustar.isPending}>
            Volver
          </Button>
          <Button variant="danger" disabled={!valida || cantidad > actual} loading={ajustar.isPending && (ajustar.variables?.ajuste ?? 0) < 0} onClick={() => aplicar(-1)}>
            <Icon name="minus" className="size-4" /> Restar
          </Button>
          <Button disabled={!valida || actual + cantidad > MAX_STOCK} loading={ajustar.isPending && (ajustar.variables?.ajuste ?? 0) > 0} onClick={() => aplicar(1)}>
            <Icon name="plus" className="size-4" /> Sumar
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <FormError message={ajustar.error ? getErrorMessage(ajustar.error) : null} />
        <Field
          label="Unidades"
          hint={valida ? `Quedarían ${formatNumero(actual + cantidad)} si sumás${cantidad <= actual ? ` o ${formatNumero(actual - cantidad)} si restás` : ''}.` : undefined}
        >
          {(a11y) => <Input {...a11y} type="number" inputMode="numeric" min={1} step={1} className="tabular max-w-40 text-right" autoFocus value={unidades} onChange={(event) => setUnidades(event.target.value)} />}
        </Field>
        {valida && cantidad > actual && <p className="text-xs font-medium text-peligro">No podés restar más de las {formatNumero(actual)} que hay.</p>}
      </div>
    </Dialog>
  )
}
