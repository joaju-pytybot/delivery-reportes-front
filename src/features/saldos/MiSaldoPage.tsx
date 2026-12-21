import { useUsuario } from '@/features/auth/useAuth'
import { SaldoVendedorPage } from './SaldoVendedorPage'

/** CU-23: el vendedor consulta su propio saldo (no puede liquidar). */
export function MiSaldoPage() {
  const usuario = useUsuario()
  return <SaldoVendedorPage vendedorId={usuario._id} quien="vendedor" />
}
