import { PageHeader } from '@/components/ui/Card'
import { VentasProveedor } from './VentasProveedor'

/** CU-32: el proveedor ve cómo se venden sus productos. */
export function MisVentasPage() {
  return (
    <>
      <PageHeader title="Mis ventas" description="Los pedidos de los vendedores que llevan productos tuyos y lo que te dejaron, por fecha del pedido." />
      <VentasProveedor quien="proveedor" />
    </>
  )
}
