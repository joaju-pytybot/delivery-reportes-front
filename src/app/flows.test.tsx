import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { sessionStore } from '@/features/auth/session'
import { makePedido, makeProductoGeneral, makeToken, makeUsuario, makeZona, paginated } from '@/test/fixtures'
import { renderApp } from '@/test/renderApp'
import { API, server } from '@/test/server'
import type { Pedido } from '@/features/pedidos/types'

/** Agrega al pedido la única variante con stock de "Remera" desde el catálogo. */
async function agregarRemera(user: ReturnType<typeof renderApp>['user'], cantidad = '1') {
  await user.click(screen.getByRole('button', { name: 'Agregar producto' }))
  await user.click(await screen.findByRole('button', { name: /^Remera/ }))
  const campo = await within(screen.getByRole('dialog')).findByLabelText('Cantidad')
  await user.clear(campo)
  await user.type(campo, cantidad)
  await user.click(screen.getByRole('button', { name: 'Agregar al pedido' }))
}

const conCatalogo = (producto = makeProductoGeneral()) => [
  http.get(`${API}/catalogo`, () => HttpResponse.json(paginated([producto]))),
  http.get(`${API}/catalogo/:id`, () => HttpResponse.json(producto)),
]

describe('autenticación y rutas por rol', () => {
  it('sin sesión, una ruta privada lleva al login', async () => {
    renderApp('/pedidos')
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument()
  })

  it('el login redirige al inicio de cada rol (delivery → Entregas)', async () => {
    const repartidor = makeUsuario('REPARTIDOR')
    server.use(
      http.post(`${API}/auth/login`, async ({ request }) => {
        expect(await request.json()).toEqual({ correo: 'carlos@example.com', password: 'OtraClaveSegura456' })
        return HttpResponse.json({ token: makeToken(), usuario: repartidor })
      }),
      http.get(`${API}/pedidos`, () => HttpResponse.json(paginated([]))),
    )
    const { user, router } = renderApp('/login')
    await user.type(await screen.findByLabelText('Correo'), 'carlos@example.com')
    await user.type(screen.getByLabelText('Contraseña'), 'OtraClaveSegura456')
    await user.click(screen.getByRole('button', { name: 'Ingresar' }))
    expect(await screen.findByRole('heading', { name: 'Entregas' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/entregas')
  })

  it('muestra el error de credenciales sin cerrar nada', async () => {
    server.use(http.post(`${API}/auth/login`, () => HttpResponse.json({ error: 'Credenciales inválidas' }, { status: 401 })))
    const { user } = renderApp('/login')
    await user.type(await screen.findByLabelText('Correo'), 'x@example.com')
    await user.type(screen.getByLabelText('Contraseña'), 'incorrecta')
    await user.click(screen.getByRole('button', { name: 'Ingresar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Credenciales inválidas')
  })

  it('explica por qué una cuenta sin aceptar no puede entrar', async () => {
    const error = 'Tu cuenta está esperando aprobación. Vas a poder ingresar cuando un administrador la acepte.'
    server.use(http.post(`${API}/auth/login`, () => HttpResponse.json({ error }, { status: 403 })))
    const { user, router } = renderApp('/login')
    await user.type(await screen.findByLabelText('Correo'), 'x@example.com')
    await user.type(screen.getByLabelText('Contraseña'), 'correcta')
    await user.click(screen.getByRole('button', { name: 'Ingresar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(error)
    expect(router.state.location.pathname).toBe('/login')
  })

  it('un vendedor no puede entrar al panel admin', async () => {
    server.use(http.get(`${API}/pedidos`, () => HttpResponse.json(paginated([]))))
    const { router } = renderApp('/admin/zonas', { usuario: makeUsuario('VENDEDOR') })
    expect(await screen.findByRole('heading', { name: 'Mis pedidos' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/pedidos')
  })

  it('un 401 en medio de la sesión vuelve al login avisando que expiró', async () => {
    server.use(http.get(`${API}/pedidos`, () => HttpResponse.json({ error: 'Token inválido o expirado' }, { status: 401 })))
    renderApp('/pedidos', { usuario: makeUsuario('VENDEDOR') })
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument()
    expect(screen.getByText(/Tu sesión expiró/)).toBeInTheDocument()
  })

  it('el registro envía solo los campos del contrato y avisa que espera aprobación, sin iniciar sesión', async () => {
    let body: unknown
    server.use(
      http.post(`${API}/auth/register`, async ({ request }) => {
        body = await request.json()
        const usuario = makeUsuario('VENDEDOR', { correo: 'luciano@example.com', activo: false, estadoCuenta: 'PENDIENTE' })
        return HttpResponse.json({ usuario }, { status: 201 })
      }),
    )
    const { user, router } = renderApp('/registro')
    await user.click(await screen.findByLabelText(/Vendedor/))
    await user.type(screen.getByLabelText('Nombre'), 'Luciano Benítez')
    await user.type(screen.getByLabelText('Correo'), 'luciano@example.com')
    await user.type(screen.getByLabelText('Contraseña'), 'UnaClaveSegura123')
    expect(screen.queryByLabelText('Repetir contraseña')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))
    expect(await screen.findByRole('heading', { name: 'Tu cuenta está esperando aprobación' })).toHaveFocus()
    expect(screen.getByText('luciano@example.com')).toBeInTheDocument()
    // Sin contacto (vacío).
    expect(body).toEqual({ rol: 'VENDEDOR', nombre: 'Luciano Benítez', correo: 'luciano@example.com', password: 'UnaClaveSegura123' })
    expect(sessionStore.get().session).toBeNull()
    await user.click(screen.getByRole('link', { name: 'Ir a iniciar sesión' }))
    expect(router.state.location.pathname).toBe('/login')
  })
})

describe('vendedor crea un pedido (CU-03)', () => {
  it('envía el pedido sin importes y muestra el error del servidor en el campo', async () => {
    const zona = makeZona({ _id: '6737b000c2b4e8a1d4f00010', nombre: 'Luque', costoDelivery: 38000, requiereTransportadora: false })
    const remera = makeProductoGeneral()
    let body: Record<string, unknown> | undefined
    server.use(
      ...conCatalogo(remera),
      http.get(`${API}/zonas`, () => HttpResponse.json(paginated([zona]))),
      http.post(`${API}/pedidos`, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>
        return HttpResponse.json(
          { error: 'Solicitud inválida', detalles: [{ campo: 'contactoCliente', mensaje: 'Contacto rechazado por el servidor' }] },
          { status: 400 },
        )
      }),
    )
    const { user } = renderApp('/pedidos/nuevo', { usuario: makeUsuario('VENDEDOR') })

    await user.type(await screen.findByLabelText('Nombre del cliente'), 'SR. LIMMO PIPO')
    await user.type(screen.getByLabelText('Contacto'), '0981 222 333')
    await user.selectOptions(screen.getByLabelText('Zona de entrega'), zona._id)
    await user.type(screen.getByLabelText(/Entrega: dirección o link/), 'https://www.google.com/maps/@-25.3,-57.6,17z')
    // No hay dónde escribir un producto: sin elegir uno del catálogo el pedido no se envía.
    expect(screen.queryByRole('textbox', { name: /Producto/ })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Crear pedido' }))
    expect(await screen.findByText('Agregá al menos un producto del catálogo')).toBeInTheDocument()
    expect(body).toBeUndefined()

    await agregarRemera(user, '2')
    const precio = screen.getByLabelText('Precio de venta')
    await user.clear(precio)
    await user.type(precio, '45000')
    expect(screen.getByText(/Link de Google Maps detectado/)).toBeInTheDocument()

    // Vista previa de importes (la calcula el front solo para mostrar).
    const resumen = screen.getByText('Resumen').closest('div')!.parentElement!
    // El envío se suma: venta 90.000 + delivery 38.000 → el delivery cobra 128.000 y rinde 90.000.
    expect(within(resumen).getByText('128.000 Gs')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Crear pedido' }))

    expect(await screen.findByText('Contacto rechazado por el servidor')).toBeInTheDocument()
    expect(body).toMatchObject({
      zonaId: zona._id,
      nombreCliente: 'SR. LIMMO PIPO',
      productos: [{ catalogoId: remera._id, varianteId: remera.variantes[0]._id, cantidad: 2, precioUnitario: 45000 }],
      ubicacionRetiro: { direccion: 'Depósito central', coordenadas: { latitud: -25.413408, longitud: -57.55011 } },
      ubicacionEntrega: { direccion: 'https://www.google.com/maps/@-25.3,-57.6,17z', coordenadas: { latitud: -25.3, longitud: -57.6 } },
    })
    expect(body).not.toHaveProperty('montoTotal')
    expect(body).not.toHaveProperty('costoDelivery')
    expect(body).not.toHaveProperty('estado')
  })
})

describe('delivery toma un pedido (CU-07)', () => {
  const asignado = () => makePedido({ repartidorId: makeUsuario('REPARTIDOR')._id, asignadoPor: 'ADMIN' })

  it('si lo reasignaron (409), avisa y refresca la lista', async () => {
    let listados = 0
    server.use(
      http.get(`${API}/pedidos`, ({ request }) => {
        // El contador de entregados usa el mismo endpoint y puede llegar antes que la lista.
        if (new URL(request.url).searchParams.get('estado') !== 'INICIADO') return HttpResponse.json(paginated([]))
        listados++
        return HttpResponse.json(paginated(listados === 1 ? [asignado()] : []))
      }),
      http.post(`${API}/pedidos/:id/tomar`, async ({ request }) => {
        // Las transiciones no llevan body.
        expect(await request.text()).toBe('')
        return HttpResponse.json({ error: 'El pedido ya no está disponible' }, { status: 409 })
      }),
    )
    const { user } = renderApp('/entregas', { usuario: makeUsuario('REPARTIDOR') })

    expect(await screen.findByText('P.A NETWORKS')).toBeInTheDocument()
    expect(screen.getByText('350.000 Gs')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tomar pedido' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Tomar pedido' }))

    expect(await screen.findByText(/fue reasignado a otro delivery o cancelado/)).toBeInTheDocument()
    expect(await screen.findByText('No tenés pedidos asignados')).toBeInTheDocument()
  })

  it('al tomarlo con éxito queda en pendientes', async () => {
    const tomado = makePedido({ estado: 'TOMADO', repartidorId: makeUsuario('REPARTIDOR')._id, tomadoAt: '2026-11-15T22:00:00.000Z' })
    let tomadoOk = false
    server.use(
      http.get(`${API}/pedidos`, ({ request }) => {
        const params = new URL(request.url).searchParams
        if (params.get('estado') === 'INICIADO') return HttpResponse.json(paginated(tomadoOk ? [] : [asignado()]))
        return HttpResponse.json(paginated(tomadoOk ? [tomado] : []))
      }),
      http.post(`${API}/pedidos/:id/tomar`, () => {
        tomadoOk = true
        return HttpResponse.json(tomado)
      }),
    )
    const { user } = renderApp('/entregas', { usuario: makeUsuario('REPARTIDOR') })
    await user.click(await screen.findByRole('button', { name: 'Tomar pedido' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Tomar pedido' }))
    expect(await screen.findByText(/Pedido #58 tomado/)).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Pendientes' }))
    expect(await screen.findByRole('button', { name: /Marcar como entregado/ })).toBeInTheDocument()
  })

  it('cada pestaña pide su estado, y Cancelados lista los cancelados y no recibidos sin acciones', async () => {
    const estados: (string | null)[] = []
    const cancelado = makePedido({ estado: 'CANCELADO', repartidorId: makeUsuario('REPARTIDOR')._id, canceladoAt: '2026-11-16T15:00:00.000Z' })
    const noRecibido = { ...cancelado, _id: '6737c000c2b4e8a1d4f00102', nombreCliente: 'Rosa Vera', noRecibidoAt: '2026-11-16T15:00:00.000Z' }
    server.use(
      http.get(`${API}/pedidos`, ({ request }) => {
        const params = new URL(request.url).searchParams
        // El contador de entregados (limite=1) no es una pestaña.
        if (params.get('limite') !== '1') estados.push(params.get('estado'))
        // Nunca pide los sin asignar: el delivery solo ve lo suyo.
        expect(params.get('sinAsignar')).toBeNull()
        return HttpResponse.json(paginated(params.get('estado') === 'CANCELADO' ? [cancelado, noRecibido] : []))
      }),
    )
    const { user } = renderApp('/entregas?tab=disponibles', { usuario: makeUsuario('REPARTIDOR') })

    // Un enlace viejo a "Disponibles" cae en Asignados.
    expect(await screen.findByRole('tab', { name: 'Asignados', selected: true })).toBeInTheDocument()
    expect(await screen.findByText('No tenés pedidos asignados')).toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: 'Disponibles' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Cancelados' }))
    const card = (await screen.findByText('P.A NETWORKS')).closest('li')!
    expect(within(card).getByText('Cancelado')).toBeInTheDocument()
    expect(within(card).getByText(/no se cobra/)).toBeInTheDocument()
    expect(within(card).queryByText('Cobrar al cliente')).not.toBeInTheDocument()
    expect(within(card).queryByRole('button')).not.toBeInTheDocument()
    expect(within(screen.getByText('Rosa Vera').closest('li')!).getByText('No recibido')).toBeInTheDocument()
    expect(estados).toEqual(['INICIADO', 'CANCELADO'])
  })
})

describe('reporte por rango de fechas (CU-05)', () => {
  it('envía desde/hasta (sin año ni mes) y muestra un mensaje claro ante un 413', async () => {
    let params: URLSearchParams | null = null
    server.use(
      http.get(`${API}/reportes/mensual`, ({ request }) => {
        params = new URL(request.url).searchParams
        return HttpResponse.json({ error: 'Reporte demasiado grande' }, { status: 413 })
      }),
    )
    const { user } = renderApp('/reportes', { usuario: makeUsuario('VENDEDOR') })
    await user.click(await screen.findByRole('button', { name: /Descargar PDF/ }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/demasiado grande/))
    const enviados = params as URLSearchParams | null
    expect(enviados?.get('desde')).toMatch(/^\d{4}-\d{2}-01$/)
    expect(enviados?.get('hasta')).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(enviados?.get('estados')).toBe('entregado,cerrado,cancelado')
    expect(enviados?.has('anio')).toBe(false)
    expect(enviados?.has('mes')).toBe(false)
  })

  it('filtra por estados y zona, y descarga el Excel con formato=xlsx (CU-16)', async () => {
    const zona = makeZona({ _id: '6737b000c2b4e8a1d4f00010', nombre: 'Luque' })
    let params: URLSearchParams | null = null
    server.use(
      http.get(`${API}/zonas`, () => HttpResponse.json(paginated([zona]))),
      http.get(`${API}/reportes/mensual`, ({ request }) => {
        params = new URL(request.url).searchParams
        return new HttpResponse('xlsx', {
          headers: {
            'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition': 'attachment; filename="reporte-2026-11-01_2026-11-30.xlsx"',
          },
        })
      }),
    )
    // jsdom no implementa object URLs ni descargas.
    URL.createObjectURL = vi.fn(() => 'blob:reporte')
    URL.revokeObjectURL = vi.fn()
    const { user } = renderApp('/reportes', { usuario: makeUsuario('VENDEDOR') })
    await user.clear(await screen.findByLabelText('Desde'))
    await user.type(screen.getByLabelText('Desde'), '2026-11-01')
    await user.clear(screen.getByLabelText('Hasta'))
    await user.type(screen.getByLabelText('Hasta'), '2026-11-30')
    await user.click(screen.getByRole('checkbox', { name: 'Pendientes' }))
    await user.click(screen.getByRole('checkbox', { name: 'Cancelados' }))
    await screen.findByRole('option', { name: 'Luque' })
    await user.selectOptions(screen.getByLabelText(/Zona/), 'Luque')
    await user.click(screen.getByRole('button', { name: /Descargar Excel/ }))

    expect(await screen.findByText('Descargado reporte-2026-11-01_2026-11-30.xlsx')).toBeInTheDocument()
    const enviados = params as URLSearchParams | null
    expect(enviados?.get('desde')).toBe('2026-11-01')
    expect(enviados?.get('hasta')).toBe('2026-11-30')
    expect(enviados?.get('estados')).toBe('pendiente,entregado,cerrado')
    expect(enviados?.get('zonaId')).toBe(zona._id)
    expect(enviados?.get('formato')).toBe('xlsx')
  })

  it('no deja descargar sin estados ni con el rango invertido', async () => {
    const { user } = renderApp('/reportes', { usuario: makeUsuario('VENDEDOR') })
    for (const nombre of ['Entregados (falta rendir)', 'Cerrados (rendidos)', 'Cancelados']) {
      await user.click(await screen.findByRole('checkbox', { name: nombre }))
    }
    expect(screen.getByText('Elegí al menos un estado.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Descargar PDF/ })).toBeDisabled()

    await user.click(screen.getByRole('checkbox', { name: 'Cancelados' }))
    await user.clear(screen.getByLabelText('Desde'))
    await user.type(screen.getByLabelText('Desde'), '2099-01-01')
    expect(screen.getByText('"Desde" no puede ser posterior a "Hasta".')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Descargar Excel/ })).toBeDisabled()
  })
})

describe('pedidos asignados (CU-07, CU-12, CU-13)', () => {
  const delivery = makeUsuario('REPARTIDOR')

  it('el delivery ve solo los asignados a él y puede tomarlos', async () => {
    const asignado = makePedido({ _id: '6737c000c2b4e8a1d4f00201', numero: 61, nombreCliente: 'CLIENTE ASIGNADO', repartidorId: delivery._id, asignadoPor: 'ZONA' })
    let tomarBody: string | undefined
    server.use(
      http.get(`${API}/pedidos`, ({ request }) => {
        const params = new URL(request.url).searchParams
        expect(params.get('estado')).toBe('INICIADO')
        expect(params.get('sinAsignar')).toBeNull()
        return HttpResponse.json(paginated([asignado]))
      }),
      http.post(`${API}/pedidos/:id/tomar`, async ({ request, params }) => {
        expect(params.id).toBe(asignado._id)
        tomarBody = await request.text()
        return HttpResponse.json({ ...asignado, estado: 'TOMADO', asignadoPor: null, tomadoAt: '2026-11-24T14:00:00.000Z' })
      }),
    )
    const { user } = renderApp('/entregas', { usuario: delivery })

    const card = (await screen.findByText('CLIENTE ASIGNADO')).closest('li')!
    expect(within(card).getByText(/Tomalo cuando retires el paquete/)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Disponibles para todos' })).not.toBeInTheDocument()

    await user.click(within(card).getByRole('button', { name: 'Tomar pedido' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('¿Tomar el pedido #61?')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Tomar pedido' }))
    expect(await screen.findByText(/Pedido #61 tomado/)).toBeInTheDocument()
    expect(tomarBody).toBe('')
  })

  it('busca por número en todos los estados, y al borrar vuelve a la pestaña (CU-06)', async () => {
    const pedidos = [
      makePedido({ _id: '6737c000c2b4e8a1d4f00211', numero: 61, nombreCliente: 'CLIENTE ASIGNADO', repartidorId: delivery._id }),
      makePedido({ _id: '6737c000c2b4e8a1d4f00212', numero: 72, nombreCliente: 'CLIENTE ENTREGADO', repartidorId: delivery._id, estado: 'ENTREGADO', entregadoAt: '2026-12-10T15:00:00.000Z' }),
    ]
    const consultas: string[] = []
    server.use(
      http.get(`${API}/pedidos`, ({ request }) => {
        const params = new URL(request.url).searchParams
        const numero = params.get('numero')
        const estado = params.get('estado')
        if (numero) consultas.push(`${numero}/${estado}`)
        return HttpResponse.json(paginated(pedidos.filter((pedido) => (!numero || pedido.numero === Number(numero)) && (!estado || pedido.estado === estado))))
      }),
    )
    const { user, router } = renderApp('/entregas', { usuario: delivery })
    await screen.findByText('CLIENTE ASIGNADO')

    const buscador = screen.getByRole('textbox', { name: 'Buscar por número de pedido' })
    await user.type(buscador, '#72')
    expect(buscador).toHaveValue('72')
    expect(await screen.findByText('CLIENTE ENTREGADO')).toBeInTheDocument()
    expect(screen.queryByText('CLIENTE ASIGNADO')).not.toBeInTheDocument()
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
    expect(router.state.location.search).toBe('?numero=72')
    // Una sola consulta, sin estado: ni una por tecla ni solo la pestaña abierta.
    expect(consultas).toEqual(['72/null'])

    await user.type(buscador, '9')
    expect(await screen.findByText('No tenés el pedido #729')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Borrar búsqueda' }))
    expect(await screen.findByText('CLIENTE ASIGNADO')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Asignados' })).toHaveAttribute('aria-selected', 'true')
    expect(router.state.location.search).toBe('')
  })

  it('al volver del detalle sigue la búsqueda', async () => {
    const pedido = makePedido({ numero: 61, nombreCliente: 'CLIENTE ASIGNADO', repartidorId: delivery._id })
    server.use(
      http.get(`${API}/pedidos`, () => HttpResponse.json(paginated([pedido]))),
      http.get(`${API}/pedidos/:id`, () => HttpResponse.json(pedido)),
    )
    const { user, router } = renderApp('/entregas?tab=pendientes&numero=61', { usuario: delivery })
    await user.click(await screen.findByRole('link', { name: 'CLIENTE ASIGNADO' }))
    await waitFor(() => expect(router.state.location.pathname).toBe(`/entregas/${pedido._id}`))
    await router.navigate(-1)
    expect(await screen.findByRole('textbox', { name: 'Buscar por número de pedido' })).toHaveValue('61')
  })

  it.each([
    ['contraentrega', false, ['Cobro contraentrega']],
    ['transferencia al vendedor', true, ['Cobro contraentrega', 'Transferencia al vendedor']],
  ])('al entregar viene marcado lo que cargó el vendedor (%s) y lo manda en el body (CU-08)', async (_caso, pagoDirectoVendedor, opciones) => {
    const tomado = makePedido({ estado: 'TOMADO', repartidorId: delivery._id, tomadoAt: '2026-11-15T22:00:00.000Z', pagoDirectoVendedor, montoTotal: pagoDirectoVendedor ? 0 : 350000 })
    let body: unknown
    server.use(
      http.get(`${API}/pedidos`, () => HttpResponse.json(paginated([tomado]))),
      http.post(`${API}/pedidos/:id/entregar`, async ({ request }) => {
        body = await request.json()
        return HttpResponse.json({ ...tomado, estado: 'ENTREGADO' })
      }),
    )
    const { user } = renderApp('/entregas?tab=pendientes', { usuario: delivery })

    await user.click(await screen.findByRole('button', { name: /Marcar como entregado/ }))
    const dialog = await screen.findByRole('dialog')
    // La transferencia solo se ofrece si el pedido ya la tenía.
    const radios = within(dialog).getAllByRole('radio')
    expect(radios).toHaveLength(opciones.length)
    opciones.forEach((nombre, i) => expect(radios[i]).toHaveAccessibleName(expect.stringContaining(nombre)))
    expect(radios.at(-1)).toBeChecked()
    await user.click(within(dialog).getByRole('button', { name: 'Sí, fue entregado' }))

    expect(await screen.findByText(/marcado como entregado/)).toBeInTheDocument()
    expect(body).toEqual({ pagoDirectoVendedor })
  })

  it('cobro contraentrega manda pagoDirectoVendedor false aunque el vendedor haya cargado pago directo', async () => {
    const tomado = makePedido({ estado: 'TOMADO', repartidorId: delivery._id, pagoDirectoVendedor: true, montoTotal: 0 })
    let body: unknown
    server.use(
      http.get(`${API}/pedidos`, () => HttpResponse.json(paginated([tomado]))),
      http.post(`${API}/pedidos/:id/entregar`, async ({ request }) => {
        body = await request.json()
        return HttpResponse.json({ ...tomado, estado: 'ENTREGADO', pagoDirectoVendedor: false })
      }),
    )
    const { user } = renderApp('/entregas?tab=pendientes', { usuario: delivery })

    await user.click(await screen.findByRole('button', { name: /Marcar como entregado/ }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('radio', { name: /Transferencia al vendedor/ })).toBeChecked()
    await user.click(within(dialog).getByRole('radio', { name: /Cobro contraentrega/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Sí, fue entregado' }))

    expect(await screen.findByText(/marcado como entregado/)).toBeInTheDocument()
    expect(body).toEqual({ pagoDirectoVendedor: false })
  })

  it('pago mixto: viene marcado con el monto cargado y el delivery puede corregirlo', async () => {
    // Venta 350.000: el vendedor cargó 100.000 por transferencia; en la realidad fueron 150.000.
    const tomado = makePedido({ estado: 'TOMADO', repartidorId: delivery._id, totalVenta: 350000, montoTransferencia: 100000, montoTotal: 250000 })
    let body: unknown
    server.use(
      http.get(`${API}/pedidos`, () => HttpResponse.json(paginated([tomado]))),
      http.post(`${API}/pedidos/:id/entregar`, async ({ request }) => {
        body = await request.json()
        return HttpResponse.json({ ...tomado, estado: 'ENTREGADO', montoTransferencia: 150000, montoTotal: 200000 })
      }),
    )
    const { user } = renderApp('/entregas?tab=pendientes', { usuario: delivery })

    await user.click(await screen.findByRole('button', { name: /Marcar como entregado/ }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('radio', { name: /Pago mixto/ })).toBeChecked()
    const monto = within(dialog).getByLabelText('Transferido al vendedor')
    expect(monto).toHaveValue('100.000')
    await user.clear(monto)
    await user.type(monto, '400000')
    expect(within(dialog).getByText('No puede superar el total que paga el cliente')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Sí, fue entregado' })).toBeDisabled()
    await user.clear(monto)
    await user.type(monto, '150000')
    expect(within(dialog).getByText('Cobré en efectivo: 200.000 Gs')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Sí, fue entregado' }))

    expect(await screen.findByText(/marcado como entregado/)).toBeInTheDocument()
    expect(body).toEqual({ montoTransferencia: 150000 })
  })

  it.each([
    ['de la lista', 'El cliente no responde', 'El cliente no responde'],
    ['escrito en "Otro"', 'Otro', 'Se rompió la moto'],
  ])('el delivery cancela un pedido que tomó sin haber ido, con un motivo %s', async (_caso, opcion, enviado) => {
    const tomado = makePedido({ estado: 'TOMADO', repartidorId: delivery._id, numero: 72 })
    let cancelado = false
    let body: unknown
    server.use(
      http.get(`${API}/pedidos`, () => HttpResponse.json(paginated(cancelado ? [] : [tomado]))),
      http.post(`${API}/pedidos/:id/cancelar`, async ({ request }) => {
        body = await request.json()
        cancelado = true
        return HttpResponse.json({ ...tomado, estado: 'CANCELADO', canceladoAt: '2026-11-15T23:00:00.000Z', motivoCancelacion: enviado })
      }),
    )
    const { user } = renderApp('/entregas?tab=pendientes', { usuario: delivery })

    await user.click(await screen.findByRole('button', { name: 'No se pudo entregar' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('No se pudo entregar el pedido #72')).toBeInTheDocument()
    expect(within(dialog).getByText(/Coordiná con el vendedor para devolverle el paquete/)).toBeInTheDocument()
    // CU-34: primero dice si fue; hasta entonces no hay motivo que elegir.
    expect(within(dialog).queryByLabelText('Motivo')).not.toBeInTheDocument()
    await user.click(within(dialog).getByRole('radio', { name: /No llegué a ir/ }))
    const confirmar = within(dialog).getByRole('button', { name: 'Cancelar pedido' })
    // CU-25: sin motivo (o solo espacios) no se puede confirmar.
    expect(confirmar).toBeDisabled()
    expect(within(dialog).queryByRole('textbox')).not.toBeInTheDocument()
    await user.selectOptions(within(dialog).getByLabelText('Motivo'), opcion)
    if (opcion === 'Otro') {
      const texto = within(dialog).getByLabelText('Escribí el motivo')
      expect(texto).toHaveFocus()
      await user.type(texto, '   ')
      expect(confirmar).toBeDisabled()
      await user.type(texto, `${enviado} `)
      expect(within(dialog).getByText('21/500')).toBeInTheDocument()
    } else {
      expect(within(dialog).queryByRole('textbox')).not.toBeInTheDocument()
    }
    await user.click(confirmar)

    expect(await screen.findByText('Pedido #72 cancelado.')).toBeInTheDocument()
    expect(cancelado).toBe(true)
    expect(body).toEqual({ motivo: enviado })
  })

  it('el delivery fue y no se lo recibieron: queda como No recibido, sin mostrarle el monto del envío (CU-34)', async () => {
    const tomado = makePedido({ estado: 'TOMADO', repartidorId: delivery._id, numero: 72 })
    let body: unknown
    server.use(
      http.get(`${API}/pedidos`, () => HttpResponse.json(paginated(body ? [] : [tomado]))),
      http.post(`${API}/pedidos/:id/cancelar`, async ({ request }) => {
        body = await request.json()
        return HttpResponse.json({ ...tomado, estado: 'CANCELADO', canceladoAt: '2026-11-15T23:00:00.000Z', noRecibidoAt: '2026-11-15T23:00:00.000Z' })
      }),
    )
    const { user } = renderApp('/entregas?tab=pendientes', { usuario: delivery })

    await user.click(await screen.findByRole('button', { name: 'No se pudo entregar' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('radio', { name: /Sí, hice el viaje/ }))
    expect(within(dialog).queryByText(/Gs/)).not.toBeInTheDocument()
    const confirmar = within(dialog).getByRole('button', { name: 'Marcar como no recibido' })
    expect(confirmar).toBeDisabled()
    await user.selectOptions(within(dialog).getByLabelText('Motivo'), 'El cliente no quiso recibir el pedido')
    // Cambiar la respuesta borra el motivo elegido: es de la otra lista.
    await user.click(within(dialog).getByRole('radio', { name: /No llegué a ir/ }))
    expect(within(dialog).getByLabelText('Motivo')).toHaveValue('')
    await user.click(within(dialog).getByRole('radio', { name: /Sí, hice el viaje/ }))
    await user.selectOptions(within(dialog).getByLabelText('Motivo'), 'El cliente no quiso recibir el pedido')
    await user.click(confirmar)

    expect(await screen.findByText('Pedido #72 marcado como no recibido.')).toBeInTheDocument()
    expect(body).toEqual({ motivo: 'El cliente no quiso recibir el pedido', viajeHecho: true })
  })

  it('el vendedor ve por qué no se recibió y que debe solo el envío (CU-34)', async () => {
    const noRecibido = makePedido({
      estado: 'CANCELADO', repartidorId: delivery._id, canceladoAt: '2026-11-15T23:00:00.000Z', noRecibidoAt: '2026-11-15T23:00:00.000Z',
      motivoCancelacion: 'El cliente no quiso recibir el pedido', canceladoPor: delivery._id, canceladoPorNombre: 'Juan Delivery',
    })
    server.use(http.get(`${API}/pedidos/:id`, () => HttpResponse.json(noRecibido)))
    renderApp(`/pedidos/${noRecibido._id}`, { usuario: makeUsuario('VENDEDOR') })
    expect(await screen.findByText('Por qué no se recibió')).toBeInTheDocument()
    expect(screen.getByText('Lo marcó: Juan Delivery')).toBeInTheDocument()
    expect(screen.getByText('Debe el vendedor').closest('div')).toHaveTextContent('40.000 Gs')
    expect(screen.queryByText('A rendir')).not.toBeInTheDocument()
  })

  it('el detalle de un cancelado muestra el motivo y quién canceló, o "Sin motivo registrado" en los viejos', async () => {
    const conMotivo = makePedido({ estado: 'CANCELADO', canceladoAt: '2026-11-15T23:00:00.000Z', motivoCancelacion: 'El cliente no atiende', canceladoPor: delivery._id, canceladoPorNombre: 'Juan Delivery' })
    server.use(http.get(`${API}/pedidos/:id`, () => HttpResponse.json(conMotivo)))
    const vista = renderApp(`/pedidos/${conMotivo._id}`, { usuario: makeUsuario('VENDEDOR') })
    expect(await screen.findByText('El cliente no atiende')).toBeInTheDocument()
    expect(screen.getByText('Canceló: Juan Delivery')).toBeInTheDocument()
    vista.unmount()

    const viejo = makePedido({ estado: 'CANCELADO', canceladoAt: '2026-11-15T23:00:00.000Z', motivoCancelacion: '', canceladoPor: null })
    server.use(http.get(`${API}/pedidos/:id`, () => HttpResponse.json(viejo)))
    renderApp(`/pedidos/${viejo._id}`, { usuario: makeUsuario('VENDEDOR') })
    expect(await screen.findByText('Sin motivo registrado')).toBeInTheDocument()
    expect(screen.queryByText(/Canceló:/)).not.toBeInTheDocument()
  })

  it('el detalle de un pedido entregado muestra cómo se cobró, al vendedor y al delivery', async () => {
    const entregado = makePedido({ estado: 'ENTREGADO', repartidorId: delivery._id, pagoDirectoVendedor: true, montoTotal: 0, entregadoAt: '2026-11-15T23:15:00.000Z' })
    server.use(http.get(`${API}/pedidos/:id`, () => HttpResponse.json(entregado)))
    const vista = renderApp(`/pedidos/${entregado._id}`, { usuario: makeUsuario('VENDEDOR') })
    expect(await screen.findByText('Transferencia al vendedor')).toBeInTheDocument()
    vista.unmount()

    server.use(http.get(`${API}/pedidos/:id`, () => HttpResponse.json({ ...entregado, pagoDirectoVendedor: false, montoTotal: 25000 })))
    renderApp(`/entregas/${entregado._id}`, { usuario: delivery })
    expect(await screen.findByText('Cobro contraentrega')).toBeInTheDocument()
  })

  it('un pedido con pago directo le avisa al delivery que no cobre', async () => {
    server.use(http.get(`${API}/pedidos`, ({ request }) => {
      const params = new URL(request.url).searchParams
      return HttpResponse.json(paginated(params.get('estado') === 'INICIADO' ? [makePedido({ repartidorId: delivery._id, pagoDirectoVendedor: true, montoTotal: 0 })] : []))
    }))
    renderApp('/entregas', { usuario: delivery })
    expect(await screen.findByText(/No cobrar: el cliente ya le pagó al vendedor/)).toBeInTheDocument()
    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toContain('https://wa.me/595985444777')
  })

  it('el admin asigna un pedido a un delivery', async () => {
    const pedido = makePedido()
    let body: unknown
    server.use(
      http.get(`${API}/pedidos`, () => HttpResponse.json(paginated([pedido]))),
      http.get(`${API}/usuarios`, ({ request }) => {
        const rol = new URL(request.url).searchParams.get('rol')
        return HttpResponse.json(paginated(rol === 'REPARTIDOR' ? [delivery] : [makeUsuario('VENDEDOR')]))
      }),
      http.post(`${API}/pedidos/:id/asignar`, async ({ request }) => {
        body = await request.json()
        return HttpResponse.json({ ...pedido, repartidorId: delivery._id, asignadoPor: 'ADMIN' })
      }),
    )
    const { user } = renderApp('/admin/pedidos', { usuario: makeUsuario('ADMIN') })

    await user.click((await screen.findAllByRole('button', { name: /^Asignar/ }))[0])
    const dialog = await screen.findByRole('dialog')
    await user.selectOptions(within(dialog).getByLabelText('Delivery'), delivery._id)
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('Pedido #58 asignado a Carlos Gómez.')).toBeInTheDocument()
    expect(body).toEqual({ repartidorId: delivery._id })
  })

  it('el seguimiento muestra cuándo se le asignó el delivery', async () => {
    const historialAsignaciones = [{ repartidorId: delivery._id, por: makeUsuario('ADMIN')._id, at: '2026-12-20T15:00:00.000Z' }]
    let pedido = makePedido({ repartidorId: delivery._id, asignadoPor: 'ADMIN', historialAsignaciones })
    server.use(http.get(`${API}/pedidos/:id`, () => HttpResponse.json(pedido)))
    const vista = renderApp(`/pedidos/${pedido._id}`, { usuario: makeUsuario('VENDEDOR') })
    expect((await screen.findByText('Asignado', { selector: 'li span' })).closest('li')).toHaveTextContent('20/12/2026, 12:00')
    vista.unmount()

    pedido = makePedido()
    renderApp(`/pedidos/${pedido._id}`, { usuario: makeUsuario('VENDEDOR') })
    expect((await screen.findByText('Asignado', { selector: 'li span' })).closest('li')).toHaveTextContent('Pendiente')
  })

  it('el vendedor ve el nombre y el contacto del delivery', async () => {
    let pedido = makePedido({ repartidorId: delivery._id, repartidor: { nombre: 'Carlos Gómez', contacto: '0991 585 513', activo: true } })
    server.use(http.get(`${API}/pedidos/:id`, () => HttpResponse.json(pedido)))
    const vista = renderApp(`/pedidos/${pedido._id}`, { usuario: makeUsuario('VENDEDOR') })
    const seccion = (await screen.findByRole('heading', { name: 'Delivery' })).parentElement!.parentElement!
    expect(within(seccion).getByText('Carlos Gómez')).toBeInTheDocument()
    expect(within(seccion).getByRole('link', { name: /0991 585 513.*llamar/ })).toHaveAttribute('href', expect.stringMatching(/^tel:/))
    expect(within(seccion).getByRole('link', { name: /WhatsApp/ })).toBeInTheDocument()
    vista.unmount()

    pedido = makePedido({ repartidor: null })
    renderApp(`/pedidos/${pedido._id}`, { usuario: makeUsuario('VENDEDOR') })
    await screen.findByText('Importes')
    expect(screen.queryByRole('heading', { name: 'Delivery' })).not.toBeInTheDocument()
  })

  it('el vendedor puede editar un pedido asignado que nadie tomó', async () => {
    const pedido = makePedido({ repartidorId: delivery._id, asignadoPor: 'ZONA' })
    server.use(http.get(`${API}/pedidos/:id`, () => HttpResponse.json(pedido)))
    renderApp(`/pedidos/${pedido._id}`, { usuario: makeUsuario('VENDEDOR') })
    expect(await screen.findByText('Asignado')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Editar pedido' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancelar pedido' })).toBeInTheDocument()
  })

  it('guarda el pedido aunque no haya cambios, sin mandar un body vacío', async () => {
    const pedido = makePedido()
    let body: unknown
    server.use(
      http.get(`${API}/pedidos/:id`, () => HttpResponse.json(pedido)),
      http.get(`${API}/zonas`, () => HttpResponse.json(paginated([makeZona()]))),
      http.get(`${API}/productos`, () => HttpResponse.json(paginated([]))),
      http.patch(`${API}/pedidos/:id`, async ({ request }) => {
        body = await request.json()
        return HttpResponse.json(pedido)
      }),
    )
    const { user, router } = renderApp(`/pedidos/${pedido._id}/editar`, { usuario: makeUsuario('VENDEDOR') })
    await user.click(await screen.findByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument()
    expect(body).toEqual({ nombreCliente: pedido.nombreCliente })
    expect(router.state.location.pathname).toBe(`/pedidos/${pedido._id}`)
  })

  it.each([
    ['INICIADO', false],
    ['ENTREGADO', true],
  ] as const)('al editar un pedido viejo %s, el envío incluido en el precio se conserva: %s', async (estado, incluido) => {
    // Se guardó cobrando 310.000: el precio ya incluía los 40.000 del envío.
    const pedido = makePedido({ estado, montoTotal: 310000, montoARendir: 270000 })
    server.use(
      http.get(`${API}/pedidos/:id`, () => HttpResponse.json(pedido)),
      http.get(`${API}/zonas`, () => HttpResponse.json(paginated([makeZona()]))),
    )
    renderApp(`/admin/pedidos/${pedido._id}/editar`, { usuario: makeUsuario('ADMIN') })
    await screen.findByRole('button', { name: 'Guardar cambios' })
    expect(screen.queryAllByText(/Delivery \(incluido en el precio\)/).length > 0).toBe(incluido)
    expect(screen.queryAllByText('350.000 Gs').length > 0).toBe(!incluido)
  })

  it('al editar, los campos obligatorios vacíos siguen sin poder guardarse', async () => {
    const pedido = makePedido()
    const patch = vi.fn()
    server.use(
      http.get(`${API}/pedidos/:id`, () => HttpResponse.json(pedido)),
      http.get(`${API}/zonas`, () => HttpResponse.json(paginated([makeZona()]))),
      http.get(`${API}/productos`, () => HttpResponse.json(paginated([]))),
      http.patch(`${API}/pedidos/:id`, () => {
        patch()
        return HttpResponse.json(pedido)
      }),
    )
    const { user } = renderApp(`/pedidos/${pedido._id}/editar`, { usuario: makeUsuario('VENDEDOR') })
    await user.clear(await screen.findByDisplayValue(pedido.nombreCliente))
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText('El nombre del cliente es obligatorio')).toBeInTheDocument()
    expect(patch).not.toHaveBeenCalled()
  })
})

describe('pantalla Deliverys (CU-14)', () => {
  it('lista la carga de cada delivery y enlaza al listado filtrado', async () => {
    const delivery = makeUsuario('REPARTIDOR')
    server.use(
      http.get(`${API}/pedidos/resumen-deliverys`, () =>
        HttpResponse.json({
          datos: [
            {
              repartidorId: delivery._id,
              nombre: 'Carlos Gómez',
              contacto: '0991 585 513',
              activo: true,
              total: 7,
              asignados: 3,
              tomados: 4,
              zonas: [{ zonaId: '6737b000c2b4e8a1d4f00010', zonaNombre: 'Asunción', total: 4, asignados: 1, tomados: 3 }],
              pendienteRendir: { pedidos: 3, monto: 410000 },
            },
          ],
          sinAsignar: { total: 2, asignados: 2, tomados: 0, zonas: [] },
        }),
      ),
    )
    renderApp('/admin/deliverys', { usuario: makeUsuario('ADMIN') })

    expect(await screen.findByText('Carlos Gómez')).toBeInTheDocument()
    expect(screen.getByText('3 asignados sin retirar · 4 tomados')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ver 7 pedidos en curso de Carlos Gómez' })).toHaveAttribute(
      'href',
      `/admin/pedidos?activos=true&repartidorId=${delivery._id}`,
    )
    expect(screen.getByRole('link', { name: /Asunción/ })).toHaveAttribute(
      'href',
      `/admin/pedidos?activos=true&repartidorId=${delivery._id}&zonaId=6737b000c2b4e8a1d4f00010`,
    )
    expect(screen.getByRole('link', { name: 'Ver 2 pedidos sin asignar' })).toHaveAttribute('href', '/admin/pedidos?activos=true&sinAsignar=true')
    expect(screen.getByRole('link', { name: 'Ver los 3 pedidos sin rendir de Carlos Gómez' })).toHaveAttribute(
      'href',
      `/admin/pedidos?estado=ENTREGADO&rendido=false&repartidorId=${delivery._id}`,
    )
  })

  it('"Rindió todo" marca como rendidos todos los pendientes del delivery (CU-18)', async () => {
    const delivery = makeUsuario('REPARTIDOR')
    let body: unknown
    const carga = (pedidos: number, monto: number) => ({
      repartidorId: delivery._id, nombre: 'Carlos Gómez', activo: true, total: 0, asignados: 0, tomados: 0, zonas: [], pendienteRendir: { pedidos, monto },
    })
    server.use(
      http.get(`${API}/pedidos/resumen-deliverys`, () =>
        HttpResponse.json({ datos: [body ? carga(0, 0) : carga(3, 410000)], sinAsignar: { total: 0, asignados: 0, tomados: 0, zonas: [] } }),
      ),
      http.post(`${API}/pedidos/rendicion`, async ({ request }) => {
        body = await request.json()
        return HttpResponse.json({ actualizados: 3 })
      }),
    )
    const { user } = renderApp('/admin/deliverys', { usuario: makeUsuario('ADMIN') })

    expect(await screen.findByText('410.000 Gs')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Rindió todo/ }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/sus 3 pedidos entregados sin rendir \(410\.000 Gs\)/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Sí, rindió todo' }))

    expect(await screen.findByText('3 pedidos marcados como rendido.')).toBeInTheDocument()
    expect(body).toEqual({ repartidorId: delivery._id, rendido: true })
    expect(await screen.findByText('Rindió todo lo que cobró.')).toBeInTheDocument()
  })
})

describe('rendición de los deliverys (CU-18)', () => {
  it('el admin selecciona entregados y los marca como rendidos con la fecha elegida', async () => {
    const delivery = makeUsuario('REPARTIDOR')
    const entregado = (id: string, numero: number, montoTotal: number, extra: Partial<Pedido> = {}) =>
      makePedido({ _id: id, numero, estado: 'ENTREGADO', repartidorId: delivery._id, entregadoAt: '2026-12-10T15:00:00.000Z', montoTotal, ...extra })
    const pedidos = [
      entregado('6737c000c2b4e8a1d4f00401', 81, 120000),
      entregado('6737c000c2b4e8a1d4f00402', 82, 80000),
      entregado('6737c000c2b4e8a1d4f00403', 83, 50000, { rendidoAt: '2026-12-12T03:00:00.000Z' }),
      makePedido({ _id: '6737c000c2b4e8a1d4f00404', numero: 84, estado: 'TOMADO', repartidorId: delivery._id }),
    ]
    let query: URLSearchParams | undefined
    let body: unknown
    server.use(
      http.get(`${API}/pedidos`, ({ request }) => {
        const params = new URL(request.url).searchParams
        // El contador de entregados (limite=1) no es la lista.
        if (params.get('limite') !== '1') query = params
        return HttpResponse.json(paginated(pedidos))
      }),
      http.get(`${API}/usuarios`, () => HttpResponse.json(paginated([delivery]))),
      http.get(`${API}/zonas`, () => HttpResponse.json(paginated([]))),
      http.post(`${API}/pedidos/rendicion`, async ({ request }) => {
        body = await request.json()
        return HttpResponse.json({ actualizados: 2 })
      }),
    )
    const { user } = renderApp(`/admin/pedidos?estado=ENTREGADO&rendido=false&repartidorId=${delivery._id}`, { usuario: makeUsuario('ADMIN') })

    expect(await screen.findAllByText('#81')).not.toHaveLength(0)
    expect(screen.getAllByText('Rendido 12/12/26')).not.toHaveLength(0)
    expect(query?.get('rendido')).toBe('false')
    expect(screen.getByLabelText('Rendición')).toHaveValue('false')
    await user.click(screen.getByRole('checkbox', { name: 'Seleccionar todos los pedidos de la página' }))
    const barra = screen.getByRole('region', { name: 'Pedidos seleccionados' })
    expect(within(barra).getByText('4 pedidos seleccionados')).toBeInTheDocument()
    // El pedido en curso se puede seleccionar (para imprimir), pero no entra en la rendición.
    expect(within(barra).getByText('Cobrado por el delivery: 250.000 Gs')).toBeInTheDocument()
    // Uno ya estaba rendido: se puede desmarcar aparte.
    expect(within(barra).getByRole('button', { name: 'Desmarcar (1)' })).toBeInTheDocument()

    const fecha = within(barra).getByLabelText('Fecha de rendición')
    await user.clear(fecha)
    await user.type(fecha, '2026-12-15')
    await user.click(within(barra).getByRole('button', { name: 'Marcar como rendidos (2)' }))

    expect(await screen.findByText('2 pedidos marcados como rendido.')).toBeInTheDocument()
    expect(body).toEqual({ ids: ['6737c000c2b4e8a1d4f00401', '6737c000c2b4e8a1d4f00402'], rendido: true, fecha: '2026-12-15' })
    expect(screen.queryByRole('region', { name: 'Pedidos seleccionados' })).not.toBeInTheDocument()
  })

  it('el admin imprime los pedidos seleccionados, una hoja por pedido', async () => {
    const delivery = makeUsuario('REPARTIDOR')
    const pedidos = [
      makePedido({ _id: '6737c000c2b4e8a1d4f00412', numero: 92, nombreCliente: 'Ana Duarte', repartidorId: delivery._id, estado: 'TOMADO', observaciones: 'Tocar timbre' }),
      makePedido({
        _id: '6737c000c2b4e8a1d4f00411',
        numero: 91,
        nombreCliente: 'Bruno Sosa',
        pagoDirectoVendedor: true,
        ubicacionEntrega: { direccion: 'https://maps.app.goo.gl/abc123' },
      }),
      makePedido({ _id: '6737c000c2b4e8a1d4f00413', numero: 93, nombreCliente: 'Carla Ríos' }),
    ]
    server.use(
      http.get(`${API}/pedidos`, () => HttpResponse.json(paginated(pedidos))),
      http.get(`${API}/usuarios`, ({ request }) =>
        HttpResponse.json(paginated(new URL(request.url).searchParams.get('rol') === 'REPARTIDOR' ? [delivery] : [])),
      ),
      http.get(`${API}/zonas`, () => HttpResponse.json(paginated([]))),
    )
    const print = vi.spyOn(window, 'print').mockImplementation(() => {
      // Al abrir el diálogo, las hojas ya están en la página.
      const hojas = within(screen.getByTestId('impresion-pedidos')).getAllByRole('article')
      expect(hojas.map((hoja) => hoja.getAttribute('aria-label'))).toEqual(['Pedido #91', 'Pedido #92'])
    })
    const { user } = renderApp('/admin/pedidos', { usuario: makeUsuario('ADMIN') })

    await user.click(await screen.findByRole('checkbox', { name: 'Seleccionar el pedido #92' }))
    await user.click(screen.getByRole('checkbox', { name: 'Seleccionar el pedido #91' }))
    const barra = screen.getByRole('region', { name: 'Pedidos seleccionados' })
    // Sin entregados en la selección no hay nada que rendir.
    expect(within(barra).queryByRole('button', { name: /Marcar como rendidos/ })).not.toBeInTheDocument()
    await user.click(within(barra).getByRole('button', { name: 'Imprimir' }))

    expect(print).toHaveBeenCalledTimes(1)
    const [bruno, ana] = within(screen.getByTestId('impresion-pedidos')).getAllByRole('article')
    expect(within(ana).getByText('Ana Duarte')).toBeInTheDocument()
    expect(within(ana).getByText(`${delivery.nombre} · ${delivery.contacto}`)).toBeInTheDocument()
    expect(within(ana).getByText('Tocar timbre')).toBeInTheDocument()
    expect(within(ana).getByText('350.000 Gs')).toBeInTheDocument()
    expect(within(bruno).getByText('No cobrar')).toBeInTheDocument()
    expect(within(bruno).getByText('https://maps.app.goo.gl/abc123')).toBeInTheDocument()
    // En el estado y en el delivery.
    expect(within(bruno).getAllByText('Sin asignar')).toHaveLength(2)

    // Al cerrar el diálogo de impresión, las hojas se van.
    window.dispatchEvent(new Event('afterprint'))
    await waitFor(() => expect(screen.queryByTestId('impresion-pedidos')).not.toBeInTheDocument())
    print.mockRestore()
  })

  it('imprime el delivery asignado después de seleccionar, aunque el pedido salga del listado', async () => {
    const delivery = makeUsuario('REPARTIDOR')
    let pedido = makePedido({ numero: 94 })
    server.use(
      http.get(`${API}/pedidos`, ({ request }) => {
        const sinAsignar = new URL(request.url).searchParams.get('sinAsignar') === 'true'
        return HttpResponse.json(paginated(sinAsignar && pedido.repartidorId ? [] : [pedido]))
      }),
      http.post(`${API}/pedidos/:id/asignar`, () => {
        pedido = { ...pedido, repartidorId: delivery._id, asignadoPor: 'ADMIN' }
        return HttpResponse.json(pedido)
      }),
      http.get(`${API}/usuarios`, ({ request }) =>
        HttpResponse.json(paginated(new URL(request.url).searchParams.get('rol') === 'REPARTIDOR' ? [delivery] : [])),
      ),
      http.get(`${API}/zonas`, () => HttpResponse.json(paginated([]))),
    )
    const print = vi.spyOn(window, 'print').mockImplementation(() => {})
    const { user } = renderApp('/admin/pedidos?estado=SIN_ASIGNAR', { usuario: makeUsuario('ADMIN') })

    await user.click(await screen.findByRole('checkbox', { name: 'Seleccionar el pedido #94' }))
    await user.click(screen.getAllByRole('button', { name: /^Asignar/ })[0]!)
    const dialog = screen.getByRole('dialog')
    await user.selectOptions(within(dialog).getByLabelText('Delivery'), delivery._id)
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('Ningún pedido coincide con los filtros')).toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: 'Imprimir' }))

    const hoja = within(screen.getByTestId('impresion-pedidos')).getByRole('article')
    expect(within(hoja).getByText(`${delivery.nombre} · ${delivery.contacto}`)).toBeInTheDocument()
    expect(within(hoja).getByText('Asignado')).toBeInTheDocument()
    window.dispatchEvent(new Event('afterprint'))
    print.mockRestore()
  })
})

describe('filtro por estado visible', () => {
  const delivery = makeUsuario('REPARTIDOR')

  it('separa "Sin asignar" de "Asignado" y no se contradice con el delivery elegido', async () => {
    let query = new URLSearchParams()
    server.use(
      http.get(`${API}/pedidos`, ({ request }) => {
        const params = new URL(request.url).searchParams
        // El contador de entregados usa el mismo endpoint.
        if (params.get('estado') !== 'ENTREGADO') query = params
        return HttpResponse.json(paginated([]))
      }),
      http.get(`${API}/usuarios`, ({ request }) =>
        HttpResponse.json(paginated(new URL(request.url).searchParams.get('rol') === 'REPARTIDOR' ? [delivery] : [])),
      ),
      http.get(`${API}/zonas`, () => HttpResponse.json(paginated([]))),
    )
    const { user } = renderApp('/admin/pedidos', { usuario: makeUsuario('ADMIN') })
    const estado = await screen.findByLabelText('Estado')
    expect(within(estado).queryByRole('option', { name: 'Iniciado' })).not.toBeInTheDocument()

    await user.selectOptions(estado, 'Asignado')
    await waitFor(() => expect([query.get('estado'), query.get('sinAsignar')]).toEqual(['INICIADO', 'false']))
    await user.selectOptions(estado, 'Sin asignar')
    await waitFor(() => expect([query.get('estado'), query.get('sinAsignar')]).toEqual(['INICIADO', 'true']))

    // Elegir un delivery saca "Sin asignar": la API ignoraría sinAsignar y mostraría asignados.
    const selectDelivery = screen.getByLabelText('Delivery')
    await within(selectDelivery).findByRole('option', { name: delivery.nombre })
    await user.selectOptions(selectDelivery, delivery._id)
    await waitFor(() => expect([query.get('estado'), query.get('repartidorId')]).toEqual([null, delivery._id]))
    expect(estado).toHaveValue('')
  })
})

describe('importes de un pedido del catálogo (CU-22)', () => {
  it('elegir un producto del catálogo completa precio y costo y muestra la ganancia', async () => {
    const zona = makeZona({ _id: '6737b000c2b4e8a1d4f00010', nombre: 'Luque', costoDelivery: 38000, requiereTransportadora: false })
    const remera = makeProductoGeneral({ precioProveedor: 30000, precioSugerido: 45000 })
    let body: Record<string, unknown> | undefined
    server.use(
      http.get(`${API}/zonas`, () => HttpResponse.json(paginated([zona]))),
      ...conCatalogo(remera),
      http.post(`${API}/pedidos`, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>
        return HttpResponse.json(makePedido({ _id: '6737c000c2b4e8a1d4f00300', numero: 62 }), { status: 201 })
      }),
      http.get(`${API}/pedidos/:id`, () => HttpResponse.json(makePedido({ _id: '6737c000c2b4e8a1d4f00300', numero: 62 }))),
    )
    const { user } = renderApp('/pedidos/nuevo', { usuario: makeUsuario('VENDEDOR') })

    // Sin productos ni zona todavía no hay importe que mostrar.
    expect(await screen.findByText('El delivery le cobra el total al cliente al entregar.')).toBeInTheDocument()
    await user.type(await screen.findByLabelText('Nombre del cliente'), 'SR. LIMMO PIPO')
    await user.type(screen.getByLabelText('Contacto'), '0981 222 333')
    await user.selectOptions(screen.getByLabelText('Zona de entrega'), zona._id)
    await agregarRemera(user)
    expect(screen.getByText('El delivery le cobra 83.000 Gs al cliente al entregar.')).toBeInTheDocument()
    expect(screen.getByLabelText('Precio de venta')).toHaveValue('45.000')
    expect(screen.getByLabelText('Tu costo')).toHaveValue('30.000')
    const resumen = screen.getByText('Resumen').closest('div')!.parentElement!
    expect(within(resumen).getByText('Ganancia')).toBeInTheDocument()
    // Venta 45.000 − costo 30.000: el envío lo paga el cliente aparte.
    expect(within(resumen).getByText('15.000 Gs')).toBeInTheDocument()

    await user.type(screen.getByLabelText(/Entrega: dirección o link/), 'Av. Principal 123, Luque')
    // Solo se ofrece contraentrega: la transferencia y el pago mixto quedaron para los pedidos que ya los tenían.
    expect(screen.getByRole('radio', { name: /Cobro contraentrega/ })).toBeChecked()
    expect(screen.queryByRole('radio', { name: /Transferencia al vendedor|Pago mixto/ })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Crear pedido' }))

    expect(await screen.findByText(/Pedido #62 creado/)).toBeInTheDocument()
    expect(body).toMatchObject({
      productos: [{ catalogoId: remera._id, varianteId: remera.variantes[0]._id, cantidad: 1, precioUnitario: 45000 }],
    })
    expect(body).not.toHaveProperty('montoTransferencia')
    expect(body).not.toHaveProperty('pagoDirectoVendedor')
    expect(body).not.toHaveProperty('vendedorId')
  })
})

describe('boleta de depósito (CU-17)', () => {
  const delivery = makeUsuario('REPARTIDOR')
  const KEY = 'pedidos/6737c000c2b4e8a1d4f00101/boleta-3f2b8c1e-9a4d-4e7b-b1c2-5d6e7f8a9b0c.pdf'
  const R2 = 'https://boletas.r2.test/pedidos/6737c000c2b4e8a1d4f00101/boleta.pdf'

  it('el delivery sube la boleta: pide URL, la sube directo a R2 y confirma la key', async () => {
    const tomado = makePedido({ estado: 'TOMADO', repartidorId: delivery._id, tomadoAt: '2026-11-26T14:00:00.000Z' })
    const llamadas: string[] = []
    let pedirBody: unknown
    let putHeaders: Headers | undefined
    let confirmarBody: unknown
    server.use(
      http.get(`${API}/pedidos/:id`, () => HttpResponse.json(tomado)),
      http.post(`${API}/pedidos/:id/boleta/url-subida`, async ({ request }) => {
        llamadas.push('url')
        pedirBody = await request.json()
        return HttpResponse.json(
          { url: R2, key: KEY, metodo: 'PUT', headers: { 'Content-Type': 'application/pdf' }, expiraEn: '2026-11-26T18:05:00.000Z' },
          { status: 201 },
        )
      }),
      http.put(R2, ({ request }) => {
        llamadas.push('put')
        putHeaders = request.headers
        return new HttpResponse(null, { status: 200 })
      }),
      http.patch(`${API}/pedidos/:id/boleta`, async ({ request }) => {
        llamadas.push('confirmar')
        confirmarBody = await request.json()
        return HttpResponse.json({
          ...tomado,
          boleta: { key: KEY, contentType: 'application/pdf', tamano: 4, subidaAt: '2026-11-26T18:01:12.000Z', subidaPor: delivery._id },
        })
      }),
    )
    const { user, container } = renderApp(`/entregas/${tomado._id}`, { usuario: delivery })

    expect(await screen.findByRole('heading', { name: 'Boleta de depósito' })).toBeInTheDocument()
    const archivo = new File(['%PDF'], 'boleta.pdf', { type: 'application/pdf' })
    await user.upload(container.querySelector<HTMLInputElement>('input[type="file"]')!, archivo)

    expect(await screen.findByText('Boleta del pedido #58 subida.')).toBeInTheDocument()
    expect(llamadas).toEqual(['url', 'put', 'confirmar'])
    expect(pedirBody).toEqual({ contentType: 'application/pdf', tamano: 4 })
    // Directo a R2: con el Content-Type firmado y sin el token de la API.
    expect(putHeaders?.get('content-type')).toBe('application/pdf')
    expect(putHeaders?.get('authorization')).toBeNull()
    expect(confirmarBody).toEqual({ key: KEY })
    expect(screen.getByRole('button', { name: /Reemplazar boleta/ })).toBeInTheDocument()
  })

  it('el vendedor ve la boleta con una URL firmada', async () => {
    const entregado = makePedido({
      estado: 'ENTREGADO',
      repartidorId: delivery._id,
      boleta: { key: KEY.replace('.pdf', '.jpg'), contentType: 'image/jpeg', tamano: 284512, subidaAt: '2026-11-26T18:01:12.000Z', subidaPor: delivery._id },
    })
    server.use(
      http.get(`${API}/pedidos/:id/boleta`, () =>
        HttpResponse.json({ url: 'https://boletas.r2.test/firmada.jpg', contentType: 'image/jpeg', expiraEn: '2026-11-26T18:10:00.000Z' }),
      ),
      http.get(`${API}/pedidos/:id`, () => HttpResponse.json(entregado)),
    )
    const { user } = renderApp(`/pedidos/${entregado._id}`, { usuario: makeUsuario('VENDEDOR') })

    await user.click(await screen.findByRole('button', { name: 'Ver boleta' }))
    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByRole('img', { name: /Boleta de depósito del pedido #58/ })).toHaveAttribute('src', 'https://boletas.r2.test/firmada.jpg')
    // El vendedor no puede subirla.
    expect(screen.queryByRole('button', { name: /Subir boleta|Reemplazar boleta/ })).not.toBeInTheDocument()
  })

  it('en una zona sin transportadora no aparece la boleta', async () => {
    const pedido = makePedido({ estado: 'TOMADO', repartidorId: delivery._id, zonaRequiereTransportadora: false })
    server.use(http.get(`${API}/pedidos/:id`, () => HttpResponse.json(pedido)))
    renderApp(`/entregas/${pedido._id}`, { usuario: delivery })
    expect(await screen.findByRole('button', { name: /Marcar como entregado/ })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Boleta de depósito' })).not.toBeInTheDocument()
  })
})

describe('forma de cobro al editar', () => {
  it.each([
    ['contraentrega', {}, 1],
    ['pago mixto', { montoTransferencia: 100000, montoTotal: 250000 }, 2],
  ])('un pedido con %s solo ofrece contraentrega y lo que ya tenía', async (_caso, cobro, cantidad) => {
    const pedido = makePedido(cobro)
    server.use(
      http.get(`${API}/pedidos/:id`, () => HttpResponse.json(pedido)),
      http.get(`${API}/zonas`, () => HttpResponse.json(paginated([makeZona()]))),
    )
    const { user } = renderApp(`/admin/pedidos/${pedido._id}/editar`, { usuario: makeUsuario('ADMIN') })
    const contraentrega = await screen.findByRole('radio', { name: /Cobro contraentrega/ })
    const grupo = within(screen.getByRole('group', { name: '¿Cómo paga el cliente?' }))
    expect(grupo.getAllByRole('radio')).toHaveLength(cantidad)
    // Pasarlo a contraentrega no hace desaparecer la opción guardada: se puede volver atrás.
    await user.click(contraentrega)
    expect(grupo.getAllByRole('radio')).toHaveLength(cantidad)
  })
})
