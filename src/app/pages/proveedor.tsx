import { CatalogoAdminPage } from '@/features/catalogo/pages/CatalogoAdminPage'
import { NuevoProductoGeneralPage } from '@/features/catalogo/pages/NuevoProductoGeneralPage'
import { ProductoGeneralPage } from '@/features/catalogo/pages/ProductoGeneralPage'
import { MiSaldoProveedorPage } from '@/features/proveedores/MiSaldoProveedorPage'
import { MisVentasPage } from '@/features/proveedores/MisVentasPage'

const PRODUCTOS = '/proveedor/productos'

/** Páginas del proveedor (CU-32, chunk lazy): administra sus productos como el admin, pero solo los suyos. */
export const MisProductos = () => <CatalogoAdminPage basePath={PRODUCTOS} propio />
export const NuevoProducto = () => <NuevoProductoGeneralPage basePath={PRODUCTOS} propio />
export const DetalleProducto = () => <ProductoGeneralPage basePath={PRODUCTOS} propio />
export const MisVentas = MisVentasPage
export const MiSaldo = MiSaldoProveedorPage
