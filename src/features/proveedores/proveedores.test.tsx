import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { ids, makePedido, makeResumenProveedor, makeSaldosProveedores, makeUsuario, makeVenta, paginated } from '@/test/fixtures'
import { renderApp } from '@/test/renderApp'
import { API, server } from '@/test/server'
import type { ResumenProveedor, SaldosProveedores, VentaProveedor } from './api'
import { agruparPagos } from './venta'

const proveedor = makeUsuario('PROVEEDOR')
const admin = makeUsuario('ADMIN')
const SALDO_ADMIN = `/admin/saldos/proveedores/${ids.PROVEEDOR}`
const DETALLE = `/admin/usuarios/proveedores/${ids.PROVEEDOR}`

const espera = makeVenta({ _id: '6737c000c2b4e8a1d4f00202', numero: 72, pago: 'porRendir' })
const conEspera = () =>
  makeSaldosProveedores({
    datos: [{ ...makeSaldosProveedores().datos[0], porRendir: { pedidos: 1, saldo: 152500 } }],
    totales: { pedidos: 1, aPagar: 152500, aCobrar: 0, porRendir: { pedidos: 1, saldo: 152500 } },
  })

/** Registra lo que se pidió: el proveedor no indica de quién y el admin sí. */
function conApi({ saldos = makeSaldosProveedores(), resumen = makeResumenProveedor(), ventas = () => [makeVenta()] }: {
  saldos?: SaldosProveedores
  resumen?: ResumenProveedor
  ventas?: (params: URLSearchParams) => VentaProveedor[]
} = {}) {
  const pedidos = { saldos: [] as URLSearchParams[], resumen: [] as URLSearchParams[], ventas: [] as URLSearchParams[], pagos: [] as unknown[] }
  const params = (lista: URLSearchParams[], request: Request) => {
    const query = new URL(request.url).searchParams
    lista.push(query)
    return query
  }
  server.use(
    http.get(`${API}/proveedores/saldos`, ({ request }) => {
      params(pedidos.saldos, request)
      return HttpResponse.json(saldos)
    }),
    http.get(`${API}/proveedores/resumen`, ({ request }) => {
      params(pedidos.resumen, request)
      return HttpResponse.json(resumen)
    }),
    http.get(`${API}/proveedores/ventas`, ({ request }) => HttpResponse.json(paginated(ventas(params(pedidos.ventas, request))))),
    http.post(`${API}/proveedores/liquidacion`, async ({ request }) => {
      pedidos.pagos.push(await request.json())
      return HttpResponse.json({ actualizados: 1 })
    }),
    http.get(`${API}/usuarios/:id`, () => HttpResponse.json(proveedor)),
  )
  return pedidos
}

describe('agruparPagos', () => {
  it('junta las ventas de cada pago, del más nuevo al más viejo', () => {
    const viejo = '2026-12-10T12:00:00.000Z'
    const nuevo = '2026-12-20T12:00:00.000Z'
    const pagos = agruparPagos([makeVenta({ pagadoAt: viejo }), makeVenta({ pagadoAt: nuevo, saldo: 1000 }), makeVenta({ pagadoAt: nuevo, saldo: -500 }), makeVenta()])
    expect(pagos.map(({ pagadoAt, ventas, saldo }) => [pagadoAt, ventas.length, saldo])).toEqual([[nuevo, 2, 500], [viejo, 1, 152500]])
  })
})

