import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type { GrupoDuplicado, PedidoDuplicado } from '@/features/pedidos/api'
import { makePedido, makeUsuario, paginated } from '@/test/fixtures'
import { renderApp } from '@/test/renderApp'
import { API, server } from '@/test/server'

const [A, B] = ['6737c000c2b4e8a1d4f00201', '6737c000c2b4e8a1d4f00202']
const RUTA = '/admin/pedidos/duplicados'
/** La primera prueba carga además el código de las pantallas. */
const PRIMERA_CARGA = { timeout: 5000 }

function pedido(overrides: Partial<PedidoDuplicado>): PedidoDuplicado {
  return {
    ...makePedido({ nombreCliente: 'Rosa Díaz' }),
    productos: [{ nombre: 'Lentes - Rojo', cantidad: 1, precioUnitario: 150000, catalogoId: '6767d000c2b4e8a1d4f00001' }],
    repartidor: null,
    reemplaza: [],
    ...overrides,
  }
}

function grupo(overrides: Partial<GrupoDuplicado> = {}): GrupoDuplicado {
  return {
    posible: false,
    mismoVendedor: false,
    productos: ['Lentes'],
    pedidos: [
      pedido({
        _id: A, numero: 61, vendedorNombre: 'María', estado: 'TOMADO', repartidorId: 'r1',
        repartidor: { nombre: 'Carlos Gómez', contacto: '0982 555 111' }, reemplaza: [B],
      }),
      pedido({ _id: B, numero: 64, vendedorNombre: 'Pedro', reemplaza: [A] }),
    ],
    ...overrides,
  }
}

/** La lista se vacía cuando `resuelto` es true, como después de resolver el grupo. */
function servir(datos: GrupoDuplicado[]) {
  const estado = { datos }
  server.use(http.get(`${API}/pedidos/duplicados`, () => HttpResponse.json({ datos: estado.datos, total: estado.datos.length })))
  return estado
}
const admin = { usuario: makeUsuario('ADMIN') }

