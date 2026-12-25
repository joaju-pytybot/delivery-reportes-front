import { apiFetch } from '@/lib/api/client'
import { comprimirFoto, ImagenError } from '@/lib/imagen'
import type { Pedido } from './types'

/** Tipos que acepta la API (el Content-Type queda firmado en la URL de subida). */
export const TIPOS_BOLETA = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const
export type TipoBoleta = (typeof TIPOS_BOLETA)[number]
/** Máximo por defecto de la API (BOLETA_MAX_BYTES). */
export const MAX_BOLETA_BYTES = 5 * 1024 * 1024
/** Lado mayor de la foto comprimida: alcanza para leer la boleta y pesa ~300-600 KB. */
const LADO_MAXIMO = 2000

export class BoletaError extends ImagenError {}

export interface UrlSubida {
  url: string
  key: string
  metodo: 'PUT'
  headers: Record<string, string>
  expiraEn: string
}

export interface UrlLectura {
  url: string
  contentType: string
  expiraEn: string
}

export const boletaApi = {
  pedirUrl: (id: string, body: { contentType: TipoBoleta; tamano: number }) =>
    apiFetch<UrlSubida>(`/pedidos/${id}/boleta/url-subida`, { method: 'POST', body }),
  confirmar: (id: string, key: string) => apiFetch<Pedido>(`/pedidos/${id}/boleta`, { method: 'PATCH', body: { key } }),
  ver: (id: string) => apiFetch<UrlLectura>(`/pedidos/${id}/boleta`),
}

/**
 * PUT directo a R2 con la URL firmada: sin el token de la API y con exactamente los headers
 * que devolvió la API. Devuelve el status para que quien llama pueda reintentar un 403 (URL vencida).
 */
export async function subirAR2({ url, metodo, headers }: UrlSubida, archivo: Blob) {
  const response = await fetch(url, { method: metodo, headers, body: archivo })
  return response.status
}

/**
 * Deja el archivo listo para subir: los PDF van tal cual (si no superan el máximo); las fotos
 * (incluidas HEIC del iPhone, si el navegador las puede abrir) se pasan a JPEG comprimido.
 */
export async function prepararBoleta(file: File): Promise<{ archivo: Blob; contentType: TipoBoleta }> {
  if (file.type === 'application/pdf') {
    if (file.size > MAX_BOLETA_BYTES) throw new BoletaError('El PDF supera el máximo de 5 MB.')
    return { archivo: file, contentType: 'application/pdf' }
  }
  if (!file.type.startsWith('image/') && !/\.(heic|heif)$/i.test(file.name)) {
    throw new BoletaError('Elegí una foto (JPG, PNG o WebP) o un PDF.')
  }
  return { archivo: await comprimirFoto(file, { lado: LADO_MAXIMO, maxBytes: MAX_BOLETA_BYTES }), contentType: 'image/jpeg' }
}
