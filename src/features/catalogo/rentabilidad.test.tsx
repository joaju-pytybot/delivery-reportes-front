import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { makeMovimiento, makeProductoGeneral, makeRentabilidad, makeUsuario, paginated } from '@/test/fixtures'
import { renderApp } from '@/test/renderApp'
import { API, server } from '@/test/server'
import { recuperacion } from './rentabilidad'
import type { Movimiento, ProductoGeneral, Rentabilidad } from './types'

describe('recuperacion', () => {
  const con = (ingresos: number, inversion = 500000, precioProveedor = 80000) => recuperacion({ inversion, entregado: { ingresos } }, { precioProveedor })

  it('compara la inversión con los ingresos, no con la ganancia', () => {
    expect(con(0)).toEqual({ recuperada: false, falta: 500000, aFavor: 0, porcentaje: 0, unidadesQueFaltan: 7 })
    expect(con(400000)).toMatchObject({ recuperada: false, falta: 100000, porcentaje: 80, unidadesQueFaltan: 2 })
    expect(con(560000)).toMatchObject({ recuperada: true, falta: 0, aFavor: 60000, porcentaje: 100 })
  })

  it('no dice 100 % hasta recuperar todo, ni promete unidades si se vende a 0', () => {
    expect(con(499999).porcentaje).toBe(99)
    expect(con(500000)).toMatchObject({ recuperada: true, aFavor: 0 })
    expect(con(0, 0)).toMatchObject({ recuperada: true, porcentaje: 100 })
    expect(con(0, 100, 0).unidadesQueFaltan).toBeNull()
  })
})

