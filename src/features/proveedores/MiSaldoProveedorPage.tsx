import { useUsuario } from '@/features/auth/useAuth'
import { SaldoProveedorPage } from './SaldoProveedorPage'

/** CU-32: el proveedor consulta su propio saldo (no puede marcarlo como pagado). */
export function MiSaldoProveedorPage() {
  return <SaldoProveedorPage proveedorId={useUsuario()._id} quien="proveedor" />
}
