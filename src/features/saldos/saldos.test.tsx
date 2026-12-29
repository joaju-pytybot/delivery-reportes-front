import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { makePedido, makeUsuario, paginated } from '@/test/fixtures'
import { renderApp } from '@/test/renderApp'
import { API, server } from '@/test/server'
import type { Saldos } from './api'

const HASTA = '2026-12-20T18:00:00.000Z'
const vendedor = makeUsuario('VENDEDOR')

function saldos(overrides: Partial<Saldos> = {}): Saldos {
  return {
    datos: [
      {
        vendedorId: vendedor._id,
        nombre: vendedor.nombre,
        contacto: vendedor.contacto,
        pedidos: 2,
        cobrado: 200000,
        delivery: 50000,
        montoARendir: 150000,
        costoCatalogo: 80000,
        saldo: 70000,
      },
      { vendedorId: '6737a1f0c2b4e8a1d4f00009', nombre: 'Marta Ruiz', contacto: '', pedidos: 1, cobrado: 0, delivery: 25000, montoARendir: -25000, costoCatalogo: 40000, saldo: -65000 },
    ],
    totales: { pedidos: 3, aPagar: 70000, aCobrar: 65000 },
    hasta: HASTA,
    liquidado: false,
    ...overrides,
  }
}

const entregado = (numero: number, extra: Parameters<typeof makePedido>[0] = {}) =>
  makePedido({
    _id: `6737c000c2b4e8a1d4f0010${numero}`,
    numero,
    estado: 'ENTREGADO',
    vendedorId: vendedor._id,
    vendedorNombre: vendedor.nombre,
    entregadoAt: '2026-12-19T15:00:00.000Z',
    liquidadoAt: null,
    ...extra,
  })

