import { zodResolver } from '@hookform/resolvers/zod'
import { useState, type ReactNode } from 'react'
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form'
import { Button } from '@/components/ui/Button'
import { Field, FormError, Input, Textarea } from '@/components/ui/Field'
import { Icon } from '@/components/ui/Icon'
import { MoneyInput } from '@/components/ui/MoneyInput'
import { ApiError } from '@/lib/api/client'
import { applyApiErrors } from '@/lib/api/errors'
import { formatGs } from '@/lib/format'
import {
  CAMPOS_PRODUCTO_GENERAL,
  enConsignacion,
  gananciaVendedor,
  margenEmpresa,
  productoGeneralDefaults,
  productoGeneralSchema,
  productoPropioSchema,
  type ProductoGeneralValues,
} from '../form'
import { MAX_VARIANTES, type ProductoGeneral } from '../types'

interface Props {
  /** Al editar: solo datos y precios (variantes y stock se manejan aparte, CU-20). */
  producto?: ProductoGeneral
  /** Con compras registradas, el precio de compra sale de ellas (CU-27). */
  precioCompraFijo?: boolean
  /** Lo carga un proveedor (CU-32): pone su precio, no el precio a vendedores. */
  propio?: boolean
  formId: string
  onSubmit: (values: ProductoGeneralValues) => Promise<unknown>
  /** Botones; en un diálogo van en el footer usando `form={formId}`. */
  footer?: (state: { isSubmitting: boolean }) => ReactNode
}

const precioCampos = [
  { name: 'precioCompra', label: 'Precio de compra', hint: 'Lo que le cuesta a la empresa. Solo lo ven los administradores.' },
  { name: 'precioProveedor', label: 'Precio a vendedores', hint: 'Lo que paga el vendedor por unidad: su costo.' },
  { name: 'precioSugerido', label: 'Precio sugerido', hint: 'Referencia de venta al cliente; el vendedor puede cobrar otro.' },
] as const

/** El admin, en un producto de un proveedor. */
const precioCamposConsignacion = [
  { name: 'precioCompra', label: 'Precio del proveedor', hint: 'Lo que cobra el proveedor por cada unidad vendida.' },
  precioCampos[1],
  precioCampos[2],
] as const

const precioCamposPropios = [
  { name: 'precioCompra', label: 'Tu precio', hint: 'Lo que le cobrás a la empresa por unidad.' },
  { name: 'precioSugerido', label: 'Precio sugerido', hint: 'Referencia de venta al cliente final.' },
] as const

