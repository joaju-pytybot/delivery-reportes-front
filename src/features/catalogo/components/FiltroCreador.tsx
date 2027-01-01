import { Field, Select } from '@/components/ui/Field'
import { useProveedores } from '../api'

/** Filtro del catálogo por quién cargó el producto (CU-32): la empresa o un proveedor. Vacío = todos. */
export function FiltroCreador({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const proveedores = useProveedores()
  return (
    <Field label="Cargado por">
      {(a11y) => (
        <Select {...a11y} value={value} onChange={(event) => onChange(event.target.value)}>
          <option value="">Todos</option>
          <option value="empresa">Empresa</option>
          {proveedores.data?.map((proveedor) => (
            <option key={proveedor._id} value={proveedor._id}>
              {proveedor.nombre}
            </option>
          ))}
        </Select>
      )}
    </Field>
  )
}
