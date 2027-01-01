import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { ids, makeMovimiento, makeProductoGeneral, makeRentabilidad, makeUsuario, paginated } from '@/test/fixtures'
import { renderApp } from '@/test/renderApp'
import { API, server } from '@/test/server'
import type { ProductoGeneral } from './types'

const proveedor = makeUsuario('PROVEEDOR', { costoFulfillment: 7500 })
const admin = makeUsuario('ADMIN')
const BASE = '/proveedor/productos'
const termo = makeProductoGeneral({ nombre: 'Termo', proveedorId: ids.PROVEEDOR, proveedorNombre: proveedor.nombre, precioCompra: null, precioProveedor: 80000, precioSugerido: 120000, archivadoPorAdmin: false })

/** La API guarda lo último que se mandó, como la real. */
function conProducto(inicial: ProductoGeneral = termo) {
  const estado = { producto: inicial, enviados: [] as unknown[] }
  server.use(
    http.get(`${API}/catalogo/:id`, () => HttpResponse.json(estado.producto)),
    http.patch(`${API}/catalogo/:id`, async ({ request }) => {
      const body = (await request.json()) as Partial<ProductoGeneral>
      estado.enviados.push(body)
      estado.producto = { ...estado.producto, ...body }
      return HttpResponse.json(estado.producto)
    }),
  )
  return estado
}