/** CU-19 y CU-32: alta y edición de un producto del catálogo general (ADMIN o el proveedor que lo carga). */
export function ProductoGeneralForm({ producto, precioCompraFijo, propio = false, formId, onSubmit, footer }: Props) {
  const [formError, setFormError] = useState<string | null>(null)
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ProductoGeneralValues>({ resolver: zodResolver(propio ? productoPropioSchema : productoGeneralSchema), defaultValues: productoGeneralDefaults(producto) })
  const variantes = useFieldArray({ control, name: 'variantes' })
  const [conVariantes, precioCompra, precioProveedor, precioSugerido, stock, stockVariantes] = useWatch({
    control,
    name: ['conVariantes', 'precioCompra', 'precioProveedor', 'precioSugerido', 'stock', 'variantes'],
  })
  const margen = Number.isFinite(precioProveedor) && Number.isFinite(precioCompra) ? margenEmpresa({ precioProveedor, precioCompra }) : null
  const ganancia = Number.isFinite(precioProveedor) && Number.isFinite(precioSugerido) ? gananciaVendedor({ precioProveedor, precioSugerido }) : null

  // El stock con el que se crea es la primera compra.
  const unidadesIniciales = conVariantes ? stockVariantes.reduce((total, variante) => total + (variante.stock || 0), 0) : stock || 0
  const inversionInicial = !propio && !producto && unidadesIniciales > 0 && Number.isFinite(precioCompra) ? unidadesIniciales * precioCompra : null

  const submit = handleSubmit(async (values) => {
    setFormError(null)
    try {
      await onSubmit(values)
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setError('nombre', { message: error.message })
        return
      }
      setFormError(applyApiErrors(error, setError, CAMPOS_PRODUCTO_GENERAL))
    }
  })

  return (
    <form id={formId} onSubmit={submit} noValidate className="space-y-5">
      <FormError message={formError} />
      <Field label="Nombre" error={errors.nombre?.message}>
        {(a11y) => <Input {...a11y} placeholder="Ej.: Remera de algodón" autoComplete="off" {...register('nombre')} />}
      </Field>
      <Field label="Descripción" optional error={errors.descripcion?.message}>
        {(a11y) => <Textarea {...a11y} rows={3} maxLength={2000} {...register('descripcion')} />}
      </Field>

      <fieldset className="space-y-3">
        <legend className="mb-2 text-sm font-semibold text-tinta">Precios</legend>
        <div className={propio ? 'grid gap-4 sm:grid-cols-2' : 'grid gap-4 sm:grid-cols-3'}>
          {(propio ? precioCamposPropios : producto && enConsignacion(producto) ? precioCamposConsignacion : precioCampos).map(({ name, label, hint }) => {
            const fijo = name === 'precioCompra' && precioCompraFijo
            return (
              <Controller
                key={name}
                control={control}
                name={name}
                render={({ field, fieldState }) => (
                  <Field label={label} hint={fijo ? 'Sale de las compras: se corrige en el historial.' : hint} error={fieldState.error?.message}>
                    {(a11y) => <MoneyInput {...a11y} ref={field.ref} name={field.name} value={field.value} onChange={field.onChange} onBlur={field.onBlur} disabled={fijo} />}
                  </Field>
                )}
              />
            )
          })}
        </div>
        {!propio && (margen !== null || ganancia !== null) && (
          <p className="tabular rounded-xl bg-crema/60 px-3 py-2 text-sm text-gris">
            {margen !== null && (
              <>
                La empresa gana <strong className={margen < 0 ? 'text-peligro' : 'text-exito'}>{formatGs(margen)}</strong> por unidad
              </>
            )}
            {margen !== null && ganancia !== null && ' · '}
            {ganancia !== null && (
              <>
                el vendedor, <strong className={ganancia < 0 ? 'text-peligro' : 'text-exito'}>{formatGs(ganancia)}</strong> si vende al sugerido
              </>
            )}
            .
          </p>
        )}
      </fieldset>

      {!producto && (
        <fieldset className="space-y-3">
          <legend className="mb-2 text-sm font-semibold text-tinta">Stock</legend>
          <Controller
            control={control}
            name="conVariantes"
            render={({ field }) => (
              <div role="radiogroup" aria-label="Tipo de producto" className="grid gap-2 sm:grid-cols-2">
                {[
                  { value: false, label: 'Sin variantes', hint: 'Un solo stock para todo el producto.' },
                  { value: true, label: 'Con variantes', hint: 'Talles o colores, cada uno con su stock.' },
                ].map((opcion) => (
                  <label
                    key={String(opcion.value)}
                    className="flex cursor-pointer items-start gap-3 rounded-xl border border-linea p-3 has-checked:border-azul has-checked:bg-celeste-50"
                  >
                    <input
                      type="radio"
                      name={field.name}
                      className="mt-0.5 size-4 accent-azul"
                      checked={field.value === opcion.value}
                      onChange={() => {
                        field.onChange(opcion.value)
                        if (opcion.value && variantes.fields.length === 0) variantes.append({ nombre: '', stock: 0 })
                      }}
                    />
                    <span>
                      <span className="block text-sm font-semibold">{opcion.label}</span>
                      <span className="block text-xs text-gris">{opcion.hint}</span>
                    </span>
                  </label>
                ))}
              </div>
            )}
          />

          {conVariantes ? (
            <div className="space-y-2">
              {variantes.fields.map((item, index) => (
                <div key={item.id} className="grid grid-cols-[minmax(0,1fr)_7rem_auto] items-start gap-2">
                  <Field label={`Variante ${index + 1}`} error={errors.variantes?.[index]?.nombre?.message}>
                    {(a11y) => <Input {...a11y} placeholder="Ej.: Rojo / M" autoComplete="off" maxLength={80} {...register(`variantes.${index}.nombre`)} />}
                  </Field>
                  <Field label="Stock" error={errors.variantes?.[index]?.stock?.message}>
                    {(a11y) => <Input {...a11y} type="number" inputMode="numeric" min={0} step={1} className="tabular text-right" {...register(`variantes.${index}.stock`, { valueAsNumber: true })} />}
                  </Field>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="mt-7"
                    aria-label={`Quitar la variante ${index + 1}`}
                    disabled={variantes.fields.length === 1}
                    onClick={() => variantes.remove(index)}
                  >
                    <Icon name="trash" className="size-4" />
                  </Button>
                </div>
              ))}
              {errors.variantes?.root?.message || errors.variantes?.message ? (
                <p className="text-xs font-medium text-peligro">{errors.variantes?.root?.message ?? errors.variantes?.message}</p>
              ) : null}
              <Button variant="secondary" size="sm" disabled={variantes.fields.length >= MAX_VARIANTES} onClick={() => variantes.append({ nombre: '', stock: 0 })}>
                <Icon name="plus" className="size-4" /> Agregar variante
              </Button>
            </div>
          ) : (
            <Field label="Stock inicial" hint={propio ? 'Unidades disponibles para vender.' : 'Unidades disponibles. Después cambia con las compras y las ventas.'} error={errors.stock?.message} className="max-w-48">
              {(a11y) => <Input {...a11y} type="number" inputMode="numeric" min={0} step={1} className="tabular text-right" {...register('stock', { valueAsNumber: true })} />}
            </Field>
          )}
          {inversionInicial !== null && (
            <p className="tabular rounded-xl bg-crema/60 px-3 py-2 text-sm text-gris">
              Inversión inicial: <strong className="text-tinta">{formatGs(inversionInicial)}</strong>. Queda registrada como la primera compra.
            </p>
          )}
        </fieldset>
      )}

      {footer?.({ isSubmitting })}
    </form>
  )
}
