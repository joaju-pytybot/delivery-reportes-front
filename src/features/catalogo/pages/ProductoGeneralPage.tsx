import { useState } from 'react'
import { Link, useParams } from 'react-router'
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
import { creadorDe, enConsignacion, formatPrecio, gananciaVendedor, margenUnidad, quedaAlProveedor, sinPrecio, toEditarPayload } from '../form'
import { algunaConFoto } from '../fotos'
import { VARIANTE_UNICA, type ProductoGeneral } from '../types'

/** Detalle de un producto del catálogo general: el admin lo administra (CU-19/20), el vendedor lo consulta (CU-21). Con `propio`, lo administra el proveedor que lo cargó (CU-32). */
export function ProductoGeneralPage({ basePath, propio = false }: { basePath: string; propio?: boolean }) {
  const { id = '' } = useParams()
  const esAdmin = useUsuario().rol === 'ADMIN'
  const gestiona = esAdmin || propio
  const query = useProductoGeneral(id)

  const volver = (
    <Link to={basePath} className="mb-3 inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-azul hover:underline">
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
  return (
    <>
      {volver}
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            {producto.nombre}
            {!producto.activo && <Badge className="bg-apagado-50 text-apagado">Archivado</Badge>}
            {producto.activo && sinPrecio(producto) && <Badge className="bg-naranja-50 text-naranja-700">Sin precio</Badge>}
          </span>
        }
        description={producto.stockTotal === 0 ? 'Sin stock' : `${formatNumero(producto.stockTotal)} ${producto.stockTotal === 1 ? 'unidad' : 'unidades'} en stock`}
        actions={
          gestiona ? (
            <AccionesAdmin producto={producto} propio={propio} />
          ) : producto.activo && producto.stockTotal > 0 && !sinPrecio(producto) ? (
            <ButtonLink to={`/pedidos/nuevo?catalogo=${producto._id}`}>
              <Icon name="plus" className="size-4" /> Vender
            </ButtonLink>
          ) : undefined
        }
      />

      {gestiona && !producto.activo && producto.archivadoPorAdmin && (
        <p className="mb-5 rounded-xl bg-naranja-50 px-4 py-3 text-sm text-naranja-700">
          {propio ? 'Lo archivó la empresa: para volver a venderlo, hablá con un administrador.' : `Lo archivó un administrador: ${creadorDe(producto)} no lo puede reactivar.`}
        </p>
      )}
      {gestiona && producto.activo && sinPrecio(producto) && (
        <p className="mb-5 rounded-xl bg-naranja-50 px-4 py-3 text-sm text-naranja-700">No está a la venta: le falta el precio a vendedores. Cargalo con “Editar”.</p>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-5">
          {gestiona ? <VariantesAdmin producto={producto} /> : <VariantesVendedor producto={producto} />}
          {producto.descripcion && (
            <CardSection title="Descripción">
              <p className="text-sm whitespace-pre-line text-tinta">{producto.descripcion}</p>
            </CardSection>
          )}
          {gestiona && <RentabilidadAdmin producto={producto} propio={propio} />}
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
        { label: enConsignacion(producto) ? 'Costo del proveedor' : 'Compra (empresa)', value: formatPrecio(producto.precioCompra) },
        { label: 'A vendedores', value: formatPrecio(producto.precioProveedor) },
        { label: 'Sugerido al cliente', value: formatPrecio(producto.precioSugerido) },
        { label: 'Gana la empresa', value: enConsignacion(producto) ? 'El fulfillment de cada pedido' : <Resultado valor={margenUnidad(producto)} texto="por unidad" /> },
        { label: 'Gana el vendedor', value: <Resultado valor={gananciaVendedor(producto)} texto="al precio sugerido" />, full: true },
      ]}
    />
  )
}

function PreciosProveedor({ producto }: { producto: ProductoGeneral }) {
  const fulfillment = useUsuario().costoFulfillment ?? 0
  const { precioProveedor, precioCompra } = producto
  const cuentas = precioProveedor === null ? null : quedaAlProveedor({ precioProveedor, precioCompra }, fulfillment)
  return (
    <>
      <DataList
        items={[
          { label: 'Tu precio', value: formatPrecio(precioProveedor) },
          { label: 'Sugerido al cliente', value: formatPrecio(producto.precioSugerido) },
          { label: 'Tu costo', value: typeof precioCompra === 'number' ? formatGs(precioCompra) : 'Sin cargar' },
          { label: 'Te queda', value: <Resultado valor={cuentas?.queda ?? null} texto="por pedido" /> },
          ...(typeof cuentas?.ganancia === 'number' ? [{ label: 'Tu ganancia', value: <Resultado valor={cuentas.ganancia} texto="por pedido, con tu costo descontado" />, full: true }] : []),
        ]}
      />
      <p className="mt-4 text-xs text-gris">
        Es la cuenta de un pedido con una sola unidad.{fulfillment > 0 && ` La empresa te cobra ${formatGs(fulfillment)} de fulfillment por pedido, lleve las unidades que lleve.`}
      </p>
    </>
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
  const { variantes } = producto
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
  // Con compras, el precio de compra sale de ellas. En los de un proveedor es un dato suyo y siempre se puede cambiar.
  const deEmpresa = !enConsignacion(producto)
  const rentabilidad = useRentabilidad(producto._id, deEmpresa)
  // Aunque no la pida, puede haber datos en caché: la misma pantalla muestra la rentabilidad.
  const precioCompraFijo = deEmpresa && (rentabilidad.data?.conCompras ?? false)
  const [dialogo, setDialogo] = useState<'editar' | 'archivar' | null>(null)

  function cambiarActivo(activo: boolean) {
    editar.mutate(
      { activo },
      {
        onSuccess: () => toast.success(activo ? `${producto.nombre} volvió al catálogo.` : `${producto.nombre} quedó archivado.`),
        onError: (error) => toast.error(getErrorMessage(error)),
        onSettled: () => setDialogo(null),
      },
    )
  }

  return (
    <>
      <Button variant="secondary" onClick={() => setDialogo('editar')}>
        <Icon name="edit" className="size-4" /> Editar
      </Button>
      {producto.activo ? (
        <Button variant="ghost" onClick={() => setDialogo('archivar')}>
          Archivar
        </Button>
      ) : (
        // Lo que archivó un admin solo lo reactiva un admin.
        !(propio && producto.archivadoPorAdmin) && (
          <Button variant="ghost" loading={editar.isPending} onClick={() => cambiarActivo(true)}>
            Reactivar
          </Button>
        )
      )}

      {dialogo === 'editar' && (
        <Dialog
          open
          title="Editar producto"
          description="Los pedidos ya cargados conservan los precios con los que se vendieron. Las variantes y el stock se cambian desde la lista."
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
          description={`Los vendedores dejan de verlo y no se puede agregar a pedidos nuevos. Los pedidos ya cargados no cambian. Lo podés reactivar cuando quieras${!propio && enConsignacion(producto) ? '; el proveedor, no' : ''}.`}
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
