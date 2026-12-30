import type { RouteObject } from 'react-router'
import { PageLoader } from '@/components/ui/Spinner'
import { HomeRedirect, PublicOnly, RequireAuth, RequireRole } from '@/features/auth/guards'
import { LoginPage } from '@/features/auth/LoginPage'
import { RegisterPage } from '@/features/auth/RegisterPage'
import { AppLayout } from './layouts/AppLayout'
import { PublicLayout } from './layouts/PublicLayout'
import { NotFoundPage, RouteErrorPage } from './NotFoundPage'

// Las páginas de cada rol se cargan bajo demanda: un delivery no descarga el panel admin.
const pedidos = () => import('./pages/pedidos')
const proveedor = () => import('./pages/proveedor')
const entregas = () => import('./pages/entregas')
const admin = () => import('./pages/admin')
const reportes = () => import('./pages/reportes')

export const routes: RouteObject[] = [
  {
    errorElement: <RouteErrorPage />,
    HydrateFallback: PageLoader,
    children: [
      {
        element: <PublicOnly />,
        children: [
          {
            element: <PublicLayout />,
            children: [
              { path: '/login', element: <LoginPage /> },
              { path: '/registro', element: <RegisterPage /> },
            ],
          },
        ],
      },
      {
        element: <RequireAuth />,
        children: [
          { path: '/', element: <HomeRedirect /> },
          {
            element: <AppLayout />,
            children: [
              {
                element: <RequireRole roles={['VENDEDOR']} />,
                children: [
                  { path: '/pedidos', lazy: async () => ({ Component: (await pedidos()).MisPedidos }) },
                  { path: '/pedidos/nuevo', lazy: async () => ({ Component: (await pedidos()).NuevoPedido }) },
                  { path: '/pedidos/:id', lazy: async () => ({ Component: (await pedidos()).DetallePedido }) },
                  { path: '/pedidos/:id/editar', lazy: async () => ({ Component: (await pedidos()).EditarPedido }) },
                  { path: '/catalogo', lazy: async () => ({ Component: (await pedidos()).Catalogo }) },
                  { path: '/catalogo/:id', lazy: async () => ({ Component: (await pedidos()).DetalleProductoCatalogo }) },
                  { path: '/saldo', lazy: async () => ({ Component: (await pedidos()).MiSaldo }) },
                  { path: '/estadisticas', lazy: async () => ({ Component: (await pedidos()).Estadisticas }) },
                ],
              },
              {
                element: <RequireRole roles={['PROVEEDOR']} />,
                children: [
                  { path: '/proveedor/productos', lazy: async () => ({ Component: (await proveedor()).MisProductos }) },
                  { path: '/proveedor/productos/nuevo', lazy: async () => ({ Component: (await proveedor()).NuevoProducto }) },
                  { path: '/proveedor/productos/:id', lazy: async () => ({ Component: (await proveedor()).DetalleProducto }) },
                  { path: '/proveedor/ventas', lazy: async () => ({ Component: (await proveedor()).MisVentas }) },
                  { path: '/proveedor/saldo', lazy: async () => ({ Component: (await proveedor()).MiSaldo }) },
                ],
              },
              {
                element: <RequireRole roles={['REPARTIDOR']} />,
                children: [
                  { path: '/entregas', lazy: async () => ({ Component: (await entregas()).Entregas }) },
                  { path: '/entregas/:id', lazy: async () => ({ Component: (await entregas()).DetalleEntrega }) },
                ],
              },
              {
                element: <RequireRole roles={['ADMIN']} />,
                children: [
                  { path: '/admin/pedidos', lazy: async () => ({ Component: (await admin()).AdminPedidos }) },
                  { path: '/admin/pedidos/nuevo', lazy: async () => ({ Component: (await admin()).AdminNuevoPedido }) },
                  { path: '/admin/pedidos/duplicados', lazy: async () => ({ Component: (await admin()).Duplicados }) },
                  { path: '/admin/pedidos/:id', lazy: async () => ({ Component: (await admin()).AdminDetallePedido }) },
                  { path: '/admin/pedidos/:id/editar', lazy: async () => ({ Component: (await admin()).AdminEditarPedido }) },
                  { path: '/admin/deliverys', lazy: async () => ({ Component: (await admin()).Deliverys }) },
                  { path: '/admin/deliverys/pagos', lazy: async () => ({ Component: (await admin()).PagosTercerizados }) },
                  { path: '/admin/saldos', lazy: async () => ({ Component: (await admin()).Saldos }) },
                  { path: '/admin/saldos/:vendedorId', lazy: async () => ({ Component: (await admin()).SaldoVendedor }) },
                  { path: '/admin/saldos/proveedores/:proveedorId', lazy: async () => ({ Component: (await admin()).SaldoProveedor }) },
                  { path: '/admin/zonas', lazy: async () => ({ Component: (await admin()).Zonas }) },
                  { path: '/admin/catalogo', lazy: async () => ({ Component: (await admin()).Catalogo }) },
                  { path: '/admin/catalogo/nuevo', lazy: async () => ({ Component: (await admin()).NuevoProductoCatalogo }) },
                  { path: '/admin/catalogo/:id', lazy: async () => ({ Component: (await admin()).DetalleProductoCatalogo }) },
                  { path: '/admin/usuarios', lazy: async () => ({ Component: (await admin()).Usuarios }) },
                  { path: '/admin/usuarios/:vendedorId', lazy: async () => ({ Component: (await admin()).DetalleVendedor }) },
                  { path: '/admin/usuarios/deliverys/:repartidorId', lazy: async () => ({ Component: (await admin()).DetalleRepartidor }) },
                  { path: '/admin/usuarios/proveedores/:proveedorId', lazy: async () => ({ Component: (await admin()).DetalleProveedor }) },
                  { path: '/admin/estadisticas', lazy: async () => ({ Component: (await admin()).Estadisticas }) },
                ],
              },
              {
                element: <RequireRole roles={['ADMIN', 'VENDEDOR', 'REPARTIDOR']} />,
                children: [{ path: '/reportes', lazy: async () => ({ Component: (await reportes()).Reportes }) }],
              },
              { path: '*', element: <NotFoundPage /> },
            ],
          },
        ],
      },
    ],
  },
]
