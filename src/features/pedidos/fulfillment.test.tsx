import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type { ResumenVendedor } from '@/features/pedidos/api'
import { makePedido, makeProductoGeneral, makeUsuario, makeZona, paginated } from '@/test/fixtures'
import { renderApp } from '@/test/renderApp'
import { API, server } from '@/test/server'
import type { Pedido } from './types'

/** Venta de 99.000 con delivery de 30.000; el producto le cuesta 35.000 al vendedor y 14.200 a la empresa. */
const pedido = (extra: Partial<Pedido> = {}) =>
  makePedido({ totalVenta: 99000, costoDelivery: 30000, montoTotal: 129000, montoARendir: 99000, totalCosto: 35000, totalCostoCatalogo: 35000, costoFulfillment: 7500, ...extra })
const valor = (label: string) => screen.getByText(label).nextElementSibling

async function verDetalle(datos: Pedido, rol: 'ADMIN' | 'VENDEDOR') {
  server.use(http.get(`${API}/pedidos/:id`, () => HttpResponse.json(datos)))
  const vista = renderApp(`${rol === 'ADMIN' ? '/admin' : ''}/pedidos/${datos._id}`, { usuario: makeUsuario(rol) })
  await screen.findByText('Importes')
  return vista
}

describe('fulfillment en el detalle del pedido (CU-31)', () => {
  it('se descuenta de la ganancia del vendedor y se suma a la de la empresa', async () => {
    await verDetalle(pedido({ gananciaEmpresa: 20800 }), 'ADMIN')
    expect(valor('A rendir')).toHaveTextContent('99.000 Gs')
    expect(valor('Fulfillment')).toHaveTextContent('7.500 Gs')
    expect(valor('Ganancia')).toHaveTextContent('56.500 Gs')
    expect(valor('Margen de los productos')).toHaveTextContent('20.800 Gs')
    expect(valor('Ganancia empresa')).toHaveTextContent('28.300 Gs')
  })

  it('sin precio de compra la empresa gana solo el fulfillment', async () => {
    await verDetalle(pedido({ gananciaEmpresa: null }), 'ADMIN')
    expect(valor('Margen de los productos')).toHaveTextContent('—')
    expect(valor('Ganancia empresa')).toHaveTextContent('7.500 Gs')
  })

  it('el vendedor ve lo que se le cobra, y los pedidos anteriores siguen igual', async () => {
    const vista = await verDetalle(pedido(), 'VENDEDOR')
    expect(valor('Fulfillment')).toHaveTextContent('7.500 Gs')
    expect(valor('Ganancia')).toHaveTextContent('56.500 Gs')
    expect(screen.queryByText('Ganancia empresa')).not.toBeInTheDocument()
    vista.unmount()

    await verDetalle(pedido({ costoFulfillment: undefined }), 'VENDEDOR')
    expect(screen.queryByText('Fulfillment')).not.toBeInTheDocument()
    expect(valor('Ganancia')).toHaveTextContent('64.000 Gs')
  })
})

