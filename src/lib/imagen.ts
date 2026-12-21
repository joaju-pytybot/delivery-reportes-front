/** Errores con un mensaje listo para mostrar (no hace falta traducirlos). */
export class ImagenError extends Error {}

export function cargarImagen(file: File) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('decode'))
    }
    img.src = url
  })
}

/** Reduce la imagen a `lado` px en su lado mayor y la pasa a JPEG. */
export function aJpeg(img: HTMLImageElement, lado: number, calidad: number) {
  const escala = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(img.naturalWidth * escala)
  canvas.height = Math.round(img.naturalHeight * escala)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new ImagenError('Tu navegador no pudo procesar la foto. Probá con otra imagen.')
  // Fondo blanco: un PNG con transparencia no queda negro al pasarlo a JPEG.
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new ImagenError('No se pudo comprimir la foto.'))), 'image/jpeg', calidad),
  )
}

/**
 * Foto lista para subir: JPEG comprimido de `lado` px como máximo (y, si aun así pesa más de
 * `maxBytes`, otro intento más chico). Acepta lo que el navegador pueda abrir, HEIC incluido.
 */
export async function comprimirFoto(file: File, { lado, maxBytes }: { lado: number; maxBytes: number }) {
  if (!file.type.startsWith('image/') && !/\.(heic|heif)$/i.test(file.name)) {
    throw new ImagenError('Elegí una foto (JPG, PNG o WebP).')
  }
  let img: HTMLImageElement
  try {
    img = await cargarImagen(file)
  } catch {
    throw new ImagenError('No pudimos abrir esa imagen (¿formato HEIC?). Probá sacando la foto desde la cámara o elegí un JPG.')
  }
  try {
    let archivo = await aJpeg(img, lado, 0.82)
    if (archivo.size > maxBytes) archivo = await aJpeg(img, Math.round(lado * 0.7), 0.7)
    if (archivo.size > maxBytes) throw new ImagenError('La foto es demasiado pesada aun comprimida. Probá con otra.')
    return archivo
  } finally {
    URL.revokeObjectURL(img.src)
  }
}
