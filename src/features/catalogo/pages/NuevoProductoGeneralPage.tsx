import { Link, useNavigate } from 'react-router'
import { Button } from '@/components/ui/Button'
import { Card, PageHeader } from '@/components/ui/Card'
import { Icon } from '@/components/ui/Icon'
import { useToast } from '@/components/ui/useToast'
import { useCrearProductoGeneral } from '../api'
import { ProductoGeneralForm } from '../components/ProductoGeneralForm'
import { toCrearPayload } from '../form'
import { PESTANA_PROPIOS } from '../rutas'

/** CU-19: el admin carga un producto en el catálogo general; con `propio`, lo carga un proveedor (CU-32). */
export function NuevoProductoGeneralPage({ basePath = '/admin/catalogo', propio = false }: { basePath?: string; propio?: boolean }) {
  const navigate = useNavigate()
  const toast = useToast()
  const crear = useCrearProductoGeneral()

  return (
    <>
      <Link to={propio ? PESTANA_PROPIOS : basePath} className="mb-3 inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-azul hover:underline">
        <Icon name="back" className="size-4" /> {propio ? 'Mis productos' : 'Catálogo'}
      </Link>
      <PageHeader
        title="Nuevo producto"
        description={
          propio
            ? 'Sale a la venta cuando la empresa le pone el precio a vendedores. Las fotos se agregan después.'
            : 'Los vendedores lo ven en el catálogo apenas lo guardás. Las fotos se agregan después.'
        }
      />
      <Card className="max-w-3xl p-5 sm:p-6">
        <ProductoGeneralForm
          propio={propio}
          formId="producto-general-form"
          onSubmit={async (values) => {
            const producto = await crear.mutateAsync(toCrearPayload(values))
            toast.success(propio ? `${producto.nombre} quedó cargado. Falta que la empresa le ponga precio.` : `${producto.nombre} quedó en el catálogo.`)
            navigate(`${basePath}/${producto._id}`, { replace: true })
          }}
          footer={({ isSubmitting }) => (
            <div className="flex flex-col-reverse gap-2 border-t border-linea pt-5 sm:flex-row sm:justify-end">
              <Button variant="secondary" disabled={isSubmitting} onClick={() => navigate(propio ? PESTANA_PROPIOS : basePath)}>
                Cancelar
              </Button>
              <Button type="submit" loading={isSubmitting}>
                Guardar producto
              </Button>
            </div>
          )}
        />
      </Card>
    </>
  )
}
