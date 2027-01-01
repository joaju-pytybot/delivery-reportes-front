import { screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type { ResumenVendedor } from '@/features/pedidos/api'
import { ids, makeUsuario, paginated } from '@/test/fixtures'
import { renderApp } from '@/test/renderApp'
import { API, server } from '@/test/server'

const vendedor = makeUsuario('VENDEDOR')
const ruta = `/admin/usuarios/${vendedor._id}`

function resumen(overrides: Partial<ResumenVendedor> = {}): ResumenVendedor {
  return {
    vendedor: { _id: vendedor._id, nombre: vendedor.nombre, contacto: '0981 123 456', activo: true },
    pedidos: { creados: 24, enCurso: 3, entregados: 19, cancelados: 2, noRecibidos: 1 },
    pagos: { entregados: 19, pagados: 14, porPagar: 4, sinSaldo: 1, noRecibidosPorPagar: 1 },
    ...overrides,
  }
}

describe('detalle de un vendedor (CU-30)', () => {
  it('se abre desde Usuarios; un administrador no tiene detalle', async () => {
    server.use(
      http.get(`${API}/usuarios`, () => HttpResponse.json(paginated([vendedor, makeUsuario('ADMIN')]))),
      http.get(`${API}/pedidos/resumen-vendedor/${vendedor._id}`, () => HttpResponse.json(resumen())),
    )
    const { user, router } = renderApp('/admin/usuarios', { usuario: makeUsuario('ADMIN') })

    const enlaces = await screen.findAllByRole('link', { name: /Ver detalle/ })
    expect(enlaces).toHaveLength(1)
    await user.click(enlaces[0])
    expect(router.state.location.pathname).toBe(ruta)
    expect(await screen.findByRole('heading', { name: vendedor.nombre })).toBeInTheDocument()
  })

  it('cuenta aparte los entregados que esperan la rendición del delivery', async () => {
    const pagos = { entregados: 3, pagados: 1, porPagar: 0, porRendir: 2, sinSaldo: 0 }
    server.use(http.get(`${API}/pedidos/resumen-vendedor/${vendedor._id}`, () => HttpResponse.json(resumen({ pagos }))))
    renderApp(ruta, { usuario: makeUsuario('ADMIN') })
    expect(await screen.findByRole('link', { name: /Esperan la rendición: 2/ })).toHaveAttribute('href', `/admin/saldos/${ids.VENDEDOR}`)
    expect(screen.getByRole('link', { name: 'Ver saldo' })).toBeInTheDocument()
  })

  it('cada número abre el listado filtrado, y los pagos llevan a Saldos', async () => {
    server.use(http.get(`${API}/pedidos/resumen-vendedor/${vendedor._id}`, () => HttpResponse.json(resumen())))
    renderApp(ruta, { usuario: makeUsuario('ADMIN') })

    const pedidos = `/admin/pedidos?vendedorId=${ids.VENDEDOR}`
    expect(await screen.findByRole('link', { name: 'Creados: 24' })).toHaveAttribute('href', pedidos)
    expect(screen.getByRole('link', { name: 'En curso: 3' })).toHaveAttribute('href', `${pedidos}&activos=true`)
    expect(screen.getByRole('link', { name: 'Entregados: 19' })).toHaveAttribute('href', `${pedidos}&estado=ENTREGADO`)
    expect(screen.getByRole('link', { name: 'Cancelados: 2' })).toHaveAttribute('href', `${pedidos}&estado=CANCELADO`)
    expect(screen.getByRole('link', { name: 'No recibidos: 1' })).toHaveAttribute('href', `${pedidos}&estado=NO_RECIBIDO`)
    expect(screen.getByRole('link', { name: 'No recibidos por cobrarle: 1' })).toHaveAttribute('href', `/admin/saldos/${ids.VENDEDOR}`)
    expect(screen.getByRole('link', { name: 'Por pagar: 4' })).toHaveAttribute('href', `/admin/saldos/${ids.VENDEDOR}`)
    expect(screen.getByRole('link', { name: 'Pagados: 14' })).toHaveAttribute('href', `/admin/saldos/${ids.VENDEDOR}?tab=liquidados`)
    expect(screen.getByText('Fuera de Saldos')).toBeInTheDocument()
  })

  it('filtra por fechas del día calendario y las lleva al listado', async () => {
    let query: URLSearchParams | undefined
    server.use(
      http.get(`${API}/pedidos/resumen-vendedor/${vendedor._id}`, ({ request }) => {
        query = new URL(request.url).searchParams
        return HttpResponse.json(resumen())
      }),
    )
    const { user } = renderApp(`${ruta}?desde=2026-12-01&hasta=2026-12-10`, { usuario: makeUsuario('ADMIN') })

    expect(await screen.findByRole('link', { name: 'Entregados: 19' })).toHaveAttribute(
      'href',
      `/admin/pedidos?vendedorId=${ids.VENDEDOR}&estado=ENTREGADO&desde=2026-12-01&hasta=2026-12-10`,
    )
    // `hasta` incluye el día elegido: la API lo recibe como el comienzo del siguiente.
    expect(new Date(query!.get('desde')!).toISOString()).toBe('2026-12-01T03:00:00.000Z')
    expect(new Date(query!.get('hasta')!).toISOString()).toBe('2026-12-11T03:00:00.000Z')

    await user.click(screen.getByRole('button', { name: 'Ver todo' }))
    await waitFor(() => expect(query!.has('desde')).toBe(false))
  })

  it('sin nada por pagar no ofrece pagar, y muestra el error de un vendedor inexistente', async () => {
    server.use(
      http.get(`${API}/pedidos/resumen-vendedor/${vendedor._id}`, () =>
        HttpResponse.json(resumen({ pagos: { entregados: 0, pagados: 0, porPagar: 0, sinSaldo: 0 } })),
      ),
    )
    const { unmount } = renderApp(ruta, { usuario: makeUsuario('ADMIN') })
    expect(await screen.findByText('Todavía no tiene pedidos entregados.')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Ver saldo' })).not.toBeInTheDocument()
    expect(screen.queryByText('Fuera de Saldos')).not.toBeInTheDocument()
    unmount()

    server.use(http.get(`${API}/pedidos/resumen-vendedor/${vendedor._id}`, () => HttpResponse.json({ error: 'Usuario no encontrado' }, { status: 404 })))
    renderApp(ruta, { usuario: makeUsuario('ADMIN') })
    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })
})
