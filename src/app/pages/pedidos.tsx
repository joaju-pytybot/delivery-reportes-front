import { EditarPedidoPage } from '@/features/pedidos/pages/EditarPedidoPage'
import { MisPedidosPage } from '@/features/pedidos/pages/MisPedidosPage'
import { NuevoPedidoPage } from '@/features/pedidos/pages/NuevoPedidoPage'
import { PedidoDetallePage } from '@/features/pedidos/pages/PedidoDetallePage'
import { CatalogoVendedorPage } from '@/features/catalogo/pages/CatalogoVendedorPage'
import { NuevoProductoGeneralPage } from '@/features/catalogo/pages/NuevoProductoGeneralPage'
import { ProductoGeneralPage } from '@/features/catalogo/pages/ProductoGeneralPage'
import { BASE_PROPIOS } from '@/features/catalogo/rutas'
import { MiSaldoPage } from '@/features/saldos/MiSaldoPage'
import { EstadisticasPage } from '@/features/estadisticas/EstadisticasPage'

/** Páginas del vendedor (chunk lazy). */
export const MisPedidos = MisPedidosPage
export const NuevoPedido = () => <NuevoPedidoPage />
export const DetallePedido = () => <PedidoDetallePage basePath="/pedidos" backLabel="Mis pedidos" />
export const EditarPedido = () => <EditarPedidoPage />
export const Catalogo = CatalogoVendedorPage
export const DetalleProductoCatalogo = () => <ProductoGeneralPage basePath="/catalogo" />
export const NuevoProducto = () => <NuevoProductoGeneralPage basePath={BASE_PROPIOS} propio />
export const DetalleMiProducto = () => <ProductoGeneralPage basePath={BASE_PROPIOS} propio />
export const MiSaldo = MiSaldoPage
export const Estadisticas = EstadisticasPage
