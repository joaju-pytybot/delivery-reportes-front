import { Link } from 'react-router'
import { Badge, Card } from '@/components/ui/Card'
import { cn } from '@/components/ui/cn'
import { formatNumero } from '@/lib/format'
import { creadorDe, formatPrecio, sinPrecio } from '../form'
import type { ProductoGeneral } from '../types'
import { FotoPortada } from './FotoPortada'

/** Productos con todos sus precios, para quien los administra: el admin o, con `propio`, el proveedor (CU-32). */
export function TablaProductos({ productos, basePath, propio = false }: { productos: ProductoGeneral[]; basePath: string; propio?: boolean }) {
  return (
    <>
      <ul className="space-y-3 md:hidden">
        {productos.map((producto) => (
          <li key={producto._id}>
            <Link to={`${basePath}/${producto._id}`} className="block rounded-2xl focus-visible:outline-offset-4">
              <Card className={cn('flex gap-3 p-3 transition-colors active:bg-celeste-50', !producto.activo && 'opacity-75')}>
                <FotoPortada producto={producto} className="size-16" />
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="flex items-start justify-between gap-2 font-bold text-tinta">
                    <span className="truncate">{producto.nombre}</span>
                    <EstadoProducto producto={producto} />
                  </p>
                  <p className="tabular text-xs text-gris">
                    {propio ? 'Tu precio' : 'Vendedor'} {formatPrecio(producto.precioProveedor)} · Sugerido {formatPrecio(producto.precioSugerido)} · {propio ? 'Tu costo' : 'Costo'} {formatPrecio(producto.precioCompra)}
                  </p>
                  {!propio && <p className="truncate text-xs text-gris">Cargado por {creadorDe(producto)}</p>}
                  <Stock producto={producto} />
                </div>
              </Card>
            </Link>
          </li>
        ))}
      </ul>

      <Card className="hidden overflow-x-auto md:block">
        <table className="w-full text-sm">
          <thead className="border-b border-linea text-left text-xs font-semibold tracking-wide text-gris uppercase">
            <tr>
              <th scope="col" className="px-4 py-3">
                <span className="sr-only">Foto</span>
              </th>
              <th scope="col" className="px-4 py-3">Producto</th>
              {!propio && <th scope="col" className="px-4 py-3">Cargado por</th>}
              <th scope="col" className="px-4 py-3 text-right">{propio ? 'Tu costo' : 'Costo'}</th>
              <th scope="col" className="px-4 py-3 text-right">{propio ? 'Tu precio' : 'A vendedores'}</th>
              <th scope="col" className="px-4 py-3 text-right">Sugerido</th>
              <th scope="col" className="px-4 py-3 text-right">Stock</th>
              <th scope="col" className="px-4 py-3">Estado</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-linea">
            {productos.map((producto) => (
              <tr key={producto._id} className={cn('group relative hover:bg-celeste-50/60', !producto.activo && 'opacity-75')}>
                <td className="px-4 py-2">
                  <FotoPortada producto={producto} className="size-11" />
                </td>
                <td className="max-w-64 px-4 py-3">
                  <Link to={`${basePath}/${producto._id}`} className="block truncate font-semibold text-tinta after:absolute after:inset-0 group-hover:text-azul">
                    {producto.nombre}
                  </Link>
                  <p className="text-xs text-gris">{variantesTexto(producto)}</p>
                </td>
                {!propio && <td className="max-w-40 truncate px-4 py-3 text-gris">{creadorDe(producto)}</td>}
                <td className="tabular px-4 py-3 text-right whitespace-nowrap">{formatPrecio(producto.precioCompra)}</td>
                <td className="tabular px-4 py-3 text-right whitespace-nowrap">{formatPrecio(producto.precioProveedor)}</td>
                <td className="tabular px-4 py-3 text-right whitespace-nowrap">{formatPrecio(producto.precioSugerido)}</td>
                <td className={cn('tabular px-4 py-3 text-right font-semibold whitespace-nowrap', producto.stockTotal === 0 && 'text-peligro')}>
                  {formatNumero(producto.stockTotal)}
                </td>
                <td className="px-4 py-3">
                  <EstadoProducto producto={producto} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  )
}

function variantesTexto(producto: ProductoGeneral) {
  const activas = producto.variantes.filter((variante) => variante.activo).length
  if (producto.variantes.length <= 1) return 'Sin variantes'
  return activas === 1 ? '1 variante' : `${activas} variantes`
}

function Stock({ producto }: { producto: ProductoGeneral }) {
  return (
    <p className={cn('tabular text-xs font-semibold', producto.stockTotal === 0 ? 'text-peligro' : 'text-tinta')}>
      {producto.stockTotal === 0 ? 'Sin stock' : `${formatNumero(producto.stockTotal)} en stock`} · {variantesTexto(producto)}
    </p>
  )
}

function EstadoProducto({ producto }: { producto: ProductoGeneral }) {
  if (producto.activo && sinPrecio(producto)) return <Badge className="shrink-0 bg-naranja-50 text-naranja-700">Sin precio</Badge>
  return producto.activo ? (
    <Badge className="shrink-0 bg-exito-50 text-exito">En venta</Badge>
  ) : (
    <Badge className="shrink-0 bg-apagado-50 text-apagado">Archivado</Badge>
  )
}
