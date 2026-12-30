import { useParams, useSearchParams } from 'react-router'
import { SaldoProveedorPage } from './SaldoProveedorPage'

/** CU-32: el saldo de un proveedor para el admin, que lo paga y lo puede deshacer. */
export function AdminSaldoProveedorPage() {
  const { proveedorId = '' } = useParams()
  const [params] = useSearchParams()
  const volver = `/admin/saldos?de=proveedores${params.get('tab') === 'liquidados' ? '&tab=liquidados' : ''}`
  // key: al pasar de un proveedor a otro, la selección y los diálogos arrancan de cero.
  return <SaldoProveedorPage key={proveedorId} proveedorId={proveedorId} quien="admin" volver={{ to: volver, label: 'Saldos' }} />
}