describe('rentabilidad de un producto (CU-27)', () => {
  const admin = makeUsuario('ADMIN')
  const PRODUCTO = makeProductoGeneral()
  const RUTA = `/admin/catalogo/${PRODUCTO._id}`

  function preparar(inicial: { producto?: Partial<ProductoGeneral>; rentabilidad?: Partial<Rentabilidad>; movimientos?: Movimiento[] } = {}) {
    const estado = { producto: makeProductoGeneral(inicial.producto), rentabilidad: makeRentabilidad(inicial.rentabilidad) }
    const enviados: Array<{ ruta: string; body: unknown }> = []
    const registrar = async ({ request }: { request: Request }) => {
      enviados.push({ ruta: new URL(request.url).pathname.split(`${PRODUCTO._id}/`)[1], body: await request.json() })
      return HttpResponse.json(estado.producto)
    }
    server.use(
      http.get(`${API}/catalogo/:id`, () => HttpResponse.json(estado.producto)),
      http.get(`${API}/catalogo/:id/rentabilidad`, () => HttpResponse.json(estado.rentabilidad)),
      http.get(`${API}/catalogo/:id/movimientos`, () => HttpResponse.json(paginated(inicial.movimientos ?? []))),
      http.post(`${API}/catalogo/:id/variantes/:varianteId/compras`, registrar),
      http.post(`${API}/catalogo/:id/variantes/:varianteId/bajas`, registrar),
      http.post(`${API}/catalogo/:id/inversion-inicial`, registrar),
      http.patch(`${API}/catalogo/:id/movimientos/:movimientoId`, registrar),
    )
    return { estado, enviados }
  }
  const dato = (label: string) => screen.getByText(label).nextElementSibling

  it('muestra cuánto falta recuperar y cuántas unidades son', async () => {
    preparar({ rentabilidad: { enCurso: { unidades: 2, ingresos: 80000 }, unidadesPerdidas: 1 } })
    renderApp(RUTA, { usuario: admin })
    expect(await screen.findByText('Faltan 90.000 Gs')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Inversión recuperada' })).toHaveAttribute('aria-valuenow', '64')
    expect(screen.getByText('Se recupera vendiendo 3 unidades más al precio actual.')).toBeInTheDocument()
    expect(dato('Inversión total')).toHaveTextContent('250.000 Gs')
    expect(dato('Ingresos por ventas')).toHaveTextContent('160.000 Gs')
    expect(dato('Ganancia por unidad')).toHaveTextContent('15.000 Gs')
    expect(dato('Ganancia total')).toHaveTextContent('60.000 Gs')
    expect(dato('Unidades vendidas')).toHaveTextContent('4 de 10')
    expect(dato('Unidades vendidas')).toHaveTextContent('2 más en pedidos en curso (80.000 Gs)')
    expect(dato('Pérdidas')).toHaveTextContent('1 unidad')
  })

  it('avisa cuando la inversión ya se recuperó', async () => {
    preparar({ rentabilidad: { entregado: { unidades: 8, ingresos: 320000, ganancia: 120000, unidadesSinCosto: 0 }, resultado: 70000 } })
    renderApp(RUTA, { usuario: admin })
    expect(await screen.findByText('Inversión recuperada')).toBeInTheDocument()
    expect(screen.getByText('70.000 Gs a favor.')).toBeInTheDocument()
  })

  it('registra una compra y refresca la rentabilidad', async () => {
    const { estado, enviados } = preparar()
    const { user } = renderApp(RUTA, { usuario: admin })
    await screen.findByText('Faltan 90.000 Gs')
    await user.click(screen.getByRole('button', { name: 'Registrar compra de Rojo / M' }))
    const dialog = await screen.findByRole('dialog')
    const guardar = within(dialog).getByRole('button', { name: 'Registrar compra' })
    expect(guardar).toBeDisabled()
    await user.type(within(dialog).getByLabelText('Unidades'), '5')
    // Propone el precio de compra actual.
    const costo = within(dialog).getByLabelText('Costo por unidad')
    expect(costo).toHaveValue('25.000')
    await user.clear(costo)
    await user.type(costo, '30000')
    expect(within(dialog).getByText('150.000 Gs')).toBeInTheDocument()
    estado.rentabilidad = makeRentabilidad({ inversion: 400000, resultado: -240000 })
    await user.click(guardar)

    expect(await screen.findByText('Compra registrada: 5 unidades de Remera Rojo / M.')).toBeInTheDocument()
    expect(await screen.findByText('Faltan 240.000 Gs')).toBeInTheDocument()
    expect(enviados).toEqual([{ ruta: 'variantes/6767d000c2b4e8a1d4f00002/compras', body: { unidades: 5, costoUnitario: 30000 } }])
  })

  it('restar pide el motivo y no deja sacar más de lo que hay', async () => {
    const { enviados } = preparar()
    const { user } = renderApp(RUTA, { usuario: admin })
    // Rojo / L está agotada: no se puede restar.
    expect(await screen.findByRole('button', { name: 'Restar stock de Rojo / L' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Restar stock de Rojo / M' }))
    const dialog = await screen.findByRole('dialog')
    const unidades = within(dialog).getByLabelText('Unidades')
    await user.type(unidades, '6')
    await user.click(within(dialog).getByRole('radio', { name: /Pérdida o rotura/ }))
    expect(within(dialog).getByText('No podés restar más de las 5 que hay.')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Restar' })).toBeDisabled()
    await user.clear(unidades)
    await user.type(unidades, '2')
    await user.type(within(dialog).getByLabelText(/Nota/), 'Se mojaron')
    await user.click(within(dialog).getByRole('button', { name: 'Restar' }))
    expect(await screen.findByText('Restadas 2 unidades de Remera Rojo / M.')).toBeInTheDocument()
    expect(enviados).toEqual([{ ruta: 'variantes/6767d000c2b4e8a1d4f00002/bajas', body: { unidades: 2, motivo: 'PERDIDA', nota: 'Se mojaron' } }])
  })

  it('a un producto viejo le pide primero la inversión inicial, con lo que se sabe ya cargado', async () => {
    const { enviados } = preparar({
      rentabilidad: { inversion: 0, unidadesCompradas: 0, resultado: null, conCompras: false, inicialPendiente: true, inicialSugerido: { unidades: 9, costoUnitario: 25000 } },
    })
    const { user } = renderApp(RUTA, { usuario: admin })
    expect(await screen.findByText('Falta la inversión inicial.')).toBeInTheDocument()
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
    expect(dato('Inversión total')).toHaveTextContent('—')
    // Comprar también lleva ahí.
    await user.click(screen.getByRole('button', { name: 'Registrar compra de Rojo / M' }))
    const dialog = await screen.findByRole('dialog', { name: 'Cargar inversión inicial' })
    expect(within(dialog).getByLabelText('Unidades compradas')).toHaveValue(9)
    expect(within(dialog).getByText('225.000 Gs')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Guardar inversión' }))
    expect(await screen.findByText('Inversión inicial guardada.')).toBeInTheDocument()
    expect(enviados).toEqual([{ ruta: 'inversion-inicial', body: { unidades: 9, costoUnitario: 25000 } }])
  })

  it('muestra el historial y corrige el costo de una compra', async () => {
    const compra = makeMovimiento()
    const { enviados } = preparar({
      movimientos: [makeMovimiento({ _id: '6767d000c2b4e8a1d4f00051', tipo: 'PERDIDA', unidades: -1, inversion: 0, nota: 'Rota' }), compra],
    })
    const { user } = renderApp(RUTA, { usuario: admin })
    const historial = (await screen.findByRole('heading', { name: 'Historial de compras' })).closest('div')!.parentElement!
    expect(within(historial).getByText('Pérdida o rotura · Rojo / M').closest('li')).toHaveTextContent('Sin cambios')
    // Solo se corrigen las compras.
    const corregir = within(historial).getAllByRole('button', { name: /Corregir/ })
    expect(corregir).toHaveLength(1)
    await user.click(corregir[0])
    const dialog = await screen.findByRole('dialog', { name: 'Corregir compra' })
    expect(within(dialog).queryByLabelText('Unidades compradas')).not.toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Guardar' })).toBeDisabled()
    const costo = within(dialog).getByLabelText('Costo por unidad')
    await user.clear(costo)
    await user.type(costo, '20000')
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('Compra corregida.')).toBeInTheDocument()
    expect(enviados).toEqual([{ ruta: `movimientos/${compra._id}`, body: { costoUnitario: 20000 } }])
  })

  it('con compras, el precio de compra no se edita a mano', async () => {
    preparar()
    const { user } = renderApp(RUTA, { usuario: admin })
    await screen.findByText('Faltan 90.000 Gs')
    await user.click(screen.getByRole('button', { name: 'Editar' }))
    const dialog = await screen.findByRole('dialog', { name: 'Editar producto' })
    expect(within(dialog).getByLabelText('Precio de compra')).toBeDisabled()
    expect(within(dialog).getByLabelText('Precio a vendedores')).toBeEnabled()
  })

  it('el vendedor no la ve ni la pide', async () => {
    let pedidas = 0
    preparar()
    server.use(http.get(`${API}/catalogo/:id/rentabilidad`, () => {
      pedidas++
      return HttpResponse.json({ error: 'Acceso denegado' }, { status: 403 })
    }))
    renderApp(`/catalogo/${PRODUCTO._id}`, { usuario: makeUsuario('VENDEDOR') })
    expect(await screen.findByRole('heading', { name: 'Remera' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByText('Tu costo')).toBeInTheDocument())
    expect(screen.queryByText('Rentabilidad')).not.toBeInTheDocument()
    expect(pedidas).toBe(0)
  })
})