describe('saldos de vendedores (CU-23)', () => {
  it('el admin ve la tabla con los totales y entra al detalle de un vendedor', async () => {
    server.use(http.get(`${API}/reportes/saldos-vendedores`, () => HttpResponse.json(saldos())))
    const { user, router } = renderApp('/admin/saldos', { usuario: makeUsuario('ADMIN') })

    expect(await screen.findByText('A pagar a vendedores')).toBeInTheDocument()
    expect(screen.getAllByText('70.000 Gs').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Le debe a la empresa').length).toBeGreaterThan(0)
    await user.click(screen.getAllByRole('link', { name: vendedor.nombre })[0])
    expect(router.state.location.pathname).toBe(`/admin/saldos/${vendedor._id}`)
  })

  it('marca como pagado reenviando el hasta del reporte, y avisa lo entregado después del corte', async () => {
    const pedidos = [entregado(1, { montoARendir: 75000, totalCostoCatalogo: 40000 }), entregado(2, { montoARendir: 75000, totalCostoCatalogo: 40000 }), entregado(3, { entregadoAt: '2026-12-20T19:00:00.000Z' })]
    let body: Record<string, unknown> | undefined
    let query: URLSearchParams | undefined
    server.use(
      http.get(`${API}/reportes/saldos-vendedores`, ({ request }) => {
        const params = new URL(request.url).searchParams
        expect(params.get('vendedorId')).toBe(vendedor._id)
        return HttpResponse.json(saldos({ datos: [saldos().datos[0]] }))
      }),
      http.get(`${API}/pedidos`, ({ request }) => {
        query = new URL(request.url).searchParams
        return HttpResponse.json(paginated(pedidos))
      }),
      http.get(`${API}/usuarios`, () => HttpResponse.json(paginated([vendedor]))),
      http.post(`${API}/pedidos/liquidacion`, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ actualizados: 2 })
      }),
    )
    const { user } = renderApp(`/admin/saldos/${vendedor._id}`, { usuario: makeUsuario('ADMIN') })

    expect(await screen.findByRole('heading', { name: `Saldo de ${vendedor.nombre}` })).toBeInTheDocument()
    expect(await screen.findByText('La empresa le debe')).toBeInTheDocument()
    expect(query?.get('vendedorId')).toBe(vendedor._id)
    expect(query?.get('liquidado')).toBe('false')
    // #3 se entregó después de mirar el reporte: no entra en este pago.
    const tercero = screen.getByRole('link', { name: '#3' }).closest('li')!
    expect(within(tercero).getByText('Después del corte')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Marcar como pagado/ }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText(/La empresa le debe 70.000 Gs por 2 pedidos entregados/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Marcar como pagado' }))

    expect(await screen.findByText('2 pedidos marcados como pagado.')).toBeInTheDocument()
    // Con la fecha de hoy no se manda `fecha`: el servidor usa ahora.
    expect(body).toEqual({ vendedorId: vendedor._id, hasta: HASTA, liquidado: true })
  })

  it('el vendedor ve el envío de un pedido no recibido restado de su saldo (CU-34)', async () => {
    const noRecibido = entregado(2, { estado: 'CANCELADO', entregadoAt: null, canceladoAt: '2026-12-20T15:00:00.000Z', noRecibidoAt: '2026-12-20T15:00:00.000Z', costoDelivery: 25000 })
    server.use(
      http.get(`${API}/reportes/saldos-vendedores`, () =>
        HttpResponse.json(saldos({ datos: [{ ...saldos().datos[0], pedidos: 2, noRecibidos: 1, saldo: 10000 }] }))),
      http.get(`${API}/pedidos`, () => HttpResponse.json(paginated([entregado(1, { montoARendir: 75000, totalCostoCatalogo: 40000 }), noRecibido]))),
    )
    renderApp('/saldo', { usuario: vendedor })

    const fila = (await screen.findByRole('link', { name: '#2' })).closest('li')!
    expect(within(fila).getByText('No recibido')).toBeInTheDocument()
    expect(within(fila).getByText(/envío − 25\.000 Gs: el delivery hizo el viaje/)).toBeInTheDocument()
    expect(within(fila).getByText('debés')).toBeInTheDocument()
    expect(screen.getByText('Pedidos no recibidos')).toBeInTheDocument()
  })

  describe('lo que espera la rendición del delivery', () => {
    const espera = entregado(4, { entregadoAt: '2027-01-05T15:00:00.000Z', rendidoAt: null, montoTotal: 100000, montoARendir: 75000, totalCostoCatalogo: 40000 })
    const fila = { ...saldos().datos[0], porRendir: { pedidos: 1, saldo: 35000 } }
    const conEspera = () =>
      server.use(
        http.get(`${API}/reportes/saldos-vendedores`, () =>
          HttpResponse.json(saldos({ datos: [fila], totales: { pedidos: 2, aPagar: 70000, aCobrar: 0, porRendir: { pedidos: 1, saldo: 35000 } } }))),
        http.get(`${API}/usuarios`, () => HttpResponse.json(paginated([vendedor]))),
        http.get(`${API}/pedidos`, ({ request }) => {
          const params = new URL(request.url).searchParams
          expect(params.get('vendedorId')).toBe(vendedor._id)
          return HttpResponse.json(paginated(params.get('saldoPorRendir') === 'true' ? [espera] : [entregado(1), entregado(2)]))
        }),
      )

    it('el admin lo ve aparte del total a pagar', async () => {
      conEspera()
      renderApp('/admin/saldos', { usuario: makeUsuario('ADMIN') })
      expect(await screen.findByText('1 pedido entregado espera la rendición:')).toBeInTheDocument()
      expect(screen.getAllByText('+ 1 por rendir').length).toBeGreaterThan(0)
      expect(screen.getByText('A pagar a vendedores').parentElement).toHaveTextContent('70.000 Gs')
    })

    it('en el detalle se lista sin casilla: no se puede pagar', async () => {
      conEspera()
      renderApp(`/admin/saldos/${vendedor._id}`, { usuario: makeUsuario('ADMIN') })
      expect(await screen.findByRole('link', { name: '#4' })).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: 'Esperan la rendición' })).toBeInTheDocument()
      expect(screen.getByRole('checkbox', { name: 'Seleccionar #1' })).toBeInTheDocument()
      expect(screen.queryByRole('checkbox', { name: 'Seleccionar #4' })).not.toBeInTheDocument()
    })

    it('el vendedor entiende por qué una venta entregada no está en su saldo', async () => {
      conEspera()
      renderApp('/saldo', { usuario: vendedor })
      expect(await screen.findByRole('link', { name: '#4' })).toBeInTheDocument()
      expect(screen.getByText(/Entran en tu saldo cuando lo rinda/)).toBeInTheDocument()
      expect(screen.getByText('1 pedido entregado. Todavía no está en el saldo.')).toBeInTheDocument()
    })
  })

  it('liquida pedidos sueltos por ids con la fecha del pago', async () => {
    let body: Record<string, unknown> | undefined
    server.use(
      http.get(`${API}/reportes/saldos-vendedores`, () => HttpResponse.json(saldos({ datos: [saldos().datos[0]] }))),
      http.get(`${API}/pedidos`, () => HttpResponse.json(paginated([entregado(1), entregado(2)]))),
      http.get(`${API}/usuarios`, () => HttpResponse.json(paginated([vendedor]))),
      http.post(`${API}/pedidos/liquidacion`, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ actualizados: 1 })
      }),
    )
    const { user } = renderApp(`/admin/saldos/${vendedor._id}`, { usuario: makeUsuario('ADMIN') })

    await user.click(await screen.findByRole('checkbox', { name: 'Seleccionar #2' }))
    await user.click(screen.getByRole('button', { name: 'Marcar seleccionados' }))
    const dialog = screen.getByRole('dialog', { name: '¿Marcar 1 pedido como pagado?' })
    const fecha = within(dialog).getByLabelText('Fecha del pago')
    await user.clear(fecha)
    await user.type(fecha, '2026-11-30')
    await user.click(within(dialog).getByRole('button', { name: 'Marcar como pagado' }))

    await screen.findByText('1 pedido marcado como pagado.')
    expect(body).toEqual({ ids: [entregado(2)._id], liquidado: true, fecha: '2026-11-30' })
  })

  it('el historial agrupa por pago y deshace por ids', async () => {
    const pago = '2026-12-10T12:00:00.000Z'
    let body: Record<string, unknown> | undefined
    server.use(
      http.get(`${API}/reportes/saldos-vendedores`, ({ request }) => {
        expect(new URL(request.url).searchParams.get('liquidado')).toBe('true')
        return HttpResponse.json(saldos({ datos: [saldos().datos[0]], liquidado: true }))
      }),
      http.get(`${API}/pedidos`, () => HttpResponse.json(paginated([entregado(1, { liquidadoAt: pago }), entregado(2, { liquidadoAt: pago })]))),
      http.get(`${API}/usuarios`, () => HttpResponse.json(paginated([vendedor]))),
      http.post(`${API}/pedidos/liquidacion`, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ actualizados: 2 })
      }),
    )
    const { user } = renderApp(`/admin/saldos/${vendedor._id}?tab=liquidados`, { usuario: makeUsuario('ADMIN') })

    expect(await screen.findByText('Total liquidado')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Deshacer/ }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sí, deshacer' }))

    await screen.findByText('2 pedidos volvieron a pendiente.')
    expect(body).toEqual({ ids: [entregado(1)._id, entregado(2)._id], liquidado: false })
  })

  it('el vendedor ve su saldo sin poder liquidar', async () => {
    server.use(
      http.get(`${API}/reportes/saldos-vendedores`, ({ request }) => {
        // El vendedor no manda vendedorId: el servidor le devuelve el suyo.
        expect(new URL(request.url).searchParams.has('vendedorId')).toBe(false)
        return HttpResponse.json(saldos({ datos: [{ ...saldos().datos[0], saldo: -65000 }] }))
      }),
      http.get(`${API}/pedidos`, () => HttpResponse.json(paginated([entregado(1)]))),
    )
    renderApp('/saldo', { usuario: vendedor })

    expect(await screen.findByRole('heading', { name: 'Mi saldo' })).toBeInTheDocument()
    expect(await screen.findByText('Le debés a la empresa')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Marcar como pagado/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: '#1' })).toHaveAttribute('href', `/pedidos/${entregado(1)._id}`)
  })

  it('el delivery no tiene saldos', async () => {
    const { router } = renderApp('/saldo', { usuario: makeUsuario('REPARTIDOR') })
    await waitFor(() => expect(router.state.location.pathname).not.toBe('/saldo'))
  })
})
