import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { makeProductoGeneral, makeUsuario, paginated } from '@/test/fixtures'
import { renderApp } from '@/test/renderApp'
import { API, server } from '@/test/server'
import type { ProductoGeneral } from './types'

describe('catálogo general: admin (CU-19, CU-20)', () => {
  const admin = makeUsuario('ADMIN')

  it('lista los tres precios y el stock', async () => {
    server.use(http.get(`${API}/catalogo`, () => HttpResponse.json(paginated([makeProductoGeneral()]))))
    renderApp('/admin/catalogo', { usuario: admin })
    const fila = (await screen.findAllByText('Remera')).find((element) => element.closest('tr'))!.closest('tr')!
    expect(within(fila).getByText('25.000 Gs')).toBeInTheDocument()
    expect(within(fila).getByText('40.000 Gs')).toBeInTheDocument()
    expect(within(fila).getByText('90.000 Gs')).toBeInTheDocument()
    expect(within(fila).getByText('2 variantes')).toBeInTheDocument()
  })

  it('crea un producto con variantes y va a su detalle', async () => {
    let body: unknown
    const creado = makeProductoGeneral({ _id: '6767d000c2b4e8a1d4f00099', nombre: 'Gorra' })
    server.use(
      http.post(`${API}/catalogo`, async ({ request }) => {
        body = await request.json()
        return HttpResponse.json(creado, { status: 201 })
      }),
      http.get(`${API}/catalogo/:id`, () => HttpResponse.json(creado)),
    )
    const { user, router } = renderApp('/admin/catalogo/nuevo', { usuario: admin })

    await user.type(await screen.findByLabelText('Nombre'), 'Gorra')
    await user.type(screen.getByLabelText('Precio de compra'), '25000')
    await user.type(screen.getByLabelText('Precio a vendedores'), '40000')
    await user.click(screen.getByRole('button', { name: 'Guardar producto' }))
    // Sin el sugerido no se envía.
    expect(await screen.findByText('Ingresá el precio sugerido')).toBeInTheDocument()
    expect(body).toBeUndefined()

    await user.type(screen.getByLabelText('Precio sugerido'), '90000')
    expect(screen.getByText(/La empresa gana/)).toHaveTextContent('15.000 Gs')
    await user.click(screen.getByRole('radio', { name: /Con variantes/ }))
    await user.type(screen.getByLabelText('Variante 1'), 'Rojo / M')
    await user.clear(screen.getAllByLabelText('Stock')[0])
    await user.type(screen.getAllByLabelText('Stock')[0], '5')
    await user.click(screen.getByRole('button', { name: /Agregar variante/ }))
    await user.type(screen.getByLabelText('Variante 2'), 'Rojo / L')
    await user.click(screen.getByRole('button', { name: 'Guardar producto' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/catalogo/6767d000c2b4e8a1d4f00099'))
    expect(body).toEqual({
      nombre: 'Gorra',
      precioCompra: 25000,
      precioProveedor: 40000,
      precioSugerido: 90000,
      variantes: [
        { nombre: 'Rojo / M', stock: 5 },
        { nombre: 'Rojo / L', stock: 0 },
      ],
    })
  })

  it('suma y resta stock con ajustes, y muestra el 409 de stock insuficiente', async () => {
    let producto: ProductoGeneral = makeProductoGeneral()
    const ajustes: unknown[] = []
    server.use(
      http.get(`${API}/catalogo/:id`, () => HttpResponse.json(producto)),
      http.post(`${API}/catalogo/:id/variantes/:varianteId/stock`, async ({ request, params }) => {
        const { ajuste } = (await request.json()) as { ajuste: number }
        ajustes.push({ varianteId: params.varianteId, ajuste })
        if (ajuste < -100) return HttpResponse.json({ error: 'No hay stock suficiente' }, { status: 409 })
        producto = { ...producto, variantes: producto.variantes.map((v) => (v._id === params.varianteId ? { ...v, stock: v.stock + ajuste } : v)) }
        return HttpResponse.json(producto)
      }),
    )
    const { user } = renderApp(`/admin/catalogo/${producto._id}`, { usuario: admin })

    await user.click(await screen.findByRole('button', { name: 'Sumar una unidad a Rojo / M' }))
    expect(await screen.findByText('6')).toBeInTheDocument()
    // Rojo / L está agotada: no se puede restar.
    expect(screen.getByRole('button', { name: 'Restar una unidad a Rojo / L' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Ajustar el stock de Rojo / M' }))
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByLabelText('Unidades'), '4')
    await user.click(within(dialog).getByRole('button', { name: /Restar/ }))
    expect(await screen.findByText('Restadas 4 unidades a Rojo / M.')).toBeInTheDocument()
    expect(ajustes).toEqual([
      { varianteId: '6767d000c2b4e8a1d4f00002', ajuste: 1 },
      { varianteId: '6767d000c2b4e8a1d4f00002', ajuste: -4 },
    ])
  })
})

describe('catálogo general: vendedor (CU-21)', () => {
  it('ve su costo y el sugerido, nunca el precio de compra, y las agotadas deshabilitadas', async () => {
    // Como la API: al vendedor no le llega precioCompra.
    const publico: ProductoGeneral = makeProductoGeneral()
    delete publico.precioCompra
    server.use(http.get(`${API}/catalogo`, () => HttpResponse.json(paginated([publico]))))
    renderApp('/catalogo', { usuario: makeUsuario('VENDEDOR') })

    expect(await screen.findByRole('link', { name: 'Remera' })).toHaveAttribute('href', '/catalogo/6767d000c2b4e8a1d4f00001')
    expect(screen.getByText('Tu costo').nextElementSibling).toHaveTextContent('40.000 Gs')
    expect(screen.getByText('Precio sugerido').nextElementSibling).toHaveTextContent('90.000 Gs')
    expect(screen.queryByText('25.000 Gs')).not.toBeInTheDocument()
    expect(screen.getByText('Rojo / L · agotada')).toHaveClass('line-through')
    // El catálogo de la empresa es el único: no hay lista propia ni forma de crear productos.
    expect(screen.queryByRole('link', { name: 'Mis productos' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Nuevo producto/ })).not.toBeInTheDocument()
  })

  it('las pantallas de productos por vendedor ya no existen, tampoco para el admin', async () => {
    const vendedor = renderApp('/productos', { usuario: makeUsuario('VENDEDOR') })
    expect(await screen.findByRole('heading', { name: /no encontr|no existe/i })).toBeInTheDocument()
    vendedor.unmount()
    renderApp('/admin/productos', { usuario: makeUsuario('ADMIN') })
    expect(await screen.findByRole('heading', { name: /no encontr|no existe/i })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Productos' })).not.toBeInTheDocument()
    // El admin carga los productos en el catálogo.
    for (const link of screen.getAllByRole('link', { name: 'Catálogo' })) expect(link).toHaveAttribute('href', '/admin/catalogo')
  })

  it('el delivery no tiene catálogo', async () => {
    const { router } = renderApp('/catalogo', { usuario: makeUsuario('REPARTIDOR') })
    await waitFor(() => expect(router.state.location.pathname).not.toBe('/catalogo'))
  })
})