describe('proveedores (CU-32): el perfil', () => {
  it('se elige al registrarse', async () => {
    let body: unknown
    server.use(
      http.post(`${API}/auth/register`, async ({ request }) => {
        body = await request.json()
        return HttpResponse.json({ usuario: { ...proveedor, activo: false, estadoCuenta: 'PENDIENTE' } }, { status: 201 })
      }),
    )
    const { user } = renderApp('/registro')
    await user.click(await screen.findByLabelText(/Proveedor/))
    await user.type(screen.getByLabelText('Nombre'), 'Distribuidora Sur')
    await user.type(screen.getByLabelText('Correo'), 'sur@example.com')
    await user.type(screen.getByLabelText('Contraseña'), 'UnaClaveSegura123')
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))
    expect(await screen.findByRole('heading', { name: 'Tu cuenta está esperando aprobación' })).toBeInTheDocument()
    expect(body).toEqual({ rol: 'PROVEEDOR', nombre: 'Distribuidora Sur', correo: 'sur@example.com', password: 'UnaClaveSegura123' })
  })

  it('entra a sus productos y su menú solo tiene lo suyo', async () => {
    server.use(http.get(`${API}/catalogo`, () => HttpResponse.json(paginated([termo]))))
    const { router } = renderApp('/', { usuario: proveedor })
    expect(await screen.findByRole('heading', { name: 'Mis productos' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe(BASE)
    const [menu] = screen.getAllByRole('navigation', { name: 'Principal' })
    expect(within(menu).getAllByRole('link').map((link) => link.textContent)).toEqual(['Mis productos', 'Mis ventas', 'Mi saldo'])
  })

  it.each(['/pedidos', '/pedidos/nuevo', '/catalogo', '/saldo', '/reportes', '/entregas', '/admin/catalogo', '/admin/saldos'])('no llega a %s', async (ruta) => {
    server.use(http.get(`${API}/catalogo`, () => HttpResponse.json(paginated([]))))
    const { router } = renderApp(ruta, { usuario: proveedor })
    await waitFor(() => expect(router.state.location.pathname).toBe(BASE))
  })

  it.each([makeUsuario('VENDEDOR'), makeUsuario('REPARTIDOR'), admin])('las pantallas del proveedor no son de $rol', async (usuario) => {
    server.use(http.get(`${API}/pedidos`, () => HttpResponse.json(paginated([]))))
    const { router } = renderApp(`${BASE}/nuevo`, { usuario })
    await waitFor(() => expect(router.state.location.pathname).not.toContain('/proveedor'))
  })

  it('un vendedor ya no puede cargar productos', async () => {
    server.use(http.get(`${API}/catalogo`, () => HttpResponse.json(paginated([termo]))))
    renderApp('/catalogo', { usuario: makeUsuario('VENDEDOR') })
    expect(await screen.findByText('Cargado por Distribuidora Sur')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Nuevo producto' })).not.toBeInTheDocument()
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
  })
})

describe('proveedores (CU-32): cargar y administrar', () => {
  it('pone su precio, ve lo que le queda y el producto sale a la venta sin decir su costo', async () => {
    let body: unknown
    conProducto()
    server.use(
      http.post(`${API}/catalogo`, async ({ request }) => {
        body = await request.json()
        return HttpResponse.json(termo, { status: 201 })
      }),
    )
    const { user, router } = renderApp(`${BASE}/nuevo`, { usuario: proveedor })
    await user.type(await screen.findByLabelText('Nombre'), 'Termo')
    await user.type(screen.getByLabelText('Tu precio'), '80000')
    expect(screen.getByText(/Por un pedido con una unidad te quedan/)).toHaveTextContent('te quedan 72.500 Gs: tu precio menos 7.500 Gs de fulfillment')
    await user.type(screen.getByLabelText('Precio sugerido'), '120000')
    expect(screen.getByText(/El vendedor gana/)).toHaveTextContent('40.000 Gs')
    await user.type(screen.getByLabelText(/Tu costo/), '50000')
    expect(screen.getByText(/Descontando tu costo/)).toHaveTextContent('ganás 22.500 Gs')
    await user.clear(screen.getByLabelText(/Tu costo/))
    await user.clear(screen.getByLabelText('Stock inicial'))
    await user.type(screen.getByLabelText('Stock inicial'), '5')
    await user.click(screen.getByRole('button', { name: 'Guardar producto' }))

    await waitFor(() => expect(router.state.location.pathname).toBe(`${BASE}/${termo._id}`))
    expect(body).toEqual({ nombre: 'Termo', precioProveedor: 80000, precioSugerido: 120000, stock: 5 })
    expect(await screen.findByText('Termo quedó en el catálogo.')).toBeInTheDocument()
  })

  it('avisa si el precio no cubre el fulfillment', async () => {
    const { user } = renderApp(`${BASE}/nuevo`, { usuario: proveedor })
    await user.type(await screen.findByLabelText('Tu precio'), '5000')
    expect(screen.getByRole('alert')).toHaveTextContent('Tu precio no cubre el fulfillment. Por un pedido con una sola unidad le deberías 2.500 Gs a la empresa')
  })

  it('sin su precio no se puede guardar', async () => {
    const { user } = renderApp(`${BASE}/nuevo`, { usuario: proveedor })
    await user.type(await screen.findByLabelText('Nombre'), 'Termo')
    await user.click(screen.getByRole('button', { name: 'Guardar producto' }))
    expect(await screen.findByText('Ingresá el precio para los vendedores')).toBeInTheDocument()
    expect(screen.queryByText('Ingresá el precio de compra')).not.toBeInTheDocument()
  })

  it('carga y borra su costo al editar', async () => {
    const estado = conProducto()
    const { user } = renderApp(`${BASE}/${termo._id}`, { usuario: proveedor })
    for (const costo of ['50000', '']) {
      await user.click(await screen.findByRole('button', { name: 'Editar' }))
      const dialog = await screen.findByRole('dialog')
      await user.clear(within(dialog).getByLabelText(/Tu costo/))
      if (costo) await user.type(within(dialog).getByLabelText(/Tu costo/), costo)
      await user.click(within(dialog).getByRole('button', { name: 'Guardar' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    }
    expect(estado.enviados).toEqual([{ precioCompra: 50000 }, { precioCompra: null }])
  })

  it('en su listado busca y filtra por estado, sin poder mirar los de otro', async () => {
    const queries: URLSearchParams[] = []
    server.use(
      http.get(`${API}/catalogo`, ({ request }) => {
        queries.push(new URL(request.url).searchParams)
        return HttpResponse.json(paginated([termo]))
      }),
      http.get(`${API}/catalogo/proveedores`, () => {
        throw new Error('El proveedor no pide quiénes son los otros')
      }),
    )
    const { user } = renderApp(BASE, { usuario: proveedor })
    expect(await screen.findByRole('table')).toBeInTheDocument()
    expect(screen.queryByLabelText('Cargado por')).not.toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Tu precio' })).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Mostrar'), 'archivados')
    await waitFor(() => expect(queries.at(-1)?.get('activo')).toBe('false'))
    expect(queries.every((query) => !query.has('proveedorId') && !query.has('mios') && !query.has('pendiente'))).toBe(true)
  })

  it.each([
    ['el proveedor', BASE, proveedor],
    ['el admin', '/admin/catalogo', admin],
  ])('%s suma stock sin costo: no es una compra de la empresa', async (_quien, base, usuario) => {
    let body: unknown
    conProducto()
    server.use(
      http.post(`${API}/catalogo/:id/variantes/:varianteId/compras`, async ({ request }) => {
        body = await request.json()
        return HttpResponse.json(termo, { status: 201 })
      }),
      http.get(`${API}/catalogo/:id/movimientos`, () => HttpResponse.json(paginated([makeMovimiento({ tipo: 'INGRESO', inversion: 0 })]))),
    )
    const { user } = renderApp(`${base}/${termo._id}`, { usuario })
    expect(await screen.findByRole('heading', { name: 'Historial de stock' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Corregir/ })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Sumar stock de Rojo / M' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).queryByLabelText('Costo por unidad')).not.toBeInTheDocument()
    await user.type(within(dialog).getByLabelText('Unidades'), '3')
    await user.click(within(dialog).getByRole('button', { name: 'Sumar stock' }))
    await waitFor(() => expect(body).toEqual({ unidades: 3 }))
  })

  it('ve la rentabilidad con su costo, y sin él le pide que lo cargue', async () => {
    const conCosto = makeRentabilidad({ consignacion: true, inversion: 500000, unidadesCompradas: 10, entregado: { unidades: 2, ingresos: 160000, ganancia: 60000, unidadesSinCosto: 0 }, resultado: -340000 })
    conProducto({ ...termo, precioCompra: 50000 })
    server.use(http.get(`${API}/catalogo/:id/rentabilidad`, () => HttpResponse.json(conCosto)))
    const { unmount } = renderApp(`${BASE}/${termo._id}`, { usuario: proveedor })
    expect(await screen.findByText('Faltan 340.000 Gs')).toBeInTheDocument()
    expect(screen.getByText('Ganancia total').nextElementSibling).toHaveTextContent('60.000 Gs')
    expect(screen.getByText('Te queda').nextElementSibling).toHaveTextContent('72.500 Gs')
    expect(screen.getByText('Tu ganancia').nextElementSibling).toHaveTextContent('22.500 Gs')
    unmount()

    conProducto()
    server.use(
      http.get(`${API}/catalogo/:id/rentabilidad`, () =>
        HttpResponse.json({ ...conCosto, inversion: null, resultado: null, entregado: { unidades: 2, ingresos: 160000, ganancia: 0, unidadesSinCosto: 2 } })),
    )
    renderApp(`${BASE}/${termo._id}`, { usuario: proveedor })
    expect(await screen.findByText(/Cargá tu costo por unidad/)).toBeInTheDocument()
    expect(screen.getByText('Ganancia total').nextElementSibling).toHaveTextContent('—')
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  })

  it('archiva y reactiva los suyos, salvo lo que archivó la empresa', async () => {
    const estado = conProducto()
    const { user, unmount } = renderApp(`${BASE}/${termo._id}`, { usuario: proveedor })
    await user.click(await screen.findByRole('button', { name: 'Archivar' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Archivar producto' }))
    await user.click(await screen.findByRole('button', { name: 'Reactivar' }))
    await waitFor(() => expect(estado.enviados).toEqual([{ activo: false }, { activo: true }]))
    unmount()

    conProducto({ ...termo, activo: false, archivadoPorAdmin: true })
    renderApp(`${BASE}/${termo._id}`, { usuario: proveedor })
    expect(await screen.findByText(/Lo archivó la empresa/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reactivar' })).not.toBeInTheDocument()
  })
})

describe('proveedores (CU-32): el admin en el catálogo', () => {
  it('ve quién cargó cada producto, filtra por él y ya no aprueba precios', async () => {
    const queries: string[] = []
    server.use(
      http.get(`${API}/catalogo/proveedores`, () => HttpResponse.json({ datos: [{ _id: ids.PROVEEDOR, nombre: 'Distribuidora Sur' }] })),
      http.get(`${API}/catalogo`, ({ request }) => {
        queries.push(new URL(request.url).searchParams.toString())
        return HttpResponse.json(paginated([makeProductoGeneral({ _id: '6767d000c2b4e8a1d4f00077' }), termo]))
      }),
    )
    const { user } = renderApp('/admin/catalogo', { usuario: admin })
    const tabla = await screen.findByRole('table')
    expect(within(tabla).getByText('Empresa')).toBeInTheDocument()
    expect(within(tabla).getByText('Distribuidora Sur')).toBeInTheDocument()
    await screen.findByRole('option', { name: 'Distribuidora Sur' })
    await user.selectOptions(screen.getByLabelText('Cargado por'), ids.PROVEEDOR)
    await waitFor(() => expect(queries.at(-1)).toContain(`proveedorId=${ids.PROVEEDOR}`))
    expect(queries.some((query) => query.includes('pendiente'))).toBe(false)
    expect(within(screen.getByLabelText('Mostrar')).getAllByRole('option').map((option) => option.textContent)).toEqual(['En venta', 'Archivados', 'Todos'])
  })

  it('ve el costo del proveedor y que la empresa gana el fulfillment, no un margen', async () => {
    conProducto({ ...termo, precioCompra: 50000 })
    const { user } = renderApp(`/admin/catalogo/${termo._id}`, { usuario: admin })
    expect((await screen.findByText('Costo del proveedor')).nextElementSibling).toHaveTextContent('50.000 Gs')
    expect(screen.getByText('Gana la empresa').nextElementSibling).toHaveTextContent('El fulfillment de cada pedido')
    await user.click(screen.getByRole('button', { name: 'Editar' }))
    const dialog = await screen.findByRole('dialog')
    // Aunque haya stock cargado, es un dato del proveedor: se puede cambiar.
    expect(within(dialog).getByLabelText(/Costo del proveedor/)).toBeEnabled()
    expect(within(dialog).queryByText(/La empresa gana/)).not.toBeInTheDocument()
  })
})

describe('proveedores (CU-32): quien vende', () => {
  it('ve quién cargó cada producto en el catálogo y puede filtrar', async () => {
    let creador: string | null = null
    server.use(
      http.get(`${API}/catalogo`, ({ request }) => {
        creador = new URL(request.url).searchParams.get('proveedorId')
        return HttpResponse.json(paginated([makeProductoGeneral({ _id: '6767d000c2b4e8a1d4f00077' }), termo]))
      }),
    )
    const { user } = renderApp('/catalogo', { usuario: makeUsuario('VENDEDOR') })
    expect(await screen.findByText('Cargado por Empresa')).toBeInTheDocument()
    expect(screen.getByText('Cargado por Distribuidora Sur')).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Cargado por'), 'empresa')
    await waitFor(() => expect(creador).toBe('empresa'))
  })

  it('ve quién lo cargó al elegir el producto en un pedido', async () => {
    let query = ''
    server.use(
      http.get(`${API}/catalogo`, ({ request }) => {
        query = new URL(request.url).searchParams.toString()
        return HttpResponse.json(paginated([termo]))
      }),
      http.get(`${API}/zonas`, () => HttpResponse.json(paginated([{ _id: 'z', nombre: 'Luque', costoDelivery: 1, activa: true }]))),
    )
    const { user } = renderApp('/pedidos/nuevo', { usuario: makeUsuario('VENDEDOR') })
    await user.click(await screen.findByRole('button', { name: 'Agregar producto' }))
    expect(await within(await screen.findByRole('dialog')).findByText('Cargado por Distribuidora Sur')).toBeInTheDocument()
    expect(query).toBe('activo=true&limite=20')
  })
})
