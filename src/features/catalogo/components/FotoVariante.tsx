import { useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { cn } from '@/components/ui/cn'
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog'
import { Icon } from '@/components/ui/Icon'
import { Spinner } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/useToast'
import { getErrorMessage } from '@/lib/api/client'
import { formatNumero } from '@/lib/format'
import { ImagenError } from '@/lib/imagen'
import { useQuitarFotoVariante, useSubirFotoVariante } from '../api'
import { VARIANTE_UNICA, type ProductoGeneral, type Variante } from '../types'

const marco = 'grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl'

/** Foto propia de la variante (CU-24) o un marcador. `alt` vacío: el nombre siempre está al lado. */
export function FotoVariante({ variante, className }: { variante: Variante; className?: string }) {
  return (
    <span className={cn(marco, 'bg-crema text-gris', className)}>
      {variante.foto?.url ? <img src={variante.foto.url} alt="" loading="lazy" className="size-full object-cover" /> : <Icon name="box" className="size-5" />}
    </span>
  )
}

function VerFotoDialog({ producto, variante, onClose, acciones }: { producto: ProductoGeneral; variante: Variante; onClose: () => void; acciones?: ReactNode }) {
  return (
    <Dialog
      open
      title={variante.nombre}
      description={`${producto.nombre} · ${variante.stock === 0 ? 'Agotada' : `${formatNumero(variante.stock)} en stock`}`}
      onClose={onClose}
      footer={
        <>
          {acciones}
          <Button variant="secondary" onClick={onClose}>
            Cerrar
          </Button>
        </>
      }
    >
      {variante.foto?.url && <img src={variante.foto.url} alt={`Foto de ${variante.nombre}`} className="mx-auto max-h-[55dvh] rounded-xl object-contain" />}
    </Dialog>
  )
}

/** Para el vendedor: la miniatura se toca para verla grande. */
export function FotoVarianteVendedor({ producto, variante }: { producto: ProductoGeneral; variante: Variante }) {
  const [abierta, setAbierta] = useState(false)
  if (!variante.foto?.url) return <FotoVariante variante={variante} />
  return (
    <>
      <button type="button" aria-label={`Ver la foto de ${variante.nombre}`} className="rounded-xl" onClick={() => setAbierta(true)}>
        <FotoVariante variante={variante} className={cn(variante.stock === 0 && 'opacity-60 grayscale')} />
      </button>
      {abierta && <VerFotoDialog producto={producto} variante={variante} onClose={() => setAbierta(false)} />}
    </>
  )
}

/** Para el admin: sin foto, el botón abre la cámara o la galería; con foto, la muestra para cambiarla o quitarla. */
export function FotoVarianteAdmin({ producto, variante }: { producto: ProductoGeneral; variante: Variante }) {
  const toast = useToast()
  const input = useRef<HTMLInputElement>(null)
  const subir = useSubirFotoVariante(producto._id, variante._id)
  const quitar = useQuitarFotoVariante(producto._id, variante._id)
  const [dialogo, setDialogo] = useState<'ver' | 'quitar' | null>(null)
  // "Único" no distingue nada: alcanza con las fotos del producto.
  if (producto.variantes.length === 1 && variante.nombre === VARIANTE_UNICA && !variante.foto) return null

  function elegir(file: File) {
    setDialogo(null)
    subir.mutate(file, {
      onSuccess: () => toast.success(`Foto de ${variante.nombre} guardada.`),
      onError: (error) => toast.error(error instanceof ImagenError ? error.message : getErrorMessage(error, 'No se pudo subir la foto. Probá de nuevo.')),
    })
  }

  return (
    <>
      <button
        type="button"
        aria-label={subir.isPending ? `Subiendo la foto de ${variante.nombre}` : variante.foto ? `Ver la foto de ${variante.nombre}` : `Agregar foto de ${variante.nombre}`}
        aria-busy={subir.isPending}
        disabled={subir.isPending}
        onClick={() => (variante.foto ? setDialogo('ver') : input.current?.click())}
        className="shrink-0 rounded-xl"
      >
        {subir.isPending ? (
          <span className={cn(marco, 'bg-crema')}>
            <Spinner />
          </span>
        ) : variante.foto ? (
          <FotoVariante variante={variante} />
        ) : (
          <span className={cn(marco, 'border-2 border-dashed border-linea text-gris hover:border-celeste hover:bg-celeste-50/40')}>
            <Icon name="camera" className="size-5" />
          </span>
        )}
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        data-variante={variante._id}
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) elegir(file)
        }}
      />
      {dialogo === 'ver' && (
        <VerFotoDialog
          producto={producto}
          variante={variante}
          onClose={() => setDialogo(null)}
          acciones={
            <>
              <Button variant="ghost" className="text-peligro hover:bg-peligro-50" onClick={() => setDialogo('quitar')}>
                Quitar
              </Button>
              <Button variant="secondary" onClick={() => input.current?.click()}>
                Cambiar foto
              </Button>
            </>
          }
        />
      )}
      {dialogo === 'quitar' && (
        <ConfirmDialog
          open
          tone="danger"
          title={`¿Quitar la foto de ${variante.nombre}?`}
          description="Se borra y no se puede deshacer."
          confirmLabel="Quitar"
          loading={quitar.isPending}
          onClose={() => !quitar.isPending && setDialogo(null)}
          onConfirm={() =>
            quitar.mutate(undefined, {
              onSuccess: () => toast.success('Foto quitada.'),
              onError: (error) => toast.error(getErrorMessage(error)),
              onSettled: () => setDialogo(null),
            })
          }
        />
      )}
    </>
  )
}