describe('fulfillment en el resumen del formulario (CU-31)', () => {
  const remera = makeProductoGeneral({ precioProveedor: 35000, precioSugerido: 99000 })
  const vendedor = makeUsuario('VENDEDOR', { costoFulfillment: 7500 })
  const otro = makeUsuario('VENDEDOR', { _id: '6737a1f0c2b4e8a1d4f00009', nombre: 'Marta Ruiz', costoFulfillment: 12000 })
  const resumen = () => within(screen.getByText('Resumen').closest('div')!.parentElement!)

  function preparar() {
    server.use(
      http.get(`${API}/zonas`, () => HttpResponse.json(paginated([makeZona()]))),
      http.get(`${API}/catalogo`, () => HttpResponse.json(paginated([remera]))),
      http.get(`${API}/catalogo/:id`, () => HttpResponse.json(remera)),
      http.get(`${API}/auth/me`, () => HttpResponse.json(vendedor)),
      http.get(`${API}/usuarios`, ({ request }) =>
        HttpResponse.json(paginated(new URL(request.url).searchParams.get('rol') === 'VENDEDOR' ? [vendedor, otro] : [])),
      ),
    )
  }
  async function agregarRemera(user: ReturnType<typeof renderApp>['user']) {
    await user.click(await screen.findByRole('button', { name: 'Agregar producto' }))
    await user.click(await screen.findByRole('button', { name: /^Remera/ }))
    await within(screen.getByRole('dialog')).findByLabelText('Cantidad')
    await user.click(screen.getByRole('button', { name: 'Agregar al pedido' }))
  }

  it('el vendedor lo ve descontado antes de crear el pedido', async () => {
    preparar()
    const { user } = renderApp('/pedidos/nuevo', { usuario: vendedor })
    await agregarRemera(user)
    expect(await resumen().findByText('7.500 Gs')).toBeInTheDocument()
    expect(resumen().getByText('Ganancia').nextElementSibling).toHaveTextContent('56.500 Gs')
  })

  it('el admin ve el del vendedor elegido, y ninguno si el pedido queda a su nombre', async () => {
    preparar()
    server.use(http.get(`${API}/auth/me`, () => HttpResponse.json(makeUsuario('ADMIN'))))
    const { user } = renderApp('/admin/pedidos/nuevo', { usuario: makeUsuario('ADMIN') })
    await agregarRemera(user)
    expect(resumen().getByText('Ganancia').nextElementSibling).toHaveTextContent('64.000 Gs')
    expect(resumen().queryByText('Fulfillment')).not.toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('¿A nombre de quién es el pedido?'), otro._id)
    expect(await resumen().findByText('12.000 Gs')).toBeInTheDocument()
    expect(resumen().getByText('Ganancia').nextElementSibling).toHaveTextContent('52.000 Gs')
  })
})

describe('el admin cambia el fulfillment de un vendedor (CU-31)', () => {
  const vendedor = makeUsuario('VENDEDOR')
  const conResumen = (fulfillment?: ResumenVendedor['fulfillment']): ResumenVendedor => ({
    vendedor: { _id: vendedor._id, nombre: vendedor.nombre, contacto: '', activo: true },
    fulfillment,
    pedidos: { creados: 0, enCurso: 0, entregados: 0, cancelados: 0 },
    pagos: { entregados: 0, pagados: 0, porPagar: 0, sinSaldo: 0 },
  })

  it('pone otro monto y puede volver al valor por defecto', async () => {
    let propio: number | null = null
    const enviados: unknown[] = []
    server.use(
      http.get(`${API}/pedidos/resumen-vendedor/:id`, () =>
        HttpResponse.json(conResumen({ porPedido: propio ?? 7500, porDefecto: 7500, personalizado: propio !== null })),
      ),
      http.patch(`${API}/usuarios/${vendedor._id}`, async ({ request }) => {
        const body = (await request.json()) as { costoFulfillment: number | null }
        enviados.push(body)
        propio = body.costoFulfillment
        return HttpResponse.json(vendedor)
      }),
    )
    const { user } = renderApp(`/admin/usuarios/${vendedor._id}`, { usuario: makeUsuario('ADMIN') })

    expect(await screen.findByText(/Es el valor por defecto/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cambiar el fulfillment' }))
    expect(screen.queryByRole('button', { name: /Volver al valor por defecto/ })).not.toBeInTheDocument()
    const monto = screen.getByLabelText('Monto por pedido')
    expect(monto).toHaveValue('7.500')
    await user.clear(monto)
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled()
    await user.type(monto, '12000{Enter}')
    expect(await screen.findByText(/Monto propio de este vendedor/)).toBeInTheDocument()
    expect(screen.getByText('12.000 Gs')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Cambiar el fulfillment' }))
    await user.click(screen.getByRole('button', { name: /Volver al valor por defecto/ }))
    expect(await screen.findByText(/Es el valor por defecto/)).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByLabelText('Monto por pedido')).not.toBeInTheDocument())
    expect(enviados).toEqual([{ costoFulfillment: 12000 }, { costoFulfillment: null }])
  })

  it('con una API anterior no se muestra', async () => {
    server.use(http.get(`${API}/pedidos/resumen-vendedor/:id`, () => HttpResponse.json(conResumen())))
    renderApp(`/admin/usuarios/${vendedor._id}`, { usuario: makeUsuario('ADMIN') })
    await screen.findByRole('heading', { name: vendedor.nombre })
    expect(screen.queryByText('Fulfillment por pedido')).not.toBeInTheDocument()
  })
})