describe('mis ventas (CU-32)', () => {
  it('ve pedidos, unidades, montos y estados, sin entrar al pedido ni saber de quién es', async () => {
    const api = conApi({
      ventas: () => [
        makeVenta(),
        makeVenta({ _id: 'b', numero: 70, estado: 'TOMADO', entregadoAt: null, pago: null }),
        makeVenta({ _id: 'c', numero: 69, estado: 'CANCELADO', noRecibido: true, entregadoAt: null, fulfillment: 0, saldo: 0, pago: null }),
      ],
    })
    renderApp('/proveedor/ventas', { usuario: proveedor })

    const fila = (await screen.findByText('#71')).closest('li')!
    expect(fila).toHaveTextContent('2 × Termo')
    expect(fila).toHaveTextContent('160.000 Gs · fulfillment − 7.500 Gs')
    expect(within(fila).getByText('152.500 Gs')).toBeInTheDocument()
    expect(within(fila).getByText('Por cobrar')).toBeInTheDocument()
    expect(within(fila).queryByRole('link')).not.toBeInTheDocument()
    expect(screen.getByText('#70').closest('li')).toHaveTextContent('Cuando se entregue')
    expect(screen.getByText('#69').closest('li')).toHaveTextContent('El stock volvió')

    expect(screen.getByText('Te queda').nextElementSibling).toHaveTextContent('225.000 Gs')
    expect(screen.getByText('Tu ganancia').nextElementSibling).toHaveTextContent('75.000 Gs')
    expect(api.ventas.concat(api.resumen).every((query) => !query.has('proveedorId'))).toBe(true)
  })

  it('sin costo cargado no inventa una ganancia', async () => {
    conApi({ resumen: makeResumenProveedor({ entregado: { unidades: 3, monto: 240000, fulfillment: 15000, neto: 225000, costo: 0, ganancia: 225000, unidadesSinCosto: 3 } }) })
    renderApp('/proveedor/ventas', { usuario: proveedor })
    expect(await screen.findByText(/Cargá tu costo en cada producto/)).toBeInTheDocument()
    expect(screen.queryByText('Tu ganancia')).not.toBeInTheDocument()
  })

  it('filtra por fechas del día calendario y por estado, y vuelve a la primera página', async () => {
    const api = conApi()
    const { user, router } = renderApp('/proveedor/ventas?hasta=2026-12-10&pagina=3', { usuario: proveedor })
    await screen.findByText('#71')
    expect(api.ventas.at(-1)?.get('pagina')).toBe('3')
    expect(new Date(api.resumen.at(-1)!.get('hasta')!).toISOString()).toBe('2026-12-11T03:00:00.000Z')
    await user.selectOptions(screen.getByLabelText('Estado'), 'noRecibido')
    await waitFor(() => expect(api.ventas.at(-1)?.get('estado')).toBe('noRecibido'))
    expect(api.ventas.at(-1)?.get('pagina')).toBe('1')
    expect(router.state.location.search).toBe('?hasta=2026-12-10&estado=noRecibido')
  })
})

