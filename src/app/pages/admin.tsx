import { AdminPedidosPage } from '@/features/admin/AdminPedidosPage'
import { DuplicadosPage } from '@/features/admin/DuplicadosPage'
import { DeliverysPage } from '@/features/admin/DeliverysPage'
import { PagosTercerizadosPage } from '@/features/admin/PagosTercerizadosPage'
import { ProveedorDetallePage } from '@/features/admin/ProveedorDetallePage'
import { RepartidorDetallePage } from '@/features/admin/RepartidorDetallePage'
import { UsuariosPage } from '@/features/admin/UsuariosPage'
import { VendedorDetallePage } from '@/features/admin/VendedorDetallePage'
import { ZonasPage } from '@/features/admin/ZonasPage'
import { EditarPedidoPage } from '@/features/pedidos/pages/EditarPedidoPage'
import { NuevoPedidoPage } from '@/features/pedidos/pages/NuevoPedidoPage'
import { PedidoDetallePage } from '@/features/pedidos/pages/PedidoDetallePage'
import { CatalogoAdminPage } from '@/features/catalogo/pages/CatalogoAdminPage'
import { NuevoProductoGeneralPage } from '@/features/catalogo/pages/NuevoProductoGeneralPage'
import { ProductoGeneralPage } from '@/features/catalogo/pages/ProductoGeneralPage'
import { AdminSaldoVendedorPage } from '@/features/saldos/AdminSaldoVendedorPage'
import { AdminSaldoProveedorPage } from '@/features/proveedores/AdminSaldoProveedorPage'
import { SaldosPage } from '@/features/saldos/SaldosPage'
import { EstadisticasPage } from '@/features/estadisticas/EstadisticasPage'

/** Páginas del administrador (chunk lazy). */
export const AdminPedidos = AdminPedidosPage
export const AdminNuevoPedido = () => <NuevoPedidoPage basePath="/admin/pedidos" />
export const AdminDetallePedido = () => <PedidoDetallePage basePath="/admin/pedidos" backLabel="Pedidos" />
export const AdminEditarPedido = () => <EditarPedidoPage basePath="/admin/pedidos" />
export const Duplicados = DuplicadosPage
export const Deliverys = DeliverysPage
export const PagosTercerizados = PagosTercerizadosPage
export const Zonas = ZonasPage
export const Catalogo = () => <CatalogoAdminPage basePath="/admin/catalogo" />
export const NuevoProductoCatalogo = () => <NuevoProductoGeneralPage basePath="/admin/catalogo" />
export const DetalleProductoCatalogo = () => <ProductoGeneralPage basePath="/admin/catalogo" />
export const Usuarios = UsuariosPage
export const DetalleVendedor = VendedorDetallePage
export const DetalleProveedor = ProveedorDetallePage
export const DetalleRepartidor = RepartidorDetallePage
export const Saldos = SaldosPage
export const SaldoVendedor = AdminSaldoVendedorPage
export const SaldoProveedor = AdminSaldoProveedorPage
export const Estadisticas = EstadisticasPage
