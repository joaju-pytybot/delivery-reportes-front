import { useState } from 'react'
import { Link, Navigate, useParams } from 'react-router'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Badge, CardSection, DataList, ErrorState, PageHeader } from '@/components/ui/Card'
import { cn } from '@/components/ui/cn'
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog'
import { Icon } from '@/components/ui/Icon'
import { PageLoader } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/useToast'
import { useUsuario } from '@/features/auth/useAuth'
import { ApiError, getErrorMessage } from '@/lib/api/client'
import { formatGs, formatNumero } from '@/lib/format'
import { useEditarProductoGeneral, useProductoGeneral, useRentabilidad } from '../api'
import { FotosAdmin, FotosVendedor } from '../components/FotosProducto'
import { FotoVarianteVendedor } from '../components/FotoVariante'
import { HistorialCompras } from '../components/HistorialCompras'
import { ProductoGeneralForm } from '../components/ProductoGeneralForm'
import { RentabilidadAdmin } from '../components/RentabilidadAdmin'
import { VariantesAdmin } from '../components/VariantesAdmin'
import { creadorDe, enConsignacion, esperaPrecio, formatPrecio, gananciaVendedor, margenEmpresa, toEditarPayload } from '../form'
import { algunaConFoto } from '../fotos'
import { PESTANA_PROPIOS } from '../rutas'
import { VARIANTE_UNICA, type ProductoGeneral } from '../types'

