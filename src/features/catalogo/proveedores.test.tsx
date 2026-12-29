import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { ids, makeMovimiento, makeProductoGeneral, makeRentabilidad, makeUsuario, paginated } from '@/test/fixtures'
import { renderApp } from '@/test/renderApp'
import { API, server } from '@/test/server'

const proveedor = makeUsuario('VENDEDOR', { puedeCargarProductos: true })
const pendiente = makeProductoGeneral({ nombre: 'Termo', proveedorId: ids.VENDEDOR, proveedorNombre: 'Luciano Benítez', precioCompra: 30000, precioProveedor: null })
const publicado = { ...pendiente, precioProveedor: 45000 }

describe('proveedores (CU-32): el permiso', () => {
  it('lo da el admin al editar un vendedor, y no existe para otros roles', async () => {
    let body: unknown
    const vendedor = makeUsuario('VENDEDOR')
    server.use(
      http.get(`${API}/usuarios`, () => HttpResponse.json(paginated([vendedor]))),
      http.patch(`${API}/usuarios/:id`, async ({ request }) => {
        body = await request.json()
        return HttpResponse.json(proveedor)
      }),
    )
    const { user } = renderApp('/admin/usuarios', { usuario: makeUsuario('ADMIN') })
    await user.click(await screen.findByRole('button', { name: 'Editar' }))
    const dialog = await screen.findByRole('dialog')
    await user.selectOptions(within(dialog).getByLabelText('Rol'), 'REPARTIDOR')
    expect(within(dialog).queryByRole('checkbox', { name: /Puede cargar productos/ })).not.toBeInTheDocument()
    await user.selectOptions(within(dialog).getByLabelText('Rol'), 'VENDEDOR')
    await user.click(within(dialog).getByRole('checkbox', { name: /Puede cargar productos/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(body).toEqual({ puedeCargarProductos: true }))
  })

  it('sin permiso no hay pantallas para cargar', async () => {
    server.use(http.get(`${API}/pedidos`, () => HttpResponse.json(paginated([]))))
    const { router } = renderApp('/catalogo/mios/nuevo', { usuario: makeUsuario('VENDEDOR') })
    await waitFor(() => expect(router.state.location.pathname).toBe('/pedidos'))
  })

  it('sin permiso el catálogo no tiene pestañas, tampoco entrando por la URL', async () => {
    let mios: string | null = null
    server.use(
      http.get(`${API}/catalogo`, ({ request }) => {
        mios = new URL(request.url).searchParams.get('mios')
        return HttpResponse.json(paginated([publicado]))
      }),
    )
    renderApp('/catalogo?ver=mios', { usuario: makeUsuario('VENDEDOR') })
    expect(await screen.findByText('Cargado por Luciano Benítez')).toBeInTheDocument()
    expect(mios).toBeNull()
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Nuevo producto' })).not.toBeInTheDocument()
  })
})

describe('proveedores (CU-32): cargar y administrar', () => {
  it('carga con su precio, sin precio a vendedores, y queda esperando', async () => {
    let body: unknown
    server.use(
      http.post(`${API}/catalogo`, async ({ request }) => {
        body = await request.json()
        return HttpResponse.json(pendiente, { status: 201 })
      }),
      http.get(`${API}/catalogo/:id`, () => HttpResponse.json(pendiente)),
      // La API no se la da al proveedor: la pantalla no la tiene que pedir.
      http.get(`${API}/catalogo/:id/rentabilidad`, () => {
        throw new Error('El proveedor no pide la rentabilidad')
      }),
    )
    const { user, router } = renderApp('/catalogo/mios/nuevo', { usuario: proveedor })
    await user.type(await screen.findByLabelText('Nombre'), 'Termo')
    expect(screen.queryByLabelText('Precio a vendedores')).not.toBeInTheDocument()
    await user.type(screen.getByLabelText('Tu precio'), '30000')
    await user.type(screen.getByLabelText('Precio sugerido'), '90000')
    await user.clear(screen.getByLabelText('Stock inicial'))
    await user.type(screen.getByLabelText('Stock inicial'), '5')
    await user.click(screen.getByRole('button', { name: 'Guardar producto' }))

    await waitFor(() => expect(router.state.location.pathname).toBe(`/catalogo/mios/${pendiente._id}`))
    expect(body).toEqual({ nombre: 'Termo', precioCompra: 30000, precioSugerido: 90000, stock: 5 })
    expect(await screen.findByText(/Todavía no está a la venta/)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Rentabilidad' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sumar stock de Rojo / M' })).toBeInTheDocument()
  })

  it.each([
    ['el proveedor', '/catalogo/mios', proveedor],
    ['el admin', '/admin/catalogo', makeUsuario('ADMIN')],
  ])('%s suma stock sin costo: está en consignación', async (_quien, base, usuario) => {
    let body: unknown
    server.use(
      http.get(`${API}/catalogo/:id`, () => HttpResponse.json(publicado)),
      http.post(`${API}/catalogo/:id/variantes/:varianteId/compras`, async ({ request }) => {
        body = await request.json()
        return HttpResponse.json(publicado, { status: 201 })
      }),
      http.get(`${API}/catalogo/:id/movimientos`, () => HttpResponse.json(paginated([makeMovimiento({ tipo: 'INGRESO', inversion: 0 })]))),
    )
    const { user } = renderApp(`${base}/${publicado._id}`, { usuario })
    expect(await screen.findByRole('heading', { name: 'Historial de stock' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Corregir/ })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Sumar stock de Rojo / M' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).queryByLabelText('Costo por unidad')).not.toBeInTheDocument()
    await user.type(within(dialog).getByLabelText('Unidades'), '3')
    await user.click(within(dialog).getByRole('button', { name: 'Sumar stock' }))
    await waitFor(() => expect(body).toEqual({ unidades: 3 }))
  })

  it('el admin ve qué le corresponde al proveedor, sin inversión', async () => {
    server.use(
      http.get(`${API}/catalogo/:id`, () => HttpResponse.json(publicado)),
      http.get(`${API}/catalogo/:id/rentabilidad`, () =>
        HttpResponse.json(makeRentabilidad({ consignacion: true, inversion: 0, conCompras: false, entregado: { unidades: 2, ingresos: 90000, ganancia: 30000, unidadesSinCosto: 0 } })),
      ),
    )
    renderApp(`/admin/catalogo/${publicado._id}`, { usuario: makeUsuario('ADMIN') })
    expect((await screen.findByText('Corresponde al proveedor')).nextElementSibling).toHaveTextContent('60.000 Gs')
    expect(screen.getByText('Ganancia de la empresa').nextElementSibling).toHaveTextContent('30.000 Gs')
    expect(screen.queryByText('Inversión total')).not.toBeInTheDocument()
  })

  it('en el catálogo tiene una pestaña con los suyos, y se vuelve a ella desde el producto', async () => {
    server.use(
      http.get(`${API}/catalogo`, ({ request }) =>
        HttpResponse.json(paginated(new URL(request.url).searchParams.get('mios') === 'true' ? [pendiente] : [makeProductoGeneral()])),
      ),
      http.get(`${API}/catalogo/:id`, () => HttpResponse.json(pendiente)),
    )
    const { user, router } = renderApp('/catalogo', { usuario: proveedor })
    expect(await screen.findByRole('link', { name: 'Remera' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Nuevo producto' })).toHaveAttribute('href', '/catalogo/mios/nuevo')
    expect(screen.queryByText('Esperando precio')).not.toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Mis productos' }))
    expect((await screen.findAllByText('Esperando precio')).length).toBeGreaterThan(0)
    expect(screen.queryByRole('link', { name: 'Remera' })).not.toBeInTheDocument()

    await user.click(screen.getAllByRole('link', { name: 'Termo' })[0])
    await waitFor(() => expect(router.state.location.pathname).toBe(`/catalogo/mios/${pendiente._id}`))
    await user.click(await screen.findByRole('link', { name: 'Mis productos' }))
    expect(await screen.findByRole('tab', { name: 'Mis productos' })).toHaveAttribute('aria-selected', 'true')
  })

  it('un producto ajeno se ve en el catálogo, no para administrarlo', async () => {
    server.use(http.get(`${API}/catalogo/:id`, () => HttpResponse.json(makeProductoGeneral())))
    const { router } = renderApp(`/catalogo/mios/${pendiente._id}`, { usuario: proveedor })
    await waitFor(() => expect(router.state.location.pathname).toBe(`/catalogo/${pendiente._id}`))
  })
})

describe('proveedores (CU-32): el admin pone precio', () => {
  it('avisa los pendientes, muestra quién los cargó y filtra por creador', async () => {
    const queries: string[] = []
    server.use(
      http.get(`${API}/catalogo/proveedores`, () => HttpResponse.json({ datos: [{ _id: ids.VENDEDOR, nombre: 'Luciano Benítez' }] })),
      http.get(`${API}/catalogo`, ({ request }) => {
        const params = new URL(request.url).searchParams
        queries.push(params.toString())
        return HttpResponse.json(paginated(params.get('pendiente') === 'true' ? [pendiente] : [makeProductoGeneral(), publicado]))
      }),
    )
    const { user } = renderApp('/admin/catalogo', { usuario: makeUsuario('ADMIN') })
    const tabla = await screen.findByRole('table')
    expect(within(tabla).getByText('Empresa')).toBeInTheDocument()
    expect(within(tabla).getByText('Luciano Benítez')).toBeInTheDocument()

    await screen.findByRole('option', { name: 'Luciano Benítez' })
    await user.selectOptions(screen.getByLabelText('Cargado por'), ids.VENDEDOR)
    await waitFor(() => expect(queries.some((query) => query.includes(`proveedorId=${ids.VENDEDOR}`))).toBe(true))

    expect(screen.getByText(/Hay 1 producto de un proveedor esperando/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Ver y poner precio' }))
    expect(screen.getByLabelText('Mostrar')).toHaveValue('pendientes')
    expect(await within(await screen.findByRole('table')).findByText('Esperando precio')).toBeInTheDocument()
  })

  it('al guardar el precio a vendedores lo publica', async () => {
    let body: unknown
    let actual = pendiente
    server.use(
      http.get(`${API}/catalogo/:id`, () => HttpResponse.json(actual)),
      http.patch(`${API}/catalogo/:id`, async ({ request }) => {
        body = await request.json()
        actual = publicado
        return HttpResponse.json(actual)
      }),
    )
    const { user } = renderApp(`/admin/catalogo/${pendiente._id}`, { usuario: makeUsuario('ADMIN') })
    await user.click(await screen.findByRole('button', { name: 'Poner precio' }))
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByLabelText('Precio a vendedores'), '45000')
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(body).toEqual({ precioProveedor: 45000 }))
    expect(await screen.findByRole('button', { name: 'Editar' })).toBeInTheDocument()
    expect(screen.queryByText('Esperando precio')).not.toBeInTheDocument()
  })
})

describe('proveedores (CU-32): quien vende', () => {
  it('ve quién cargó cada producto en el catálogo y puede filtrar', async () => {
    let creador: string | null = null
    server.use(
      http.get(`${API}/catalogo`, ({ request }) => {
        creador = new URL(request.url).searchParams.get('proveedorId')
        return HttpResponse.json(paginated([makeProductoGeneral({ _id: '6767d000c2b4e8a1d4f00077' }), publicado]))
      }),
    )
    const { user } = renderApp('/catalogo', { usuario: makeUsuario('VENDEDOR') })
    expect(await screen.findByText('Cargado por Empresa')).toBeInTheDocument()
    expect(screen.getByText('Cargado por Luciano Benítez')).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Cargado por'), 'empresa')
    await waitFor(() => expect(creador).toBe('empresa'))
  })

  it('ve quién lo cargó al elegir el producto en un pedido', async () => {
    let filtroPendiente: string | null = null
    server.use(
      http.get(`${API}/catalogo`, ({ request }) => {
        filtroPendiente = new URL(request.url).searchParams.get('pendiente')
        return HttpResponse.json(paginated([publicado]))
      }),
      http.get(`${API}/zonas`, () => HttpResponse.json(paginated([{ _id: 'z', nombre: 'Luque', costoDelivery: 1, activa: true }]))),
    )
    const { user } = renderApp('/pedidos/nuevo', { usuario: makeUsuario('VENDEDOR') })
    await user.click(await screen.findByRole('button', { name: 'Agregar producto' }))
    expect(await within(await screen.findByRole('dialog')).findByText('Cargado por Luciano Benítez')).toBeInTheDocument()
    expect(filtroPendiente).toBe('false')
  })
})
