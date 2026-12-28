import { EditarPedidoPage } from '@/features/pedidos/pages/EditarPedidoPage'
import { MisPedidosPage } from '@/features/pedidos/pages/MisPedidosPage'
import { NuevoPedidoPage } from '@/features/pedidos/pages/NuevoPedidoPage'
import { PedidoDetallePage } from '@/features/pedidos/pages/PedidoDetallePage'
import { CatalogoVendedorPage } from '@/features/catalogo/pages/CatalogoVendedorPage'
import { MisProductosPage } from '@/features/catalogo/pages/MisProductosPage'
import { NuevoProductoGeneralPage } from '@/features/catalogo/pages/NuevoProductoGeneralPage'
import { ProductoGeneralPage } from '@/features/catalogo/pages/ProductoGeneralPage'
import { MiSaldoPage } from '@/features/saldos/MiSaldoPage'
import { EstadisticasPage } from '@/features/estadisticas/EstadisticasPage'

/** Páginas del vendedor (chunk lazy). */
export const MisPedidos = MisPedidosPage
export const NuevoPedido = () => <NuevoPedidoPage />
export const DetallePedido = () => <PedidoDetallePage basePath="/pedidos" backLabel="Mis pedidos" />
export const EditarPedido = () => <EditarPedidoPage />
export const Catalogo = CatalogoVendedorPage
export const DetalleProductoCatalogo = () => <ProductoGeneralPage basePath="/catalogo" />
export const MisProductos = MisProductosPage
export const NuevoProducto = () => <NuevoProductoGeneralPage basePath="/mis-productos" propio />
export const DetalleMiProducto = () => <ProductoGeneralPage basePath="/mis-productos" propio />
export const MiSaldo = MiSaldoPage
export const Estadisticas = EstadisticasPage
