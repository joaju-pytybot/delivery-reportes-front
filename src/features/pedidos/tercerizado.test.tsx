import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type { CargaDelivery } from '@/features/pedidos/api'
import { makePedido, makeUsuario, makeZona, paginated } from '@/test/fixtures'
import { renderApp } from '@/test/renderApp'
import { API, server } from '@/test/server'
import { consecuencias, describirCambio } from './cambioEstado'
import { esEnvioTercerizado, gananciaEnvio, puedePagarse } from './tercerizado'
import type { Pedido } from './types'

const delivery = makeUsuario('REPARTIDOR', { tercerizado: true })
const admin = { usuario: makeUsuario('ADMIN') }
const entregado = (extra: Partial<Pedido> = {}) =>
  makePedido({
    estado: 'ENTREGADO', repartidorId: delivery._id, entregadoAt: '2026-12-20T15:00:00.000Z',
    costoDelivery: 30000, tercerizado: true, pagoDelivery: 20000, pagoDeliveryAt: null, ...extra,
  })

describe('envío de un tercerizado (CU-28)', () => {
  it('la ganancia es el envío menos la tarifa, y sin tarifa no se conoce ni se puede pagar', () => {
    expect(gananciaEnvio(entregado())).toBe(10000)
    expect(gananciaEnvio(entregado({ pagoDelivery: 35000 }))).toBe(-5000)
    expect(gananciaEnvio(entregado({ pagoDelivery: null }))).toBeNull()
    expect(puedePagarse(entregado({ pagoDelivery: 0 }))).toBe(true)
    expect(puedePagarse(entregado({ pagoDelivery: null }))).toBe(false)
    expect(esEnvioTercerizado(entregado({ tercerizado: false }))).toBe(false)
    // CU-34: si el cliente no lo recibió, el viaje se paga igual; un cancelado común, no.
    expect(esEnvioTercerizado(entregado({ estado: 'CANCELADO', noRecibidoAt: '2026-12-20T15:00:00.000Z' }))).toBe(true)
    expect(esEnvioTercerizado(entregado({ estado: 'CANCELADO' }))).toBe(false)
  })

  it('avisa que cambiar el estado deshace el pago, y lo muestra en el historial', () => {
    const pagado = entregado({ pagoDeliveryAt: '2026-12-21T15:00:00.000Z' })
    expect(consecuencias(pagado, 'CANCELADO').join(' ')).toContain('Se deshace el pago del envío al delivery del 21/12/2026 (20.000 Gs).')
    const { detalles } = describirCambio({
      tipo: 'ASIGNACION', por: 'x', at: '2026-12-22T15:00:00.000Z', pagoDeliveryDeshecho: { at: '2026-12-21T15:00:00.000Z', por: 'x', monto: 20000 },
    })
    expect(detalles).toEqual(['Se deshizo el pago del envío al delivery del 21/12/2026 (20.000 Gs).'])
  })
})

