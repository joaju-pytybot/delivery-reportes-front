import { screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { makeProductoGeneral, makeUsuario, makeZona, paginated } from '@/test/fixtures'
import { renderApp } from '@/test/renderApp'
import { API, server } from '@/test/server'
import type { FotoProducto, ProductoGeneral, Variante } from './types'

// jsdom no decodifica imágenes ni tiene canvas: la compresión se prueba en el navegador.
vi.mock('@/lib/imagen', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/imagen')>()),
  comprimirFoto: vi.fn(async (file: File) => new Blob([file.name], { type: 'image/jpeg' })),
}))

const R2 = 'https://fotos.r2.test/subida'
const admin = makeUsuario('ADMIN')
const foto = (n: number): FotoProducto => ({ _id: `6767d000c2b4e8a1d4f0010${n}`, contentType: 'image/jpeg', url: `https://fotos.r2.test/foto-${n}.jpg`, expiraEn: '2026-12-21T02:00:00.000Z' })

describe('fotos del catálogo (CU-24)', () => {
  it('el admin sube varias fotos: URL firmada, PUT directo a R2 y confirmación con la key', async () => {
    let producto: ProductoGeneral = makeProductoGeneral()
    const llamadas: string[] = []
    const pedidos: unknown[] = []
    let putHeaders: Headers | undefined
    server.use(
      http.get(`${API}/catalogo/:id`, () => HttpResponse.json(producto)),
      http.post(`${API}/catalogo/:id/fotos/url-subida`, async ({ request }) => {
        llamadas.push('url')
        pedidos.push(await request.json())
        const key = `catalogo/${producto._id}/foto-${pedidos.length}.jpg`
        return HttpResponse.json({ url: R2, key, metodo: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, expiraEn: '2026-12-21T00:05:00.000Z' }, { status: 201 })
      }),
      http.put(R2, ({ request }) => {
        llamadas.push('put')
        putHeaders = request.headers
        return new HttpResponse(null, { status: 200 })
      }),
      http.post(`${API}/catalogo/:id/fotos`, async ({ request }) => {
        const { key } = (await request.json()) as { key: string }
        llamadas.push(`confirmar ${key.split('/').pop()}`)
        producto = { ...producto, fotos: [...producto.fotos, foto(producto.fotos.length + 1)] }
        return HttpResponse.json(producto, { status: 201 })
      }),
    )
    const { user, container } = renderApp(`/admin/catalogo/${producto._id}`, { usuario: admin })

    expect(await screen.findByText('Todavía no tiene fotos')).toBeInTheDocument()
    const archivos = [new File(['a'], 'frente.jpg', { type: 'image/jpeg' }), new File(['bb'], 'espalda.png', { type: 'image/png' })]
    await user.upload(container.querySelector<HTMLInputElement>('input[type="file"][multiple]')!, archivos)

    expect(await screen.findByText('2 fotos agregadas.')).toBeInTheDocument()
    expect(llamadas).toEqual(['url', 'put', 'confirmar foto-1.jpg', 'url', 'put', 'confirmar foto-2.jpg'])
    // Siempre se pide como JPEG (se comprime antes) y con el tamaño real del archivo a subir.
    expect(pedidos).toEqual([
      { contentType: 'image/jpeg', tamano: 'frente.jpg'.length },
      { contentType: 'image/jpeg', tamano: 'espalda.png'.length },
    ])
    expect(putHeaders?.get('content-type')).toBe('image/jpeg')
    expect(putHeaders?.get('authorization')).toBeNull()
    expect(screen.getByText('Fotos (2/8)')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Foto 1 de Remera' })).toHaveAttribute('src', foto(1).url)
    expect(screen.getByText('Portada')).toBeInTheDocument()
  })

  it('elige la portada y quita una foto con confirmación', async () => {
    let producto = makeProductoGeneral({ fotos: [foto(1), foto(2)] })
    const llamadas: string[] = []
    server.use(
      http.get(`${API}/catalogo/:id`, () => HttpResponse.json(producto)),
      http.post(`${API}/catalogo/:id/fotos/:fotoId/principal`, ({ params }) => {
        llamadas.push(`portada ${String(params.fotoId)}`)
        producto = { ...producto, fotos: [foto(2), foto(1)] }
        return HttpResponse.json(producto)
      }),
      http.post(`${API}/catalogo/:id/fotos/:fotoId/quitar`, ({ params }) => {
        llamadas.push(`quitar ${String(params.fotoId)}`)
        producto = { ...producto, fotos: producto.fotos.filter((item) => item._id !== params.fotoId) }
        return HttpResponse.json(producto)
      }),
    )
    const { user } = renderApp(`/admin/catalogo/${producto._id}`, { usuario: admin })

    await user.click(await screen.findByRole('button', { name: 'Usar la foto 2 como portada' }))
    await screen.findByText('Portada actualizada.')
    expect(screen.getByRole('img', { name: 'Foto 1 de Remera' })).toHaveAttribute('src', foto(2).url)

    await user.click(screen.getByRole('button', { name: 'Quitar la foto 2' }))
    await user.click(within(screen.getByRole('dialog', { name: '¿Quitar la foto 2?' })).getByRole('button', { name: 'Quitar' }))
    await screen.findByText('Foto quitada.')
    expect(llamadas).toEqual([`portada ${foto(2)._id}`, `quitar ${foto(1)._id}`])
    expect(screen.getByText('Fotos (1/8)')).toBeInTheDocument()
  })

  it('muestra el error del servidor (p. ej. tope de 8 o almacenamiento sin configurar)', async () => {
    const producto = makeProductoGeneral()
    server.use(
      http.get(`${API}/catalogo/:id`, () => HttpResponse.json(producto)),
      http.post(`${API}/catalogo/:id/fotos/url-subida`, () => HttpResponse.json({ error: 'El almacenamiento de fotos no está configurado' }, { status: 503 })),
    )
    const { user, container } = renderApp(`/admin/catalogo/${producto._id}`, { usuario: admin })
    await screen.findByText('Todavía no tiene fotos')
    await user.upload(container.querySelector<HTMLInputElement>('input[type="file"][multiple]')!, new File(['a'], 'a.jpg', { type: 'image/jpeg' }))
    expect(await screen.findByText('El almacenamiento de fotos no está configurado')).toBeInTheDocument()
  })

  it('con 8 fotos no deja agregar más', async () => {
    const producto = makeProductoGeneral({ fotos: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ ...foto(n), _id: `6767d000c2b4e8a1d4f0011${n}` })) })
    server.use(http.get(`${API}/catalogo/:id`, () => HttpResponse.json(producto)))
    renderApp(`/admin/catalogo/${producto._id}`, { usuario: admin })
    expect(await screen.findByText('Fotos (8/8)')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Agregar fotos' })).toBeDisabled()
  })

  it('el vendedor ve las fotos sin poder cambiarlas', async () => {
    const producto = makeProductoGeneral({ fotos: [foto(1), foto(2)] })
    delete producto.precioCompra
    server.use(http.get(`${API}/catalogo/:id`, () => HttpResponse.json(producto)))
    renderApp(`/catalogo/${producto._id}`, { usuario: makeUsuario('VENDEDOR') })
    expect(await screen.findByRole('img', { name: 'Foto de Remera' })).toHaveAttribute('src', foto(1).url)
    expect(screen.getByRole('img', { name: 'Foto 2 de Remera' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Quitar|portada|Agregar fotos/ })).not.toBeInTheDocument()
  })
})

