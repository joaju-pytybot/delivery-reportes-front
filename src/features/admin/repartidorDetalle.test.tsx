import { screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type { CargaDelivery } from '@/features/pedidos/api'
import type { Usuario } from '@/features/usuarios/types'
import { ids, makeUsuario, paginated } from '@/test/fixtures'
import { renderApp } from '@/test/renderApp'
import { API, server } from '@/test/server'

const delivery = makeUsuario('REPARTIDOR')
const ruta = `/admin/usuarios/deliverys/${delivery._id}`
const totales: Record<string, number> = { INICIADO: 2, TOMADO: 1, ENTREGADO: 30, CANCELADO: 4, NO_RECIBIDO: 2 }

/** API con los totales por estado; devuelve las consultas de pedidos recibidas. */
function simular({ usuario = {}, carga }: { usuario?: Partial<Usuario>; carga?: Partial<CargaDelivery> } = {}) {
  const consultas: URLSearchParams[] = []
  const vacio = { total: 0, asignados: 0, tomados: 0, zonas: [] }
  server.use(
    http.get(`${API}/usuarios/${delivery._id}`, () => HttpResponse.json({ ...delivery, ...usuario })),
    http.get(`${API}/pedidos`, ({ request }) => {
      const query = new URL(request.url).searchParams
      consultas.push(query)
      return HttpResponse.json({ datos: [], total: totales[query.get('noRecibido') === 'true' ? 'NO_RECIBIDO' : query.get('estado')!], pagina: 1, limite: 1 })
    }),
    http.get(`${API}/pedidos/resumen-deliverys`, () =>
      HttpResponse.json({ datos: carga ? [{ ...vacio, repartidorId: delivery._id, nombre: delivery.nombre, activo: true, ...carga }] : [], sinAsignar: vacio }),
    ),
  )
  return consultas
}

describe('detalle de un delivery', () => {
  it('se abre desde Usuarios', async () => {
    simular()
    server.use(http.get(`${API}/usuarios`, () => HttpResponse.json(paginated([delivery]))))
    const { user, router } = renderApp('/admin/usuarios', { usuario: makeUsuario('ADMIN') })

    await user.click(await screen.findByRole('link', { name: /Ver detalle/ }))
    expect(router.state.location.pathname).toBe(ruta)
    expect(await screen.findByRole('heading', { name: delivery.nombre })).toBeInTheDocument()
  })

  it('cuenta por estado y cada número abre el listado filtrado', async () => {
    const consultas = simular({ carga: { pendienteRendir: { pedidos: 5, monto: 900000 } } })
    renderApp(ruta, { usuario: makeUsuario('ADMIN') })

    const pedidos = `/admin/pedidos?repartidorId=${ids.REPARTIDOR}`
    expect(await screen.findByRole('link', { name: 'Total: 39' })).toHaveAttribute('href', pedidos)
    expect(screen.getByRole('link', { name: 'Pendientes: 3' })).toHaveAttribute('href', `${pedidos}&activos=true`)
    expect(screen.getByRole('link', { name: 'Asignados: 2' })).toHaveAttribute('href', `${pedidos}&estado=ASIGNADO`)
    expect(screen.getByRole('link', { name: 'Tomados: 1' })).toHaveAttribute('href', `${pedidos}&estado=TOMADO`)
    expect(screen.getByRole('link', { name: 'Entregados: 30' })).toHaveAttribute('href', `${pedidos}&estado=ENTREGADO`)
    expect(screen.getByRole('link', { name: 'Cancelados: 4' })).toHaveAttribute('href', `${pedidos}&estado=CANCELADO`)
    expect(screen.getByRole('link', { name: 'No recibidos: 2' })).toHaveAttribute('href', `${pedidos}&estado=NO_RECIBIDO`)
    // Los no recibidos también son cancelados para la API: se piden aparte para no contarlos dos veces.
    expect(consultas.filter((query) => query.get('estado') === 'CANCELADO').map((query) => query.get('noRecibido')).sort()).toEqual(['false', 'true'])
    expect(await screen.findByRole('link', { name: 'Sin rendir: 5' })).toHaveAttribute('href', `${pedidos}&estado=ENTREGADO&rendido=false`)
    expect(screen.queryByText('Envíos por pagarle')).not.toBeInTheDocument()
    expect(consultas.every((query) => query.get('repartidorId') === ids.REPARTIDOR)).toBe(true)
  })

  it('filtra por fechas y las lleva al listado', async () => {
    const consultas = simular()
    const { user } = renderApp(`${ruta}?desde=2026-12-01&hasta=2026-12-10`, { usuario: makeUsuario('ADMIN') })

    expect(await screen.findByRole('link', { name: 'Entregados: 30' })).toHaveAttribute(
      'href',
      `/admin/pedidos?repartidorId=${ids.REPARTIDOR}&estado=ENTREGADO&desde=2026-12-01&hasta=2026-12-10`,
    )
    expect(new Date(consultas[0].get('desde')!).toISOString()).toBe('2026-12-01T03:00:00.000Z')
    expect(new Date(consultas[0].get('hasta')!).toISOString()).toBe('2026-12-11T03:00:00.000Z')

    await user.click(screen.getByRole('button', { name: 'Ver todo' }))
    await waitFor(() => expect(consultas.at(-1)!.has('desde')).toBe(false))
  })

  it('al tercerizado le muestra los envíos por pagar', async () => {
    simular({ usuario: { tercerizado: true }, carga: { tercerizado: true, pendientePagar: { pedidos: 3, monto: 45000, sinTarifa: 1 } } })
    renderApp(ruta, { usuario: makeUsuario('ADMIN') })
    expect(await screen.findByRole('link', { name: 'Envíos por pagarle: 3' })).toHaveAttribute(
      'href',
      `/admin/pedidos?repartidorId=${ids.REPARTIDOR}&envioPagado=false`,
    )
    expect(screen.getByText(/1 sin tarifa/)).toBeInTheDocument()
  })

  it('muestra el error de un delivery inexistente', async () => {
    simular()
    server.use(http.get(`${API}/usuarios/${delivery._id}`, () => HttpResponse.json({ error: 'Usuario no encontrado' }, { status: 404 })))
    renderApp(ruta, { usuario: makeUsuario('ADMIN') })
    expect(await screen.findByRole('alert')).toHaveTextContent('Usuario no encontrado')
  })
})

describe('buscador de usuarios', () => {
  it('busca al dejar de escribir, desde la primera página y conservando los filtros', async () => {
    const consultas: URLSearchParams[] = []
    server.use(
      http.get(`${API}/usuarios`, ({ request }) => {
        const query = new URL(request.url).searchParams
        // El aviso de cuentas pendientes usa el mismo endpoint.
        if (query.get('limite') !== '1') consultas.push(query)
        return HttpResponse.json(paginated(query.get('q') === 'zzz' ? [] : [delivery]))
      }),
    )
    const { user, router } = renderApp('/admin/usuarios?rol=REPARTIDOR&pagina=2', { usuario: makeUsuario('ADMIN') })
    const buscador = await screen.findByRole('searchbox', { name: 'Buscar' })
    await screen.findByText(delivery.nombre)
    expect(consultas).toHaveLength(1)

    await user.type(buscador, 'carlos')
    await waitFor(() => expect(router.state.location.search).toBe('?rol=REPARTIDOR&q=carlos'))
    await waitFor(() => expect(consultas).toHaveLength(2))
    expect(Object.fromEntries(consultas[1])).toMatchObject({ q: 'carlos', rol: 'REPARTIDOR', pagina: '1' })

    await user.clear(buscador)
    await user.type(buscador, 'zzz')
    expect(await screen.findByText(/No hay usuarios con “zzz” en el nombre/)).toBeInTheDocument()

    await user.clear(buscador)
    await waitFor(() => expect(router.state.location.search).toBe('?rol=REPARTIDOR'))
    expect(await screen.findByText(delivery.nombre)).toBeInTheDocument()
  })

  it('toma la búsqueda de la URL y se vacía si la URL la quita', async () => {
    server.use(http.get(`${API}/usuarios`, () => HttpResponse.json(paginated([delivery]))))
    const { router } = renderApp('/admin/usuarios?q=carlos', { usuario: makeUsuario('ADMIN') })
    const buscador = await screen.findByRole('searchbox', { name: 'Buscar' })
    expect(buscador).toHaveValue('carlos')
    await router.navigate('/admin/usuarios?estado=pendientes')
    await waitFor(() => expect(buscador).toHaveValue(''))
    expect(router.state.location.search).toBe('?estado=pendientes')
  })
})
