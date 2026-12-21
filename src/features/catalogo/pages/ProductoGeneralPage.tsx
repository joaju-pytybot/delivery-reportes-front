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
import { useEditarProductoGeneral, useProductoGeneral } from '../api'
import { FotoPortada } from '../components/FotoPortada'
import { ProductoGeneralForm } from '../components/ProductoGeneralForm'
import { VariantesAdmin } from '../components/VariantesAdmin'
import { formatPrecio, gananciaVendedor, margenEmpresa, toEditarPayload } from '../form'
import { VARIANTE_UNICA, type ProductoGeneral } from '../types'

/** Detalle de un producto del catálogo general: el admin lo administra (CU-19/20), el vendedor lo consulta (CU-21). */
export function ProductoGeneralPage({ basePath }: { basePath: string }) {
  const { id = '' } = useParams()
  const usuario = useUsuario()
  const esAdmin = usuario.rol === 'ADMIN'
  const query = useProductoGeneral(id)

  const volver = (
    <Link to={basePath} className="mb-3 inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-azul hover:underline">
      <Icon name="back" className="size-4" /> Catálogo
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
          </span>
        }
        description={producto.stockTotal === 0 ? 'Sin stock' : `${formatNumero(producto.stockTotal)} ${producto.stockTotal === 1 ? 'unidad' : 'unidades'} en stock`}
        actions={
          esAdmin ? (
            <AccionesAdmin producto={producto} />
          ) : producto.stockTotal > 0 ? (
            <ButtonLink to={`/pedidos/nuevo?catalogo=${producto._id}`}>
              <Icon name="plus" className="size-4" /> Vender
            </ButtonLink>
          ) : undefined
        }
      />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-5">
          {esAdmin ? <VariantesAdmin producto={producto} /> : <VariantesVendedor producto={producto} />}
          {producto.descripcion && (
            <CardSection title="Descripción">
              <p className="text-sm whitespace-pre-line text-tinta">{producto.descripcion}</p>
            </CardSection>
          )}
        </div>
        <div className="space-y-5">
          <CardSection title="Precios">{esAdmin ? <PreciosAdmin producto={producto} /> : <PreciosVendedor producto={producto} />}</CardSection>
          <Fotos producto={producto} />
        </div>
      </div>
    </>
  )
}

function Fotos({ producto }: { producto: ProductoGeneral }) {
  // Sin fotos no se muestra nada: la subida llega con CU-24.
  if (producto.fotos.length === 0) return null
  return (
    <div className="space-y-2">
      <FotoPortada producto={producto} className="aspect-square w-full" />
      {producto.fotos.length > 1 && (
        <ul className="grid grid-cols-4 gap-2">
          {producto.fotos.slice(1).map((foto, index) => (
            <li key={foto._id}>
              <img src={foto.url} alt={`Foto ${index + 2} de ${producto.nombre}`} loading="lazy" className="aspect-square w-full rounded-lg object-cover" />
            </li>
          ))}
        </ul>
      )}
    </div>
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
        { label: 'Compra (empresa)', value: formatPrecio(producto.precioCompra) },
        { label: 'A vendedores', value: formatPrecio(producto.precioProveedor) },
        { label: 'Sugerido al cliente', value: formatPrecio(producto.precioSugerido) },
        { label: 'Gana la empresa', value: <Resultado valor={margenEmpresa(producto)} texto="por unidad" /> },
        { label: 'Gana el vendedor', value: <Resultado valor={gananciaVendedor(producto)} texto="al precio sugerido" />, full: true },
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
  const soloUnica = producto.variantes.length === 1 && producto.variantes[0].nombre === VARIANTE_UNICA
  return (
    <CardSection title={soloUnica ? 'Stock' : 'Variantes y stock'}>
      <ul className="divide-y divide-linea">
        {producto.variantes.map((variante) => (
          <li key={variante._id} className={cn('flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0', variante.stock === 0 && 'text-gris')}>
            <span className={cn('font-semibold', variante.stock === 0 && 'line-through decoration-gris/50')}>{variante.nombre}</span>
            {variante.stock === 0 ? <Badge className="bg-peligro-50 text-peligro">Agotada</Badge> : <span className="tabular text-sm">{formatNumero(variante.stock)} {variante.stock === 1 ? 'disponible' : 'disponibles'}</span>}
          </li>
        ))}
      </ul>
    </CardSection>
  )
}

function AccionesAdmin({ producto }: { producto: ProductoGeneral }) {
  const toast = useToast()
  const editar = useEditarProductoGeneral(producto._id)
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
        <Button variant="ghost" loading={editar.isPending} onClick={() => cambiarActivo(true)}>
          Reactivar
        </Button>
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
            formId="editar-producto-general"
            onSubmit={async (values) => {
              const payload = toEditarPayload(values, producto)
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
          description="Los vendedores dejan de verlo y no se puede agregar a pedidos nuevos. Los pedidos ya cargados no cambian. Lo podés reactivar cuando quieras."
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