describe('saldo de un proveedor (CU-32)', () => {
  it('el proveedor ve cuánto le deben y lo que espera la rendición, sin poder marcarlo', async () => {
    const api = conApi({ saldos: conEspera(), ventas: (params) => (params.get('pago') === 'porRendir' ? [espera] : [makeVenta()]) })
    renderApp('/proveedor/saldo', { usuario: proveedor })
    expect(await screen.findByText('La empresa te debe')).toBeInTheDocument()
    expect(await screen.findByText('Falta que rinda el delivery')).toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Marcar/ })).not.toBeInTheDocument()
    expect(api.saldos.every((query) => !query.has('proveedorId'))).toBe(true)
  })

  it('el admin paga con el hasta del reporte', async () => {
    const api = conApi()
    const { user } = renderApp(SALDO_ADMIN, { usuario: admin })
    expect(await screen.findByRole('heading', { name: 'Saldo de Distribuidora Sur' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Marcar como pagado/ }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/La empresa le debe 152.500 Gs por 1 pedido entregado/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Marcar como pagado' }))
    expect(await screen.findByText('1 pedido marcado como pagado.')).toBeInTheDocument()
    expect(api.pagos).toEqual([{ proveedorId: ids.PROVEEDOR, hasta: '2026-12-28T18:00:00.000Z', liquidado: true }])
    expect(api.saldos.every((query) => query.get('proveedorId') === ids.PROVEEDOR)).toBe(true)
  })

  it('el admin puede registrar un pago hecho otro día, pero no uno futuro', async () => {
    const api = conApi()
    const { user } = renderApp(SALDO_ADMIN, { usuario: admin })
    await user.click(await screen.findByRole('button', { name: /Marcar como pagado/ }))
    const dialog = within(await screen.findByRole('dialog'))
    fireEvent.change(dialog.getByLabelText('Fecha del pago'), { target: { value: '2999-01-01' } })
    expect(dialog.getByText('No puede ser una fecha futura')).toBeInTheDocument()
    expect(dialog.getByRole('button', { name: 'Marcar como pagado' })).toBeDisabled()
    fireEvent.change(dialog.getByLabelText('Fecha del pago'), { target: { value: '2026-12-20' } })
    await user.click(dialog.getByRole('button', { name: 'Marcar como pagado' }))
    await waitFor(() => expect(api.pagos).toEqual([{ proveedorId: ids.PROVEEDOR, hasta: '2026-12-28T18:00:00.000Z', liquidado: true, fecha: '2026-12-20' }]))
  })

  it('al pagar el único elegido la lista queda vacía y el aviso igual aparece; lo que espera no se puede elegir', async () => {
    let pagado = false
    const api = conApi({ saldos: conEspera(), ventas: (params) => (params.get('pago') === 'porRendir' ? [espera] : pagado ? [] : [makeVenta()]) })
    const { user } = renderApp(SALDO_ADMIN, { usuario: admin })
    expect(await screen.findByRole('link', { name: '#72' })).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: 'Seleccionar #72' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: 'Seleccionar #71' }))
    await user.click(screen.getByRole('button', { name: 'Marcar seleccionados' }))
    pagado = true
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Marcar como pagado' }))
    expect(await screen.findByText('No hay pedidos pendientes')).toBeInTheDocument()
    expect(await screen.findByText('1 pedido marcado como pagado.')).toBeInTheDocument()
    expect(api.pagos).toEqual([{ proveedorId: ids.PROVEEDOR, ids: [makeVenta()._id], liquidado: true }])
  })

  it('deshace un pago por sus pedidos', async () => {
    const api = conApi({ ventas: () => [makeVenta({ pago: 'pagado', pagadoAt: '2026-12-22T15:00:00.000Z' })] })
    const { user } = renderApp(`${SALDO_ADMIN}?tab=liquidados`, { usuario: admin })
    await user.click(await screen.findByRole('button', { name: /Deshacer/ }))
    await user.click(await screen.findByRole('button', { name: 'Sí, deshacer' }))
    expect(await screen.findByText('1 pedido volvió a pendiente.')).toBeInTheDocument()
    expect(api.pagos).toEqual([{ proveedorId: ids.PROVEEDOR, ids: [makeVenta()._id], liquidado: false }])
    expect(api.ventas.at(-1)?.get('pago')).toBe('pagado')
  })

  it('en Saldos el admin pasa de vendedores a proveedores y entra al detalle', async () => {
    conApi({ saldos: conEspera() })
    server.use(
      http.get(`${API}/reportes/saldos-vendedores`, () => HttpResponse.json({ datos: [], totales: { pedidos: 0, aPagar: 0, aCobrar: 0 }, hasta: '2026-12-28T18:00:00.000Z', liquidado: false })),
    )
    const { user, router } = renderApp('/admin/saldos', { usuario: admin })
    expect(await screen.findByRole('heading', { name: 'Saldos de vendedores' })).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Proveedores' }))
    expect((await screen.findByText('A pagar a proveedores')).nextElementSibling).toHaveTextContent('152.500 Gs')
    expect(screen.getByText('1 pedido entregado espera la rendición:')).toBeInTheDocument()
    await user.click(screen.getAllByRole('link', { name: /Distribuidora Sur/ })[0])
    expect(router.state.location.pathname).toBe(SALDO_ADMIN)
    await user.click(await screen.findByRole('link', { name: 'Saldos', current: false }))
    expect(await screen.findByRole('heading', { name: /Saldos de/ })).toBeInTheDocument()
  })
})

