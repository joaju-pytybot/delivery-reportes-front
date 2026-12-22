import { screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { makePedido, makeProductoGeneral, makeUsuario, makeZona, paginated } from '@/test/fixtures'
import { renderApp } from '@/test/renderApp'
import { API, server } from '@/test/server'

const zona = makeZona({ _id: '6737b000c2b4e8a1d4f00010', nombre: 'Luque', costoDelivery: 38000, requiereTransportadora: false })
const remera = makeProductoGeneral()

describe('pedido con productos del catálogo general (CU-22)', () => {
  it('"Vender" abre el formulario con el producto: elige variante y envía catalogoId y varianteId', async () => {
    let body: Record<string, unknown> | undefined
    let respuesta: 'stock' | 'ok' = 'stock'
    server.use(
      http.get(`${API}/zonas`, () => HttpResponse.json(paginated([zona]))),
      http.get(`${API}/catalogo/:id`, () => HttpResponse.json(remera)),
      http.post(`${API}/pedidos`, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>
        if (respuesta === 'stock') return HttpResponse.json({ error: 'No hay stock suficiente de Remera - Rojo / M (quedan 1)' }, { status: 409 })
        return HttpResponse.json(makePedido({ _id: '6737c000c2b4e8a1d4f00999', numero: 90 }), { status: 201 })
      }),
    )
    const { user, router } = renderApp(`/pedidos/nuevo?catalogo=${remera._id}`, { usuario: makeUsuario('VENDEDOR') })

    const dialog = await screen.findByRole('dialog', { name: 'Agregar Remera' })
    // Rojo / L está agotada: no se puede elegir.
    expect(within(dialog).getByRole('radio', { name: /Rojo \/ L/ })).toBeDisabled()
    await user.click(within(dialog).getByRole('radio', { name: /Rojo \/ M/ }))
    const cantidad = within(dialog).getByLabelText('Cantidad')
    await user.clear(cantidad)
    await user.type(cantidad, '6')
    expect(within(dialog).getByText('Quedan 5')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Agregar al pedido' })).toBeDisabled()
    await user.clear(cantidad)
    await user.type(cantidad, '2')
    await user.click(within(dialog).getByRole('button', { name: 'Agregar al pedido' }))

    // Queda en el pedido: nombre fijo, precio sugerido y costo de la empresa.
    expect(await screen.findByText('Remera - Rojo / M')).toBeInTheDocument()
    expect(screen.getByLabelText('Precio de venta')).toHaveValue('90.000')
    expect(screen.getByLabelText('Tu costo')).toHaveValue('40.000')

    await user.type(screen.getByLabelText('Nombre del cliente'), 'SR. LIMMO PIPO')
    await user.type(screen.getByLabelText('Contacto'), '0981 222 333')
    await user.selectOptions(screen.getByLabelText('Zona de entrega'), zona._id)
    await user.type(screen.getByLabelText(/Entrega: dirección o link/), 'Av. Principal 123, Luque')
    await user.click(screen.getByRole('button', { name: 'Crear pedido' }))

    // El 409 de stock se muestra tal cual y el pedido no se crea.
    expect(await screen.findByText(/No hay stock suficiente de Remera - Rojo \/ M \(quedan 1\)/)).toBeInTheDocument()
    expect(body?.productos).toEqual([{ catalogoId: remera._id, varianteId: remera.variantes[0]._id, cantidad: 2, precioUnitario: 90000 }])

    respuesta = 'ok'
    await user.click(screen.getByRole('button', { name: 'Crear pedido' }))
    await screen.findByText(/Pedido #90 creado/)
    expect(router.state.location.pathname).toBe('/pedidos/6737c000c2b4e8a1d4f00999')
  })

  it('el admin edita un pedido viejo: conserva la línea escrita a mano y lo nuevo sale del catálogo', async () => {
    const viejo = makePedido({ zonaId: zona._id, productos: [{ nombre: 'Router', cantidad: 2, precioUnitario: 155000, costoUnitario: 100000 }] })
    let body: Record<string, unknown> | undefined
    server.use(
      http.get(`${API}/zonas`, () => HttpResponse.json(paginated([zona]))),
      http.get(`${API}/pedidos/:id`, () => HttpResponse.json(viejo)),
      http.get(`${API}/catalogo`, () => HttpResponse.json(paginated([remera]))),
      http.get(`${API}/catalogo/:id`, () => HttpResponse.json(remera)),
      http.patch(`${API}/pedidos/:id`, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>
        return HttpResponse.json(viejo)
      }),
    )
    const { user } = renderApp(`/admin/pedidos/${viejo._id}/editar`, { usuario: makeUsuario('ADMIN') })

    expect(await screen.findByText('Fuera del catálogo')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: /Producto/ })).not.toBeInTheDocument()
    const cantidad = screen.getByLabelText('Cantidad')
    await user.clear(cantidad)
    await user.type(cantidad, '3')
    await user.click(screen.getByRole('button', { name: 'Agregar producto' }))
    await user.click(await screen.findByRole('button', { name: /^Remera/ }))
    await user.click(await screen.findByRole('button', { name: 'Agregar al pedido' }))
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    await screen.findByText('Cambios guardados.')
    expect(body).toEqual({
      productos: [
        { nombre: 'Router', cantidad: 3, precioUnitario: 155000, costoUnitario: 100000 },
        { catalogoId: remera._id, varianteId: remera.variantes[0]._id, cantidad: 1, precioUnitario: 90000 },
      ],
    })
  })

  it('el admin ve la ganancia de la empresa en el detalle ("—" si no hay precio de compra)', async () => {
    const conCatalogo = makePedido({
      productos: [{ nombre: 'Remera - Rojo / M', cantidad: 2, precioUnitario: 90000, costoUnitario: 40000, costoCompraUnitario: 25000, catalogoId: remera._id, varianteId: remera.variantes[0]._id }],
      gananciaEmpresa: 30000,
    })
    server.use(http.get(`${API}/pedidos/:id`, () => HttpResponse.json(conCatalogo)))
    const vista = renderApp(`/admin/pedidos/${conCatalogo._id}`, { usuario: makeUsuario('ADMIN') })
    expect((await screen.findByText('Ganancia empresa')).nextElementSibling).toHaveTextContent('30.000 Gs')
    const linea = screen.getByText('Compra 50.000 Gs').closest('li')!
    expect(within(linea).getByText('Catálogo')).toBeInTheDocument()
    vista.unmount()

    server.use(http.get(`${API}/pedidos/:id`, () => HttpResponse.json(makePedido())))
    renderApp(`/admin/pedidos/${conCatalogo._id}`, { usuario: makeUsuario('ADMIN') })
    expect((await screen.findByText('Ganancia empresa')).nextElementSibling).toHaveTextContent('—')
  })

  it('el vendedor no ve la ganancia de la empresa', async () => {
    server.use(http.get(`${API}/pedidos/:id`, () => HttpResponse.json(makePedido())))
    renderApp(`/pedidos/${makePedido()._id}`, { usuario: makeUsuario('VENDEDOR') })
    await screen.findByText('Importes')
    expect(screen.queryByText('Ganancia empresa')).not.toBeInTheDocument()
  })
})
