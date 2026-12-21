import { useParams, useSearchParams } from 'react-router'
import { SaldoVendedorPage } from './SaldoVendedorPage'

/** CU-23: detalle del saldo de un vendedor para el admin, con liquidar y deshacer. */
export function AdminSaldoVendedorPage() {
  const { vendedorId = '' } = useParams()
  const [params] = useSearchParams()
  const volver = params.get('tab') === 'liquidados' ? '/admin/saldos?tab=liquidados' : '/admin/saldos'
  // key: al pasar de un vendedor a otro, la selección y los diálogos arrancan de cero.
  return <SaldoVendedorPage key={vendedorId} vendedorId={vendedorId} quien="admin" volver={{ to: volver, label: 'Saldos' }} />
}