describe('el admin con un proveedor (CU-32)', () => {
  it('abre su detalle desde Usuarios y ve sus ventas con el vendedor', async () => {
    const api = conApi({ ventas: () => [makeVenta({ vendedorNombre: 'Luciano Benítez' })] })
    server.use(http.get(`${API}/usuarios`, () => HttpResponse.json(paginated([proveedor]))))
    const { user, router } = renderApp('/admin/usuarios', { usuario: admin })
    await user.click(await screen.findByRole('link', { name: /Ver detalle/ }))
    expect(router.state.location.pathname).toBe(DETALLE)
    expect(await screen.findByRole('heading', { name: 'Distribuidora Sur' })).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: '#71' })).toHaveAttribute('href', `/admin/pedidos/${makeVenta()._id}`)
    expect(screen.getByText(/vendió Luciano Benítez/)).toBeInTheDocument()
    expect(screen.getByText('Le queda').nextElementSibling).toHaveTextContent('225.000 Gs')
    expect(screen.getByRole('link', { name: 'Ver saldo' })).toHaveAttribute('href', SALDO_ADMIN)
    expect(screen.getByRole('link', { name: 'Ver sus productos' })).toHaveAttribute('href', `/admin/catalogo?proveedorId=${ids.PROVEEDOR}`)
    expect(api.resumen.concat(api.ventas, api.saldos).every((query) => query.get('proveedorId') === ids.PROVEEDOR)).toBe(true)
  })

  it('le cambia el fulfillment', async () => {
    let body: unknown
    conApi()
    server.use(
      http.patch(`${API}/usuarios/:id`, async ({ request }) => {
        body = await request.json()
        return HttpResponse.json(proveedor)
      }),
    )
    const { user } = renderApp(DETALLE, { usuario: admin })
    await user.click(await screen.findByRole('button', { name: 'Cambiar el fulfillment' }))
    const monto = within(await screen.findByRole('dialog')).getByLabelText('Monto por pedido')
    await user.clear(monto)
    await user.type(monto, '10000')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(body).toEqual({ costoFulfillment: 10000 }))
  })

  it('en un pedido ve la parte de cada proveedor y gana los dos fulfillment', async () => {
    const pedido = makePedido({
      productos: [{ nombre: 'Termo', cantidad: 1, precioUnitario: 120000, costoUnitario: 80000, catalogoId: 'c', varianteId: 'v', proveedorId: ids.PROVEEDOR, costoCompraUnitario: 50000 }],
      estado: 'ENTREGADO',
      repartidorId: ids.REPARTIDOR,
      totalCosto: 80000,
      totalCostoCatalogo: 80000,
      costoFulfillment: 7500,
      gananciaEmpresa: 0,
      proveedores: [{ proveedorId: ids.PROVEEDOR, monto: 80000, fulfillment: 7500, liquidadoAt: null, liquidadoPor: null }],
    })
    server.use(
      http.get(`${API}/pedidos/:id`, () => HttpResponse.json(pedido)),
      http.get(`${API}/usuarios`, ({ request }) => HttpResponse.json(paginated(new URL(request.url).searchParams.get('rol') === 'PROVEEDOR' ? [proveedor] : []))),
    )
    renderApp(`/admin/pedidos/${pedido._id}`, { usuario: admin })
    const enlace = await screen.findByRole('link', { name: 'Distribuidora Sur' })
    expect(enlace).toHaveAttribute('href', DETALLE)
    expect(enlace.closest('li')).toHaveTextContent('72.500 Gs')
    expect(enlace.closest('li')).toHaveTextContent('sin pagar')
    expect(screen.getByText('Fulfillment de proveedores').nextElementSibling).toHaveTextContent('7.500 Gs')
    expect(screen.getByText('Ganancia empresa').nextElementSibling).toHaveTextContent('15.000 Gs')
    expect(screen.getByText(/Costo del proveedor/)).toHaveTextContent('50.000 Gs')
  })

  it('de un pedido no recibido al proveedor no se le cobra ni se le paga', async () => {
    const pedido = makePedido({
      estado: 'CANCELADO',
      noRecibidoAt: '2026-12-21T15:00:00.000Z',
      costoFulfillment: 7500,
      gananciaEmpresa: 0,
      proveedores: [{ proveedorId: ids.PROVEEDOR, monto: 80000, fulfillment: 7500, liquidadoAt: null, liquidadoPor: null }],
    })
    server.use(http.get(`${API}/pedidos/:id`, () => HttpResponse.json(pedido)), http.get(`${API}/usuarios`, () => HttpResponse.json(paginated([proveedor]))))
    renderApp(`/admin/pedidos/${pedido._id}`, { usuario: admin })
    expect(await screen.findByText('El pedido no se entregó: no cobra ni paga nada.')).toBeInTheDocument()
    expect(screen.queryByText('Fulfillment de proveedores')).not.toBeInTheDocument()
  })
})
