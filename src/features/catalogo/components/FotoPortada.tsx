import { cn } from '@/components/ui/cn'
import { Icon } from '@/components/ui/Icon'
import type { ProductoGeneral } from '../types'

/** Portada del producto (la primera foto) o un marcador si todavía no tiene fotos (CU-24). */
export function FotoPortada({ producto, className }: { producto: Pick<ProductoGeneral, 'nombre' | 'fotos'>; className?: string }) {
  const portada = producto.fotos[0]
  return (
    <div className={cn('grid shrink-0 place-items-center overflow-hidden rounded-xl bg-crema text-gris', className)}>
      {portada?.url ? (
        <img src={portada.url} alt={`Foto de ${producto.nombre}`} loading="lazy" className="size-full object-cover" />
      ) : (
        <Icon name="box" className="size-1/3 min-h-5 min-w-5" aria-hidden="true" />
      )}
    </div>
  )
}
