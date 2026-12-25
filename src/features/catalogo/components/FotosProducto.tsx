import { useRef, useState } from 'react'
import { Badge, CardSection } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/Dialog'
import { FormError } from '@/components/ui/Field'
import { Icon } from '@/components/ui/Icon'
import { useToast } from '@/components/ui/useToast'
import { getErrorMessage } from '@/lib/api/client'
import { ImagenError } from '@/lib/imagen'
import { usePortadaFoto, useQuitarFoto, useSubirFotos, type AvanceFotos } from '../api'
import { MAX_FOTOS } from '../fotos'
import type { FotoProducto, ProductoGeneral } from '../types'

const etapas: Record<AvanceFotos['etapa'], string> = { preparando: 'Preparando', subiendo: 'Subiendo', guardando: 'Guardando' }

function textoAvance({ actual, total, etapa }: AvanceFotos) {
  return total > 1 ? `${etapas[etapa]} ${actual} de ${total}…` : `${etapas[etapa]}…`
}

function mensaje(error: unknown) {
  return error instanceof ImagenError ? error.message : getErrorMessage(error, 'No se pudo subir la foto. Probá de nuevo.')
}

function Miniatura({ foto, alt, className }: { foto: FotoProducto; alt: string; className?: string }) {
  return foto.url ? (
    <img src={foto.url} alt={alt} loading="lazy" className={`aspect-square w-full rounded-lg object-cover ${className ?? ''}`} />
  ) : (
    <div className={`grid aspect-square w-full place-items-center rounded-lg bg-crema text-xs text-gris ${className ?? ''}`}>{alt}</div>
  )
}

/** Fotos del producto para el vendedor: la portada grande y el resto debajo. Sin fotos no muestra nada. */
export function FotosVendedor({ producto }: { producto: ProductoGeneral }) {
  if (producto.fotos.length === 0) return null
  const [portada, ...resto] = producto.fotos
  return (
    <div className="space-y-2">
      <Miniatura foto={portada} alt={`Foto de ${producto.nombre}`} className="rounded-2xl" />
      {resto.length > 0 && (
        <ul className="grid grid-cols-4 gap-2">
          {resto.map((foto, index) => (
            <li key={foto._id}>
              <Miniatura foto={foto} alt={`Foto ${index + 2} de ${producto.nombre}`} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** CU-24 (admin): subir fotos (hasta 8), elegir la portada y quitarlas. */
export function FotosAdmin({ producto }: { producto: ProductoGeneral }) {
  const toast = useToast()
  const input = useRef<HTMLInputElement>(null)
  const subir = useSubirFotos(producto._id)
  const portada = usePortadaFoto(producto._id)
  const quitar = useQuitarFoto(producto._id)
  const [quitando, setQuitando] = useState<{ foto: FotoProducto; numero: number } | null>(null)
  const libres = MAX_FOTOS - producto.fotos.length
  const error = subir.error ?? portada.error

  function elegir(files: File[]) {
    if (files.length === 0) return
    const aSubir = files.slice(0, libres)
    if (files.length > libres) toast.info(`Se suben ${aSubir.length === 1 ? 'solo 1' : `solo ${aSubir.length}`}: un producto admite hasta ${MAX_FOTOS} fotos.`)
    portada.reset()
    subir.mutate(aSubir, {
      onSuccess: () => toast.success(aSubir.length === 1 ? 'Foto agregada.' : `${aSubir.length} fotos agregadas.`),
    })
  }

  return (
    <CardSection
      title={`Fotos (${producto.fotos.length}/${MAX_FOTOS})`}
      action={
        <Button size="sm" variant="secondary" loading={subir.isPending} disabled={libres === 0} onClick={() => input.current?.click()}>
          {subir.avance ? (
            textoAvance(subir.avance)
          ) : (
            <>
              <Icon name="plus" className="size-4" /> Agregar fotos
            </>
          )}
        </Button>
      }
    >
      <input
        ref={input}
        type="file"
        // image/* deja elegir cámara o galería en el celular; todo se pasa a JPEG antes de subir.
        accept="image/*"
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const files = [...(event.target.files ?? [])]
          event.target.value = ''
          elegir(files)
        }}
      />
      <p className="sr-only" aria-live="polite">
        {subir.avance ? textoAvance(subir.avance) : ''}
      </p>
      {error && (
        <div className="mb-3">
          <FormError message={mensaje(error)} />
        </div>
      )}
      {producto.fotos.length === 0 ? (
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={subir.isPending}
          className="grid w-full place-items-center gap-2 rounded-xl border-2 border-dashed border-linea px-4 py-8 text-center text-sm text-gris hover:border-celeste hover:bg-celeste-50/40"
        >
          <Icon name="box" className="size-8" />
          <span>
            <span className="block font-semibold text-tinta">Todavía no tiene fotos</span>
            La primera que subas es la portada.
          </span>
        </button>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-2">
          {producto.fotos.map((foto, index) => (
            <li key={foto._id} className="space-y-1.5">
              <div className="relative">
                <Miniatura foto={foto} alt={`Foto ${index + 1} de ${producto.nombre}`} />
                {index === 0 && <Badge className="absolute top-1.5 left-1.5 bg-azul text-white">Portada</Badge>}
              </div>
              <div className="flex flex-wrap gap-1">
                {index > 0 && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="flex-1 px-1.5 text-xs whitespace-nowrap"
                    aria-label={`Usar la foto ${index + 1} como portada`}
                    loading={portada.isPending && portada.variables === foto._id}
                    disabled={portada.isPending || subir.isPending}
                    onClick={() => portada.mutate(foto._id, { onSuccess: () => toast.success('Portada actualizada.') })}
                  >
                    Hacer portada
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  className="flex-1 px-1.5 text-xs whitespace-nowrap text-peligro hover:bg-peligro-50"
                  aria-label={`Quitar la foto ${index + 1}`}
                  disabled={subir.isPending}
                  onClick={() => setQuitando({ foto, numero: index + 1 })}
                >
                  Quitar
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-gris">JPG, PNG o WebP. Se comprimen antes de subir. La primera es la portada que ven los vendedores.</p>
      {quitando && (
        <ConfirmDialog
          open
          tone="danger"
          title={`¿Quitar la foto ${quitando.numero}?`}
          description={quitando.numero === 1 && producto.fotos.length > 1 ? 'Es la portada: la siguiente pasa a serlo. Se borra y no se puede deshacer.' : 'Se borra y no se puede deshacer.'}
          confirmLabel="Quitar"
          loading={quitar.isPending}
          onClose={() => !quitar.isPending && setQuitando(null)}
          onConfirm={() =>
            quitar.mutate(quitando.foto._id, {
              onSuccess: () => toast.success('Foto quitada.'),
              onError: (err) => toast.error(getErrorMessage(err)),
              onSettled: () => setQuitando(null),
            })
          }
        />
      )}
    </CardSection>
  )
}