/** Detalle de un producto del catálogo general: el admin lo administra (CU-19/20), el vendedor lo consulta (CU-21). Con `propio`, lo administra el proveedor que lo cargó (CU-32). */
export function ProductoGeneralPage({ basePath, propio = false }: { basePath: string; propio?: boolean }) {
  const { id = '' } = useParams()
  const usuario = useUsuario()
  const esAdmin = usuario.rol === 'ADMIN'
  const gestiona = esAdmin || propio
  const query = useProductoGeneral(id)

  const volver = (
    <Link to={propio ? PESTANA_PROPIOS : basePath} className="mb-3 inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-azul hover:underline">
      <Icon name="back" className="size-4" /> {propio ? 'Mis productos' : 'Catálogo'}
    </Link>
  )

  if (query.isPending) return <PageLoader />
  if (query.isError) {
    const noEncontrado = query.error instanceof ApiError && query.error.status === 404
    return (
      <>
        {volver}
        <ErrorState
          message={noEncontrado ? 'Este producto no existe o ya no está en el catálogo.' : getErrorMessage(query.error)}
          onRetry={noEncontrado ? undefined : () => query.refetch()}
        />
      </>
    )
  }

  const producto = query.data
  // Se puede abrir por la URL uno ajeno: la API no deja tocarlo.
  if (propio && producto.proveedorId !== usuario._id) return <Navigate to={`/catalogo/${producto._id}`} replace />
  return (
    <>
      {volver}
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            {producto.nombre}
            {!producto.activo && <Badge className="bg-apagado-50 text-apagado">Archivado</Badge>}
            {producto.activo && esperaPrecio(producto) && <Badge className="bg-naranja-50 text-naranja-700">Esperando precio</Badge>}
          </span>
        }
        description={producto.stockTotal === 0 ? 'Sin stock' : `${formatNumero(producto.stockTotal)} ${producto.stockTotal === 1 ? 'unidad' : 'unidades'} en stock`}
        actions={
          gestiona ? (
            <AccionesAdmin producto={producto} propio={propio} />
          ) : producto.activo && producto.stockTotal > 0 && !esperaPrecio(producto) ? (
            <ButtonLink to={`/pedidos/nuevo?catalogo=${producto._id}`}>
              <Icon name="plus" className="size-4" /> Vender
            </ButtonLink>
          ) : undefined
        }
      />

      {gestiona && esperaPrecio(producto) && (
        <p className="mb-5 rounded-xl bg-naranja-50 px-4 py-3 text-sm text-naranja-700">
          {propio
            ? 'Todavía no está a la venta: falta que la empresa le ponga el precio a vendedores.'
            : `Lo cargó ${creadorDe(producto)} y todavía no está a la venta. Poné el precio a vendedores para publicarlo.`}
        </p>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-5">
          {gestiona ? <VariantesAdmin producto={producto} /> : <VariantesVendedor producto={producto} />}
          {producto.descripcion && (
            <CardSection title="Descripción">
              <p className="text-sm whitespace-pre-line text-tinta">{producto.descripcion}</p>
            </CardSection>
          )}
          {esAdmin && <RentabilidadAdmin producto={producto} />}
          {gestiona && <HistorialCompras producto={producto} />}
        </div>
        <div className="space-y-5">
          <CardSection title="Precios">{esAdmin ? <PreciosAdmin producto={producto} /> : propio ? <PreciosProveedor producto={producto} /> : <PreciosVendedor producto={producto} />}</CardSection>
          {!propio && (
            <CardSection title="Cargado por">
              <p className="text-sm font-semibold text-tinta">{creadorDe(producto)}</p>
            </CardSection>
          )}
          {gestiona ? <FotosAdmin producto={producto} /> : <FotosVendedor producto={producto} />}
        </div>
      </div>
    </>
  )
}

function Resultado({ valor, texto }: { valor: number | null; texto: string }) {
  if (valor === null) return <>—</>
  return (
    <span className={cn('font-semibold', valor < 0 ? 'text-peligro' : 'text-exito')}>
      {formatGs(valor)} <span className="font-normal text-gris">{texto}</span>
    </span>
  )
}

function PreciosAdmin({ producto }: { producto: ProductoGeneral }) {
  return (
    <DataList
      items={[
        { label: enConsignacion(producto) ? 'Precio del proveedor' : 'Compra (empresa)', value: formatPrecio(producto.precioCompra) },
        { label: 'A vendedores', value: formatPrecio(producto.precioProveedor) },
        { label: 'Sugerido al cliente', value: formatPrecio(producto.precioSugerido) },
        { label: 'Gana la empresa', value: <Resultado valor={margenEmpresa(producto)} texto="por unidad" /> },
        { label: 'Gana el vendedor', value: <Resultado valor={gananciaVendedor(producto)} texto="al precio sugerido" />, full: true },
      ]}
    />
  )
}

function PreciosProveedor({ producto }: { producto: ProductoGeneral }) {
  return (
    <DataList
      items={[
        { label: 'Tu precio', value: formatPrecio(producto.precioCompra) },
        { label: 'Sugerido al cliente', value: formatPrecio(producto.precioSugerido) },
        { label: 'A vendedores', value: esperaPrecio(producto) ? 'Lo pone la empresa' : formatPrecio(producto.precioProveedor), full: true },
      ]}
    />
  )
}

function PreciosVendedor({ producto }: { producto: ProductoGeneral }) {
  return (
    <DataList
      items={[
        { label: 'Tu costo', value: formatPrecio(producto.precioProveedor) },
        { label: 'Precio sugerido', value: formatPrecio(producto.precioSugerido) },
        { label: 'Tu ganancia', value: <Resultado valor={gananciaVendedor(producto)} texto="por unidad, al precio sugerido" />, full: true },
      ]}
    />
  )
}

/** El vendedor solo recibe las variantes activas; las agotadas se muestran deshabilitadas. */
function VariantesVendedor({ producto }: { producto: ProductoGeneral }) {
  // Al proveedor le llegan también las archivadas de los suyos.
  const variantes = producto.variantes.filter((variante) => variante.activo)
  const soloUnica = variantes.length === 1 && variantes[0].nombre === VARIANTE_UNICA
  const conFotos = algunaConFoto(producto)
  return (
    <CardSection title={soloUnica ? 'Stock' : 'Variantes y stock'}>
      <ul className="divide-y divide-linea">
        {variantes.map((variante) => (
          <li key={variante._id} className={cn('flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0', variante.stock === 0 && 'text-gris')}>
            <span className="flex min-w-0 items-center gap-3">
              {conFotos && <FotoVarianteVendedor producto={producto} variante={variante} />}
              <span className={cn('font-semibold', variante.stock === 0 && 'line-through decoration-gris/50')}>{variante.nombre}</span>
            </span>
            {variante.stock === 0 ? <Badge className="bg-peligro-50 text-peligro">Agotada</Badge> : <span className="tabular text-sm">{formatNumero(variante.stock)} {variante.stock === 1 ? 'disponible' : 'disponibles'}</span>}
          </li>
        ))}
      </ul>
    </CardSection>
  )
}

function AccionesAdmin({ producto, propio }: { producto: ProductoGeneral; propio: boolean }) {
  const toast = useToast()
  const editar = useEditarProductoGeneral(producto._id)
  // Con compras, el precio de compra sale de ellas. El de un proveedor lo pone él y siempre se puede cambiar.
  const precioCompraFijo = useRentabilidad(producto._id, !enConsignacion(producto)).data?.conCompras ?? false
  const faltaPrecio = !propio && esperaPrecio(producto)
  const [dialogo, setDialogo] = useState<'editar' | 'archivar' | null>(null)

  function cambiarActivo(activo: boolean) {
    editar.mutate(
      { activo },
      {
        onSuccess: () => toast.success(activo ? (propio ? `${producto.nombre} quedó esperando el precio de la empresa.` : `${producto.nombre} volvió al catálogo.`) : `${producto.nombre} quedó archivado.`),
        onError: (error) => toast.error(getErrorMessage(error)),
        onSettled: () => setDialogo(null),
      },
    )
  }

  return (
    <>
      <Button variant={faltaPrecio ? 'primary' : 'secondary'} onClick={() => setDialogo('editar')}>
        <Icon name="edit" className="size-4" /> {faltaPrecio ? 'Poner precio' : 'Editar'}
      </Button>
      {producto.activo ? (
        <Button variant="ghost" onClick={() => setDialogo('archivar')}>
          Archivar
        </Button>
      ) : (
        <Button variant="ghost" loading={editar.isPending} onClick={() => cambiarActivo(true)}>
          Reactivar
        </Button>
      )}

      {dialogo === 'editar' && (
        <Dialog
          open
          title={faltaPrecio ? 'Poner precio y publicar' : 'Editar producto'}
          description={
            faltaPrecio
              ? 'Al guardar el precio a vendedores, el producto sale a la venta.'
              : propio
                ? 'Si subís tu precio, el producto deja de estar a la venta hasta que la empresa confirme el precio a vendedores.'
                : 'Los pedidos ya cargados conservan los precios con los que se vendieron. Las variantes y el stock se cambian desde la lista.'
          }
          onClose={() => !editar.isPending && setDialogo(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setDialogo(null)} disabled={editar.isPending}>
                Cancelar
              </Button>
              <Button type="submit" form="editar-producto-general" loading={editar.isPending}>
                Guardar
              </Button>
            </>
          }
        >
          <ProductoGeneralForm
            producto={producto}
            precioCompraFijo={precioCompraFijo}
            propio={propio}
            formId="editar-producto-general"
            onSubmit={async (values) => {
              const payload = toEditarPayload(values, producto)
              // Pudo cambiar con el diálogo abierto: no es algo que se haya editado acá.
              if (precioCompraFijo) delete payload.precioCompra
              if (Object.keys(payload).length > 0) {
                await editar.mutateAsync(payload)
                toast.success('Producto actualizado.')
              }
              setDialogo(null)
            }}
          />
        </Dialog>
      )}
      {dialogo === 'archivar' && (
        <ConfirmDialog
          open
          title={`¿Archivar ${producto.nombre}?`}
          description={"Los vendedores dejan de verlo y no se puede agregar a pedidos nuevos. Los pedidos ya cargados no cambian. " + (propio ? 'Si lo reactivás, la empresa tiene que volver a ponerle precio.' : 'Lo podés reactivar cuando quieras.')}
          confirmLabel="Archivar producto"
          tone="danger"
          loading={editar.isPending}
          onClose={() => !editar.isPending && setDialogo(null)}
          onConfirm={() => cambiarActivo(false)}
        />
      )}
    </>
  )
}
