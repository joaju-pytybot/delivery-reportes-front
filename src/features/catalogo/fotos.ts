import { subirAR2, type UrlSubida } from '@/features/pedidos/boleta'
import { apiFetch } from '@/lib/api/client'
import { comprimirFoto, ImagenError } from '@/lib/imagen'
import type { ProductoGeneral } from './types'

/** CU-24: límites de la API (JPEG, PNG o WebP; 5 MB; 8 fotos por producto). */
export const MAX_FOTOS = 8
export const MAX_FOTO_BYTES = 5 * 1024 * 1024
/** Lado mayor de la foto comprimida: nítida en el detalle y liviana para el catálogo. */
const LADO_FOTO = 1600

/** Una variante tiene una sola foto propia: confirmar otra reemplaza la anterior. */
const ruta = (id: string, varianteId?: string) => (varianteId ? `/catalogo/${id}/variantes/${varianteId}/foto` : `/catalogo/${id}/fotos`)

/** Si hay que reservar el lugar de la foto en la lista: con una sola que la tenga, todas quedan alineadas. */
export const algunaConFoto = (producto: ProductoGeneral) => producto.variantes.some((variante) => variante.foto)

export const fotosApi = {
  pedirUrl: (destino: string, body: { contentType: 'image/jpeg'; tamano: number }) => apiFetch<UrlSubida>(`${destino}/url-subida`, { method: 'POST', body }),
  confirmar: (destino: string, key: string) => apiFetch<ProductoGeneral>(destino, { method: 'POST', body: { key } }),
  portada: (id: string, fotoId: string) => apiFetch<ProductoGeneral>(`/catalogo/${id}/fotos/${fotoId}/principal`, { method: 'POST' }),
  quitar: (id: string, fotoId: string) => apiFetch<ProductoGeneral>(`/catalogo/${id}/fotos/${fotoId}/quitar`, { method: 'POST' }),
  quitarDeVariante: (id: string, varianteId: string) => apiFetch<ProductoGeneral>(`${ruta(id, varianteId)}/quitar`, { method: 'POST' }),
}

/**
 * Sube una foto en tres pasos: pedir la URL firmada, PUT directo a R2 (sin el token de la API) y
 * confirmar con la key. Con `varianteId` es la foto de esa variante. Si R2 responde 403 (la URL venció) se pide otra una sola vez.
 */
export async function subirFoto(productoId: string, file: File, { varianteId, onEtapa }: { varianteId?: string; onEtapa?: (etapa: 'subiendo' | 'guardando') => void } = {}) {
  const destino = ruta(productoId, varianteId)
  const archivo = await comprimirFoto(file, { lado: LADO_FOTO, maxBytes: MAX_FOTO_BYTES })
  for (let intento = 0; intento < 2; intento++) {
    const subida = await fotosApi.pedirUrl(destino, { contentType: 'image/jpeg', tamano: archivo.size })
    onEtapa?.('subiendo')
    let status: number
    try {
      status = await subirAR2(subida, archivo)
    } catch {
      throw new ImagenError('No se pudo subir la foto. Revisá la conexión y probá de nuevo.')
    }
    if (status === 403 && intento === 0) continue
    if (status < 200 || status >= 300) throw new ImagenError('El almacenamiento rechazó la foto. Probá de nuevo.')
    onEtapa?.('guardando')
    return fotosApi.confirmar(destino, subida.key)
  }
  throw new ImagenError('La subida venció. Probá de nuevo.')
}