describe('posibles duplicados (CU-33)', () => {
  it('Pedidos avisa cuántos hay y lleva a la lista; sin duplicados no dice nada', async () => {
    const estado = servir([grupo()])
    server.use(
      http.get(`${API}/pedidos`, () => HttpResponse.json(paginated([]))),
      http.get(`${API}/usuarios`, () => HttpResponse.json(paginated([]))),
      http.get(`${API}/zonas`, () => HttpResponse.json(paginated([]))),
    )
    const { user, router, unmount } = renderApp('/admin/pedidos', admin)
    expect(await screen.findByText('Hay 1 posible pedido duplicado.', {}, PRIMERA_CARGA)).toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: 'Revisar' }))
    expect(router.state.location.pathname).toBe(RUTA)
    expect(await screen.findByRole('heading', { name: 'Posibles duplicados' })).toBeInTheDocument()
    unmount()

    estado.datos = []
    renderApp('/admin/pedidos', admin)
    expect(await screen.findByText('Todavía no hay pedidos')).toBeInTheDocument()
    expect(screen.queryByText(/duplicado/)).not.toBeInTheDocument()
  })

  it('se queda con uno: avisa que el otro ya fue tomado y lo cancela con el estado que se vio', async () => {
    const estado = servir([grupo()])
    let enviado: unknown
    server.use(
      http.post(`${API}/pedidos/duplicados/resolver`, async ({ request }) => {
        enviado = await request.json()
        estado.datos = []
        return HttpResponse.json({ cancelados: 1 })
      }),
    )
    const { user } = renderApp(RUTA, admin)
    await user.click(await screen.findByRole('button', { name: 'Quedarse con el pedido #64' }))
    const dialogo = within(screen.getByRole('dialog'))
    expect(dialogo.getByText(/El delivery ya lo tiene/)).toBeInTheDocument()
    expect(dialogo.getByText(/#61: Carlos Gómez/)).toBeInTheDocument()
    expect(dialogo.getByText(/se quedó con el pedido #64.*vuelven al stock/)).toBeInTheDocument()
    await user.click(dialogo.getByRole('button', { name: 'Cancelar #61' }))
    expect(await screen.findByText('No hay pedidos duplicados')).toBeInTheDocument()
    expect(enviado).toEqual({ conservar: B, cancelar: [{ id: A, estado: 'TOMADO' }] })
  })

  it('si los pedidos cambiaron, lo dice y vuelve a pedir la lista', async () => {
    const estado = servir([grupo()])
    server.use(
      http.post(`${API}/pedidos/duplicados/resolver`, () => {
        estado.datos = []
        return HttpResponse.json({ error: 'Los pedidos cambiaron; revise la lista y vuelva a intentarlo' }, { status: 409 })
      }),
    )
    const { user } = renderApp(RUTA, admin)
    await user.click(await screen.findByRole('button', { name: 'Quedarse con el pedido #61' }))
    expect(screen.queryByText(/El delivery ya lo tiene/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancelar #64' }))
    expect(await screen.findByText(/Los pedidos cambiaron/)).toBeInTheDocument()
    expect(await screen.findByText('No hay pedidos duplicados')).toBeInTheDocument()
  })

  it('marca el grupo como compras distintas', async () => {
    const estado = servir([grupo()])
    let enviado: unknown
    server.use(
      http.post(`${API}/pedidos/duplicados/descartar`, async ({ request }) => {
        enviado = await request.json()
        estado.datos = []
        return HttpResponse.json({ descartados: 2 })
      }),
    )
    const { user } = renderApp(RUTA, admin)
    await user.click(await screen.findByRole('button', { name: /Son compras distintas/ }))
    await user.click(screen.getByRole('button', { name: 'Sí, son distintas' }))
    await waitFor(() => expect(enviado).toEqual({ ids: [A, B] }))
    expect(await screen.findByText('No hay pedidos duplicados')).toBeInTheDocument()
  })

  it('un entregado solo puede reemplazar al que falta entregar, y distingue los "posibles" y los del mismo vendedor', async () => {
    servir([
      grupo({
        posible: true, mismoVendedor: true, productos: [],
        pedidos: [pedido({ _id: A, numero: 61 }), pedido({ _id: B, numero: 64, estado: 'ENTREGADO', entregadoAt: '2026-12-20T15:00:00.000Z', reemplaza: [A] })],
      }),
    ])
    renderApp(RUTA, admin)
    expect(await screen.findByRole('button', { name: 'Quedarse con el pedido #64' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Quedarse con el pedido #61' })).not.toBeInTheDocument()
    expect(screen.getByText('Posible')).toBeInTheDocument()
    expect(screen.getByText('Mismo vendedor')).toBeInTheDocument()
    expect(screen.getByText(/productos escritos a mano/)).toBeInTheDocument()
  })

  it('dice cuántos esperan la decisión y qué pasa con el que está en revisión', async () => {
    const [primero, segundo] = grupo().pedidos
    servir([grupo({ pedidos: [primero, { ...segundo, enRevision: true }] })])
    server.use(
      http.get(`${API}/pedidos`, () => HttpResponse.json(paginated([]))),
      http.get(`${API}/usuarios`, () => HttpResponse.json(paginated([]))),
      http.get(`${API}/zonas`, () => HttpResponse.json(paginated([]))),
    )
    const { user } = renderApp('/admin/pedidos', admin)
    expect(await screen.findByText('Hay 1 posible pedido duplicado. 1 pedido no sale hasta que decidas.')).toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: 'Revisar' }))
    await user.click(await screen.findByRole('button', { name: 'Quedarse con el pedido #64' }))
    expect(screen.getByText('En revisión')).toBeInTheDocument()
    expect(screen.getByText(/El #64 sale de revisión y pasa al delivery de su zona/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Volver' }))
    await user.click(screen.getByRole('button', { name: /Son compras distintas/ }))
    expect(screen.getByText(/Se entregan todos: #64 sale de revisión/)).toBeInTheDocument()
  })

  it('no es para vendedores', async () => {
    server.use(http.get(`${API}/pedidos`, () => HttpResponse.json(paginated([]))))
    const { router } = renderApp(RUTA, { usuario: makeUsuario('VENDEDOR') })
    await waitFor(() => expect(router.state.location.pathname).not.toBe(RUTA))
  })
})
