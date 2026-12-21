import { subirAR2, type UrlSubida } from '@/features/pedidos/boleta'
import { apiFetch } from '@/lib/api/client'
import { comprimirFoto, ImagenError } from '@/lib/imagen'
import type { ProductoGeneral } from './types'

/** CU-24: límites de la API (JPEG, PNG o WebP; 5 MB; 8 fotos por producto). */
export const MAX_FOTOS = 8
export const MAX_FOTO_BYTES = 5 * 1024 * 1024
/** Lado mayor de la foto comprimida: nítida en el detalle y liviana para el catálogo. */
const LADO_FOTO = 1600

export const fotosApi = {
  pedirUrl: (id: string, body: { contentType: 'image/jpeg'; tamano: number }) =>
    apiFetch<UrlSubida>(`/catalogo/${id}/fotos/url-subida`, { method: 'POST', body }),
  confirmar: (id: string, key: string) => apiFetch<ProductoGeneral>(`/catalogo/${id}/fotos`, { method: 'POST', body: { key } }),
  portada: (id: string, fotoId: string) => apiFetch<ProductoGeneral>(`/catalogo/${id}/fotos/${fotoId}/principal`, { method: 'POST' }),
  quitar: (id: string, fotoId: string) => apiFetch<ProductoGeneral>(`/catalogo/${id}/fotos/${fotoId}/quitar`, { method: 'POST' }),
}

/**
 * Sube una foto en tres pasos: pedir la URL firmada, PUT directo a R2 (sin el token de la API) y
 * confirmar con la key. Si R2 responde 403 (la URL venció) se pide otra una sola vez.
 */
export async function subirFoto(productoId: string, file: File, onEtapa?: (etapa: 'subiendo' | 'guardando') => void) {
  const archivo = await comprimirFoto(file, { lado: LADO_FOTO, maxBytes: MAX_FOTO_BYTES })
  for (let intento = 0; intento < 2; intento++) {
    const subida = await fotosApi.pedirUrl(productoId, { contentType: 'image/jpeg', tamano: archivo.size })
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
    return fotosApi.confirmar(productoId, subida.key)
  }
  throw new ImagenError('La subida venció. Probá de nuevo.')
}