describe('foto de cada variante (CU-24)', () => {
  const lentes = (azul: Partial<Variante> = {}) =>
    makeProductoGeneral({
      nombre: 'Lentes',
      stockTotal: 6,
      variantes: [
        { _id: '6767d000c2b4e8a1d4f00021', nombre: 'Azul', stock: 4, activo: true, foto: null, ...azul },
        { _id: '6767d000c2b4e8a1d4f00022', nombre: 'Verde', stock: 2, activo: true, foto: null },
      ],
    })

  it('el admin la carga, la cambia y la quita desde la lista', async () => {
    let producto = lentes()
    const llamadas: string[] = []
    const guardar = (nueva: FotoProducto | null) => {
      producto = lentes({ foto: nueva })
      return HttpResponse.json(producto)
    }
    const base = `${API}/catalogo/:id/variantes/:varianteId/foto`
    server.use(
      http.get(`${API}/catalogo/:id`, () => HttpResponse.json(producto)),
      http.post(`${base}/url-subida`, ({ params }) => {
        llamadas.push(`url ${String(params.varianteId)}`)
        return HttpResponse.json({ url: R2, key: `k${llamadas.length}`, metodo: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, expiraEn: '2026-12-21T00:05:00.000Z' }, { status: 201 })
      }),
      http.put(R2, () => new HttpResponse(null, { status: 200 })),
      http.post(base, async ({ request }) => {
        llamadas.push(`guardar ${((await request.json()) as { key: string }).key}`)
        return guardar(foto(llamadas.length > 2 ? 2 : 1))
      }),
      http.post(`${base}/quitar`, () => {
        llamadas.push('quitar')
        return guardar(null)
      }),
    )
    const { user, container } = renderApp(`/admin/catalogo/${producto._id}`, { usuario: admin })
    const azul = producto.variantes[0]._id
    const archivo = () => container.querySelector<HTMLInputElement>(`input[data-variante="${azul}"]`)!

    await screen.findByRole('button', { name: 'Agregar foto de Azul' })
    await user.upload(archivo(), new File(['a'], 'azul.jpg', { type: 'image/jpeg' }))
    expect(await screen.findByText('Foto de Azul guardada.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Agregar foto de Verde' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Ver la foto de Azul' }))
    expect(within(screen.getByRole('dialog', { name: 'Azul' })).getByRole('img', { name: 'Foto de Azul' })).toHaveAttribute('src', foto(1).url)
    await user.upload(archivo(), new File(['b'], 'azul-2.jpg', { type: 'image/jpeg' }))
    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Ver la foto de Azul' }).querySelector('img')).toHaveAttribute('src', foto(2).url))

    await user.click(screen.getByRole('button', { name: 'Ver la foto de Azul' }))
    await user.click(within(screen.getByRole('dialog', { name: 'Azul' })).getByRole('button', { name: 'Quitar' }))
    await user.click(within(screen.getByRole('dialog', { name: '¿Quitar la foto de Azul?' })).getByRole('button', { name: 'Quitar' }))
    expect(await screen.findByRole('button', { name: 'Agregar foto de Azul' })).toBeInTheDocument()
    expect(llamadas).toEqual([`url ${azul}`, 'guardar k1', `url ${azul}`, 'guardar k3', 'quitar'])
  })

  it('avisa si no se pudo subir', async () => {
    const producto = lentes()
    server.use(
      http.get(`${API}/catalogo/:id`, () => HttpResponse.json(producto)),
      http.post(`${API}/catalogo/:id/variantes/:varianteId/foto/url-subida`, () => HttpResponse.json({ error: 'El almacenamiento de fotos no está configurado' }, { status: 503 })),
    )
    const { user, container } = renderApp(`/admin/catalogo/${producto._id}`, { usuario: admin })
    await screen.findByRole('button', { name: 'Agregar foto de Azul' })
    await user.upload(container.querySelector<HTMLInputElement>('input[data-variante]')!, new File(['a'], 'a.jpg', { type: 'image/jpeg' }))
    expect(await screen.findByText('El almacenamiento de fotos no está configurado')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Agregar foto de Azul' })).toBeEnabled()
  })

  it('el vendedor la ve al lado del nombre y el stock, sin poder cambiarla', async () => {
    const producto = lentes({ foto: foto(1) })
    delete producto.precioCompra
    server.use(http.get(`${API}/catalogo/:id`, () => HttpResponse.json(producto)))
    const { user } = renderApp(`/catalogo/${producto._id}`, { usuario: makeUsuario('VENDEDOR') })
    const fila = (await screen.findByText('Azul')).closest('li')!
    expect(within(fila).getByText('4 disponibles')).toBeInTheDocument()
    await user.click(within(fila).getByRole('button', { name: 'Ver la foto de Azul' }))
    const dialogo = screen.getByRole('dialog', { name: 'Azul' })
    expect(within(dialogo).getByRole('img', { name: 'Foto de Azul' })).toHaveAttribute('src', foto(1).url)
    expect(within(dialogo).queryByRole('button', { name: /Quitar|Cambiar/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Agregar foto/ })).not.toBeInTheDocument()
  })

  it('al vender se ve en la elección de la variante', async () => {
    const producto = lentes({ foto: foto(1) })
    server.use(
      http.get(`${API}/zonas`, () => HttpResponse.json(paginated([makeZona()]))),
      http.get(`${API}/catalogo/:id`, () => HttpResponse.json(producto)),
    )
    renderApp(`/pedidos/nuevo?catalogo=${producto._id}`, { usuario: makeUsuario('VENDEDOR') })
    const opcion = within(await screen.findByRole('dialog', { name: 'Agregar Lentes' })).getByRole('radio', { name: /Azul/ }).closest('label')!
    expect(opcion.querySelector('img')).toHaveAttribute('src', foto(1).url)
  })
})
