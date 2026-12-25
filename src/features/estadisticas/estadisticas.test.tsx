import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { makeUsuario } from '@/test/fixtures'
import { renderApp } from '@/test/renderApp'
import { API, server } from '@/test/server'
import type { Estadisticas } from './api'
import { rangoPorDefecto } from './periodos'

const datos: Estadisticas['datos'] = [
  { desde: '2026-12-20', hasta: '2026-12-20', pedidos: 4, entregados: 1 },
  { desde: '2026-12-21', hasta: '2026-12-21', pedidos: 0, entregados: 0 },
  { desde: '2026-12-22', hasta: '2026-12-22', pedidos: 3, entregados: 5 },
]

const sinPedidos = { datos: [], total: 0, pagina: 1, limite: 20 }

/** Responde con `datos` y guarda lo que se pidió. */
function mockEstadisticas(respuesta = datos) {
  const pedidas: Record<string, string>[] = []
  server.use(
    http.get(`${API}/reportes/estadisticas`, ({ request }) => {
      const query = Object.fromEntries(new URL(request.url).searchParams) as unknown as Estadisticas
      pedidas.push({ ...query } as unknown as Record<string, string>)
      const sumar = (campo: 'pedidos' | 'entregados') => respuesta.reduce((total, periodo) => total + periodo[campo], 0)
      return HttpResponse.json({ ...query, totales: { pedidos: sumar('pedidos'), entregados: sumar('entregados') }, datos: respuesta })
    }),
  )
  return pedidas
}

describe('estadísticas (CU-29)', () => {
  it('el admin ve los totales y el detalle por día, lo más reciente primero', async () => {
    const pedidas = mockEstadisticas()
    renderApp('/admin/estadisticas', { usuario: makeUsuario('ADMIN') })

    const tabla = await screen.findByRole('table')
    expect(within(tabla).getAllByRole('row').map((fila) => [...fila.children].map((celda) => celda.textContent))).toEqual([
      ['Día', 'Pedidos', 'Entregados'],
      ['mar 22/12/2026', '3', '5'],
      ['dom 20/12/2026', '4', '1'],
    ])
    expect(screen.getByText('Día con más entregas').parentElement).toHaveTextContent('5mar 22/12/2026')
    expect(screen.getByText('Entregados por día').parentElement).toHaveTextContent('2')
    expect(pedidas).toEqual([{ ...rangoPorDefecto('dia'), agrupar: 'dia' }])
  })

  it('cambia a semanal y mensual, y a las fechas elegidas', async () => {
    const pedidas = mockEstadisticas()
    const { user, router } = renderApp('/admin/estadisticas', { usuario: makeUsuario('ADMIN') })
    await screen.findByRole('table')

    await user.click(screen.getByRole('tab', { name: 'Semanal' }))
    await waitFor(() => expect(pedidas.at(-1)).toEqual({ ...rangoPorDefecto('semana'), agrupar: 'semana' }))
    await user.click(screen.getByRole('tab', { name: 'Mensual' }))
    await waitFor(() => expect(pedidas.at(-1)).toEqual({ ...rangoPorDefecto('mes'), agrupar: 'mes' }))

    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-06-01' } })
    await waitFor(() => expect(pedidas.at(-1)).toMatchObject({ desde: '2026-06-01', agrupar: 'mes' }))
    expect(router.state.location.search).toBe('?agrupar=mes&desde=2026-06-01')
    await user.click(screen.getByRole('button', { name: 'Volver a lo reciente' }))
    expect(router.state.location.search).toBe('?agrupar=mes')
  })

  it('muestra el detalle de un período al recorrer el gráfico con las flechas', async () => {
    mockEstadisticas()
    const { user } = renderApp('/admin/estadisticas', { usuario: makeUsuario('ADMIN') })
    const grafico = await screen.findByRole('group', { name: /Gráfico de pedidos y entregados/ })

    grafico.focus()
    await user.keyboard('{ArrowLeft}')
    expect(screen.getAllByText('mar 22/12/2026')).toHaveLength(3)
    await user.keyboard('{ArrowLeft}')
    expect(screen.getByText('lun 21/12/2026')).toBeInTheDocument()
  })

  it('no pide nada con el rango al revés y avisa si no hubo movimiento', async () => {
    const pedidas = mockEstadisticas([{ ...datos[1] }])
    const { router } = renderApp('/admin/estadisticas?desde=2026-12-22&hasta=2026-12-01', { usuario: makeUsuario('ADMIN') })
    expect(await screen.findByText(/no puede ser posterior/)).toBeInTheDocument()
    expect(pedidas).toEqual([])
    await router.navigate('/admin/estadisticas')
    expect(await screen.findByText('No hubo pedidos ni entregas en estas fechas')).toBeInTheDocument()
  })

  it('el vendedor llega desde Mis pedidos y ve las suyas, sin mandar de quién son', async () => {
    const pedidas = mockEstadisticas()
    server.use(http.get(`${API}/pedidos`, () => HttpResponse.json(sinPedidos)))
    const { user, router } = renderApp('/pedidos', { usuario: makeUsuario('VENDEDOR') })
    // En el celular no está en la barra de abajo: se entra con el botón de la página.
    await user.click(await within(await screen.findByRole('main')).findByRole('link', { name: 'Estadísticas' }))

    expect(await screen.findByRole('table')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/estadisticas')
    expect(screen.getByText(/Cuántos pedidos cargaste/)).toBeInTheDocument()
    expect(pedidas).toEqual([{ ...rangoPorDefecto('dia'), agrupar: 'dia' }])
  })

  it.each([
    ['VENDEDOR', '/admin/estadisticas'],
    ['REPARTIDOR', '/admin/estadisticas'],
    ['REPARTIDOR', '/estadisticas'],
    ['ADMIN', '/estadisticas'],
  ] as const)('un %s no entra a %s', async (rol, ruta) => {
    const pedidas = mockEstadisticas()
    server.use(
      http.get(`${API}/pedidos`, () => HttpResponse.json(sinPedidos)),
      http.get(`${API}/usuarios`, () => HttpResponse.json(sinPedidos)),
      http.get(`${API}/zonas`, () => HttpResponse.json(sinPedidos)),
    )
    const { router } = renderApp(ruta, { usuario: makeUsuario(rol) })
    await waitFor(() => expect(router.state.location.pathname).not.toBe(ruta))
    if (rol === 'REPARTIDOR') expect(screen.queryByRole('link', { name: 'Estadísticas' })).not.toBeInTheDocument()
    expect(pedidas).toEqual([])
  })
})