describe('pantalla Deliverys con tercerizados', () => {
  const carga = (extra: Partial<CargaDelivery> = {}): CargaDelivery => ({
    repartidorId: delivery._id, nombre: 'Carlos Gómez', activo: true, total: 0, asignados: 0, tomados: 0, zonas: [],
    pendienteRendir: { pedidos: 5, monto: 750000 }, tercerizado: true, pendientePagar: { pedidos: 6, monto: 100000, sinTarifa: 1 }, ...extra,
  })
  const hasta = '2026-12-22T12:00:00.000Z'
  const resumen = (fila: () => CargaDelivery) =>
    http.get(`${API}/pedidos/resumen-deliverys`, () =>
      HttpResponse.json({ datos: [fila()], sinAsignar: { total: 0, asignados: 0, tomados: 0, zonas: [] }, hasta }))

  it('marca como pagado lo que se le debe, sin tocar la rendición', async () => {
    let body: unknown
    server.use(
      resumen(() => carga(body ? { pendientePagar: { pedidos: 0, monto: 0, sinTarifa: 0 } } : {})),
      http.post(`${API}/pedidos/pago-delivery`, async ({ request }) => {
        body = await request.json()
        return HttpResponse.json({ actualizados: 5 })
      }),
    )
    const { user } = renderApp('/admin/deliverys', admin)
    expect(await screen.findByText('100.000 Gs')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ver 6 envíos sin pagar de Carlos Gómez' })).toHaveAttribute(
      'href', `/admin/pedidos?envioPagado=false&repartidorId=${delivery._id}`)
    expect(screen.getByText(/1 pedido no suma/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ver desglose de los pagos a Carlos Gómez' })).toHaveAttribute('href', `/admin/deliverys/pagos?repartidorId=${delivery._id}`)

    await user.click(screen.getByRole('button', { name: /Marcar como pagado/ }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/5 envíos por 100\.000 Gs/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Sí, ya le pagué' }))

    expect(await screen.findByText('5 envíos marcados como pagados.')).toBeInTheDocument()
    expect(body).toEqual({ repartidorId: delivery._id, hasta, pagado: true })
    expect(await screen.findByText('No le debés ningún envío.')).toBeInTheDocument()
    expect(screen.getByText('750.000 Gs')).toBeInTheDocument()
  })

  it('el admin tilda a un delivery como tercerizado', async () => {
    let body: { tercerizado?: boolean } | undefined
    server.use(
      resumen(() => carga({ tercerizado: Boolean(body?.tercerizado), pendientePagar: { pedidos: 0, monto: 0, sinTarifa: 0 } })),
      http.patch(`${API}/usuarios/:id`, async ({ request, params }) => {
        expect(params.id).toBe(delivery._id)
        body = (await request.json()) as typeof body
        return HttpResponse.json(delivery)
      }),
    )
    const { user } = renderApp('/admin/deliverys', admin)
    const tilde = await screen.findByRole('checkbox', { name: /Es tercerizado/ })
    expect(tilde).not.toBeChecked()
    await user.click(tilde)
    expect(await screen.findByText(/es tercerizado: se le paga cada pedido/)).toBeInTheDocument()
    expect(body).toEqual({ tercerizado: true })
    await waitFor(() => expect(screen.getByRole('checkbox', { name: /Es tercerizado/ })).toBeChecked())
    expect(screen.getByText('Tercerizado')).toBeInTheDocument()
  })

  it('con una API anterior no muestra nada de tercerizados', async () => {
    server.use(resumen(() => carga({ tercerizado: undefined, pendientePagar: undefined })))
    renderApp('/admin/deliverys', admin)
    expect(await screen.findByText('750.000 Gs')).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: /Es tercerizado/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/Pendiente de pagarle|No le debés/)).not.toBeInTheDocument()
  })
})

describe('desglose de pagos a tercerizados', () => {
  it('lista cada envío sin pagar y suma los de todas las páginas; el que no tiene tarifa solo suma en lo cobrado', async () => {
    const otro = { ...delivery, _id: '6737a1f0c2b4e8a1d4f00077', nombre: 'Ramón Ruiz' }
    const pedidos = [
      entregado({ _id: '6737c000c2b4e8a1d4f00501', numero: 5, zonaNombre: 'Guarambaré', costoDelivery: 60000, pagoDelivery: 40000 }),
      entregado({
        _id: '6737c000c2b4e8a1d4f00502', numero: 6, zonaNombre: 'Areguá', costoDelivery: 45000, pagoDelivery: 30000, repartidorId: otro._id,
        estado: 'CANCELADO', entregadoAt: null, noRecibidoAt: '2026-12-29T15:00:00.000Z',
      }),
      entregado({ _id: '6737c000c2b4e8a1d4f00503', numero: 7, zonaNombre: 'Luque', costoDelivery: 40000, pagoDelivery: null }),
    ]
    const vacio = { total: 0, asignados: 0, tomados: 0, zonas: [] }
    server.use(
      http.get(`${API}/pedidos`, ({ request }) => {
        const params = new URL(request.url).searchParams
        expect(params.get('envioPagado')).toBe('false')
        // Dos páginas: el total no puede ser el de la primera.
        return HttpResponse.json({ datos: params.get('pagina') === '1' ? pedidos.slice(0, 2) : pedidos.slice(2), total: 3, pagina: 1, limite: 2 })
      }),
      http.get(`${API}/pedidos/resumen-deliverys`, () =>
        HttpResponse.json({ datos: [delivery, otro].map(({ _id, nombre }) => ({ ...vacio, repartidorId: _id, nombre, activo: true })), sinAsignar: vacio })),
    )
    const { user, router } = renderApp('/admin/deliverys/pagos', admin)

    const total = async () => (await screen.findByRole('rowheader', { name: /^Total/ })).closest('tr')!
    const fila = (await screen.findByRole('link', { name: '#5' })).closest('tr')!
    expect(within(fila).getByText('60.000 Gs')).toBeInTheDocument()
    expect(within(fila).getByText('40.000 Gs')).toBeInTheDocument()
    expect(within(screen.getByRole('link', { name: '#6' }).closest('tr')!).getByText('No recibido')).toBeInTheDocument()
    expect(within(screen.getByRole('link', { name: '#7' }).closest('tr')!).getByText('Sin tarifa')).toBeInTheDocument()
    expect(await total()).toHaveTextContent('Total · 3 pedidos145.000 Gs70.000 Gs')
    expect(screen.getByText(/1 pedido suma solo en lo cobrado/)).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Delivery'), 'Ramón Ruiz')
    expect(await total()).toHaveTextContent('Total · 1 pedido45.000 Gs30.000 Gs')
    expect(screen.queryByRole('link', { name: '#5' })).not.toBeInTheDocument()
    expect(router.state.location.search).toBe(`?repartidorId=${otro._id}`)
  })
})

describe('tarifa de tercerizados en la zona', () => {
  it('se carga, avisa si se pierde plata y se puede quitar', async () => {
    const bodies: unknown[] = []
    let zona = makeZona({ costoDelivery: 30000, costoTercerizado: null })
    server.use(
      http.get(`${API}/zonas`, () => HttpResponse.json(paginated([zona]))),
      http.get(`${API}/usuarios`, () => HttpResponse.json(paginated([]))),
      http.patch(`${API}/zonas/:id`, async ({ request }) => {
        const body = (await request.json()) as Partial<typeof zona>
        bodies.push(body)
        zona = { ...zona, ...body }
        return HttpResponse.json(zona)
      }),
    )
    const { user } = renderApp('/admin/zonas', admin)
    expect(await screen.findByText('Sin tarifa para tercerizados')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Editar' }))
    const campo = await screen.findByLabelText(/Costo delivery tercerizado/)
    await user.type(campo, '35000')
    expect(screen.getByText(/perdés 5\.000 Gs por pedido/)).toBeInTheDocument()
    await user.clear(campo)
    await user.type(campo, '20000')
    expect(screen.queryByText(/perdés/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('Pago al tercerizado: 20.000 Gs')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Editar' }))
    await user.clear(await screen.findByLabelText(/Costo delivery tercerizado/))
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('Sin tarifa para tercerizados')).toBeInTheDocument()
    expect(bodies).toEqual([{ costoTercerizado: 20000 }, { costoTercerizado: null }])
  })
})

describe('pedidos de tercerizados', () => {
  it('se filtran y se marcan como pagados desde el listado', async () => {
    const pedidos = [
      entregado({ _id: '6737c000c2b4e8a1d4f00501', numero: 81 }),
      entregado({ _id: '6737c000c2b4e8a1d4f00502', numero: 82, pagoDeliveryAt: '2026-12-21T15:00:00.000Z' }),
      entregado({ _id: '6737c000c2b4e8a1d4f00503', numero: 83, pagoDelivery: null }),
      entregado({ _id: '6737c000c2b4e8a1d4f00504', numero: 84, tercerizado: false, pagoDelivery: null }),
    ]
    let query: URLSearchParams | undefined
    let body: unknown
    server.use(
      http.get(`${API}/pedidos`, ({ request }) => {
        const params = new URL(request.url).searchParams
        if (params.get('limite') !== '1') query = params
        return HttpResponse.json(paginated(pedidos))
      }),
      http.get(`${API}/usuarios`, () => HttpResponse.json(paginated([delivery]))),
      http.get(`${API}/zonas`, () => HttpResponse.json(paginated([]))),
      http.post(`${API}/pedidos/pago-delivery`, async ({ request }) => {
        body = await request.json()
        return HttpResponse.json({ actualizados: 1 })
      }),
    )
    const { user } = renderApp('/admin/pedidos?estado=ENTREGADO&envioPagado=false', admin)
    expect(await screen.findAllByText('Envío sin pagar')).not.toHaveLength(0)
    expect(screen.getAllByText('Envío pagado 21/12/26')).not.toHaveLength(0)
    expect(screen.getAllByText('Envío sin tarifa')).not.toHaveLength(0)
    expect(query?.get('envioPagado')).toBe('false')
    expect(screen.getByLabelText('Pago a tercerizado')).toHaveValue('false')

    await user.click(screen.getByRole('checkbox', { name: 'Seleccionar todos los pedidos de la página' }))
    const barra = screen.getByRole('region', { name: 'Pedidos seleccionados' })
    expect(within(barra).getByText('A pagar a tercerizados: 20.000 Gs')).toBeInTheDocument()
    expect(within(barra).getByRole('button', { name: 'Desmarcar pago del envío (1)' })).toBeInTheDocument()
    const fecha = within(barra).getByLabelText('Fecha de rendición o pago')
    await user.clear(fecha)
    await user.type(fecha, '2026-12-15')
    await user.click(within(barra).getByRole('button', { name: 'Marcar envío como pagado (1)' }))
    expect(await screen.findByText('1 envío marcado como pagado.')).toBeInTheDocument()
    expect(body).toEqual({ ids: ['6737c000c2b4e8a1d4f00501'], pagado: true, fecha: '2026-12-15' })
  })

  it('el detalle del admin muestra el pago y la ganancia; el del vendedor, no', async () => {
    const pedido = entregado()
    server.use(
      http.get(`${API}/pedidos/:id`, () => HttpResponse.json(pedido)),
      http.get(`${API}/usuarios`, () => HttpResponse.json(paginated([delivery]))),
    )
    const { unmount } = renderApp(`/admin/pedidos/${pedido._id}`, admin)
    expect((await screen.findByText('Pago al tercerizado')).nextSibling).toHaveTextContent('20.000 Gs')
    expect(screen.getByText('Ganancia del envío').nextSibling).toHaveTextContent('10.000 Gs')
    expect(screen.getByText('Envío pagado al delivery')).toBeInTheDocument()
    unmount()
    renderApp(`/pedidos/${pedido._id}`, { usuario: makeUsuario('VENDEDOR') })
    expect(await screen.findByText('El delivery cobra')).toBeInTheDocument()
    expect(screen.queryByText(/tercerizado|Ganancia del envío|Envío pagado/i)).not.toBeInTheDocument()
  })

  it('al asignar a un tercerizado avisa si la zona no tiene tarifa', async () => {
    const pedido = makePedido()
    server.use(
      http.get(`${API}/pedidos/:id`, () => HttpResponse.json(pedido)),
      http.get(`${API}/usuarios`, () => HttpResponse.json(paginated([delivery]))),
      http.get(`${API}/zonas`, () => HttpResponse.json(paginated([makeZona({ costoTercerizado: null })]))),
    )
    const { user } = renderApp(`/admin/pedidos/${pedido._id}`, admin)
    const boton = await screen.findByRole('button', { name: 'Asignar delivery' })
    await waitFor(() => expect(boton).toBeEnabled())
    await user.click(boton)
    const dialog = await screen.findByRole('dialog')
    await user.selectOptions(within(dialog).getByLabelText('Delivery'), 'Carlos Gómez (tercerizado)')
    expect(await within(dialog).findByText(/Tobatí no tiene tarifa para tercerizados/)).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Guardar' })).toBeEnabled()
  })
})
