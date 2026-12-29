import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { ids, makePedido, makeUsuario, paginated } from '@/test/fixtures'
import { renderApp } from '@/test/renderApp'
import { API, server } from '@/test/server'
import type { Pedido } from './types'

const delivery = makeUsuario('REPARTIDOR')
const entregado = makePedido({
  estado: 'ENTREGADO',
  repartidorId: delivery._id,
  tomadoAt: '2026-12-20T14:00:00.000Z',
  entregadoAt: '2026-12-20T15:00:00.000Z',
  rendidoAt: '2026-12-20T20:00:00.000Z',
})

function conPedido(inicial: Pedido) {
  let actual = inicial
  const bodies: Record<string, unknown>[] = []
  server.use(
    http.get(`${API}/usuarios`, () => HttpResponse.json(paginated([delivery]))),
    http.get(`${API}/pedidos/:id`, () => HttpResponse.json(actual)),
    http.post(`${API}/pedidos/:id/estado`, async ({ request }) => {
      const body = (await request.json()) as { estado: Pedido['estado']; motivo: string; fecha?: string }
      bodies.push(body)
      actual = {
        ...actual,
        estado: body.estado,
        entregadoAt: body.estado === 'ENTREGADO' ? '2026-12-19T03:00:00.000Z' : null,
        rendidoAt: body.estado === 'ENTREGADO' ? actual.rendidoAt : null,
        historialCambios: [
          {
            tipo: 'ESTADO',
            por: ids.ADMIN,
            porNombre: 'Ana Admin',
            at: '2026-12-21T15:00:00.000Z',
            estadoAnterior: actual.estado,
            estadoNuevo: body.estado,
            motivo: body.motivo,
            entregadoAtAnterior: actual.entregadoAt ?? undefined,
            ...(body.estado !== 'ENTREGADO' ? { rendicionDeshecha: { at: actual.rendidoAt!, por: ids.ADMIN, monto: actual.montoTotal } } : {}),
          },
        ],
      }
      return HttpResponse.json(actual)
    }),
  )
  return bodies
}

describe('el admin corrige el estado de un pedido (CU-26)', () => {
  it('pasa un entregado a tomado con motivo: avisa que se deshace la rendición y lo deja en el historial', async () => {
    const bodies = conPedido(entregado)
    const { user } = renderApp(`/admin/pedidos/${entregado._id}`, { usuario: makeUsuario('ADMIN') })

    await user.click(await screen.findByRole('button', { name: 'Cambiar estado' }))
    const dialog = screen.getByRole('dialog', { name: 'Cambiar estado · #58' })
    const confirmar = within(dialog).getByRole('button', { name: 'Cambiar estado' })
    expect(confirmar).toBeDisabled()

    await user.selectOptions(within(dialog).getByLabelText('Nuevo estado'), 'TOMADO')
    expect(within(dialog).getByText('Se deshace la rendición del delivery del 20/12/2026 (350.000 Gs).')).toBeInTheDocument()
    // Sin motivo no se puede confirmar.
    expect(confirmar).toBeDisabled()
    await user.type(within(dialog).getByLabelText('Motivo'), 'Se marcó entregado por error')
    await user.click(confirmar)

    expect(await screen.findByText('Pedido #58 ahora está tomado.')).toBeInTheDocument()
    expect(bodies).toEqual([{ estado: 'TOMADO', motivo: 'Se marcó entregado por error' }])
    expect(await screen.findByText('Historial de cambios')).toBeInTheDocument()
    expect(screen.getByText('Pasó de Entregado a Tomado')).toBeInTheDocument()
    expect(screen.getByText('Motivo: Se marcó entregado por error')).toBeInTheDocument()
    expect(screen.getByText('Se deshizo la rendición del 20/12/2026 (350.000 Gs).')).toBeInTheDocument()
  })

  it('al pasarlo a Cancelado el motivo se elige de la lista, y no queda puesto si cambia a otro estado', async () => {
    const bodies = conPedido(entregado)
    const { user } = renderApp(`/admin/pedidos/${entregado._id}`, { usuario: makeUsuario('ADMIN') })

    await user.click(await screen.findByRole('button', { name: 'Cambiar estado' }))
    const dialog = screen.getByRole('dialog')
    const estado = within(dialog).getByLabelText('Nuevo estado')
    await user.selectOptions(estado, 'CANCELADO')
    await user.selectOptions(within(dialog).getByLabelText('Motivo'), 'El cliente no responde')
    await user.selectOptions(estado, 'TOMADO')
    expect(within(dialog).getByLabelText('Motivo')).toHaveValue('')

    await user.selectOptions(estado, 'CANCELADO')
    const confirmar = within(dialog).getByRole('button', { name: 'Cambiar estado' })
    expect(confirmar).toBeDisabled()
    await user.selectOptions(within(dialog).getByLabelText('Motivo'), 'El cliente no responde')
    await user.click(confirmar)
    expect(await screen.findByText('Pedido #58 ahora está cancelado.')).toBeInTheDocument()
    expect(bodies).toEqual([{ estado: 'CANCELADO', motivo: 'El cliente no responde' }])
  })

  it('a un pedido ya cancelado le registra el viaje: pasa a No recibido (CU-34)', async () => {
    const cancelado = makePedido({ estado: 'CANCELADO', repartidorId: delivery._id, canceladoAt: '2026-12-20T15:00:00.000Z', motivoCancelacion: 'Otro' })
    const bodies = conPedido(cancelado)
    const { user } = renderApp(`/admin/pedidos/${cancelado._id}`, { usuario: makeUsuario('ADMIN') })

    await user.click(await screen.findByRole('button', { name: 'Cambiar estado' }))
    const dialog = screen.getByRole('dialog')
    await user.selectOptions(within(dialog).getByLabelText('Nuevo estado'), 'NO_RECIBIDO')
    expect(within(dialog).getByText(/El vendedor debe solo el envío \(40\.000 Gs\)/)).toBeInTheDocument()
    await user.selectOptions(within(dialog).getByLabelText('Motivo'), 'El cliente no quiso recibir el pedido')
    await user.click(within(dialog).getByRole('button', { name: 'Cambiar estado' }))
    await waitFor(() => expect(bodies).toEqual([{ estado: 'CANCELADO', viajeHecho: true, motivo: 'El cliente no quiso recibir el pedido' }]))
  })

  it('corrige la fecha de un entregado: manda la fecha y no deja confirmar con la misma ni con una futura', async () => {
    const bodies = conPedido(entregado)
    const { user } = renderApp(`/admin/pedidos/${entregado._id}`, { usuario: makeUsuario('ADMIN') })

    await user.click(await screen.findByRole('button', { name: 'Cambiar estado' }))
    const dialog = screen.getByRole('dialog')
    await user.selectOptions(within(dialog).getByLabelText('Nuevo estado'), 'ENTREGADO')
    await user.type(within(dialog).getByLabelText('Motivo'), 'Se entregó el día anterior')
    const fecha = within(dialog).getByLabelText('Fecha de entrega')
    const corregir = within(dialog).getByRole('button', { name: 'Corregir fecha' })
    expect(fecha).toHaveValue('2026-12-20')
    expect(within(dialog).getByText('Es la fecha que ya tiene')).toBeInTheDocument()
    expect(corregir).toBeDisabled()

    await user.clear(fecha)
    await user.type(fecha, '2099-01-01')
    expect(within(dialog).getByText('No puede ser una fecha futura')).toBeInTheDocument()
    await user.clear(fecha)
    await user.type(fecha, '2026-12-19')
    await user.click(corregir)

    expect(await screen.findByText('Pedido #58: fecha de entrega corregida.')).toBeInTheDocument()
    expect(bodies).toEqual([{ estado: 'ENTREGADO', motivo: 'Se entregó el día anterior', fecha: '2026-12-19' }])
  })

  it('sin delivery no deja pasar a Tomado ni Entregado; un 409 se muestra tal cual', async () => {
    const cancelado = makePedido({ estado: 'CANCELADO', canceladoAt: '2026-12-20T15:00:00.000Z' })
    server.use(
      http.get(`${API}/usuarios`, () => HttpResponse.json(paginated([delivery]))),
      http.get(`${API}/pedidos/:id`, () => HttpResponse.json(cancelado)),
      http.post(`${API}/pedidos/:id/estado`, () => HttpResponse.json({ error: 'No hay stock suficiente de Remera - Rojo / M (quedan 1)' }, { status: 409 })),
    )
    const { user } = renderApp(`/admin/pedidos/${cancelado._id}`, { usuario: makeUsuario('ADMIN') })

    await user.click(await screen.findByRole('button', { name: 'Cambiar estado' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('option', { name: 'Tomado (necesita un delivery)' })).toBeDisabled()
    expect(within(dialog).getByRole('option', { name: 'Entregado (necesita un delivery)' })).toBeDisabled()
    expect(within(dialog).getByText('Para pasarlo a Tomado, Entregado o No recibido, primero asigná un delivery.')).toBeInTheDocument()

    await user.selectOptions(within(dialog).getByLabelText('Nuevo estado'), 'INICIADO')
    await user.type(within(dialog).getByLabelText('Motivo'), 'Lo canceló por error')
    await user.click(within(dialog).getByRole('button', { name: 'Cambiar estado' }))
    expect(await screen.findByText('No hay stock suficiente de Remera - Rojo / M (quedan 1).')).toBeInTheDocument()
  })

  it('el vendedor no ve "Cambiar estado" ni el historial; el admin puede editar un entregado', async () => {
    const conHistorial = { ...entregado, historialCambios: [{ tipo: 'EDICION' as const, por: ids.ADMIN, at: '2026-12-21T15:00:00.000Z', campos: ['observaciones'] }] }
    server.use(
      http.get(`${API}/usuarios`, () => HttpResponse.json(paginated([delivery]))),
      http.get(`${API}/pedidos/:id`, () => HttpResponse.json(conHistorial)),
    )
    const vista = renderApp(`/pedidos/${entregado._id}`, { usuario: makeUsuario('VENDEDOR') })
    await screen.findByText('Importes')
    expect(screen.queryByRole('button', { name: 'Cambiar estado' })).not.toBeInTheDocument()
    expect(screen.queryByText('Historial de cambios')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Editar pedido' })).not.toBeInTheDocument()
    vista.unmount()

    renderApp(`/admin/pedidos/${entregado._id}`, { usuario: makeUsuario('ADMIN') })
    expect(await screen.findByRole('link', { name: 'Editar pedido' })).toBeInTheDocument()
    expect(screen.getByText('Editó el pedido')).toBeInTheDocument()
    expect(screen.getByText('Cambió: observaciones.')).toBeInTheDocument()
  })
})

describe('asignar el delivery de un pedido entregado (CU-12/26)', () => {
  it('no ofrece dejarlo sin delivery y avisa que la rendición se deshace', async () => {
    const otro = makeUsuario('REPARTIDOR', { _id: '6737a1f0c2b4e8a1d4f00099', nombre: 'Marta Ruiz' })
    server.use(
      http.get(`${API}/usuarios`, () => HttpResponse.json(paginated([delivery, otro]))),
      http.get(`${API}/pedidos/:id`, () => HttpResponse.json(entregado)),
    )
    const { user } = renderApp(`/admin/pedidos/${entregado._id}`, { usuario: makeUsuario('ADMIN') })

    await user.click(await screen.findByRole('button', { name: 'Cambiar delivery' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('Hoy lo tiene Carlos Gómez (lo entregó).')).toBeInTheDocument()
    expect(within(dialog).queryByRole('option', { name: 'Sin asignar' })).not.toBeInTheDocument()
    await user.selectOptions(within(dialog).getByLabelText('Delivery'), otro._id)
    expect(
      within(dialog).getByText('Ya se rindió el 20/12/2026: la rendición se deshace y Marta Ruiz pasa a deber lo que se cobró (350.000 Gs).'),
    ).toBeInTheDocument()
  })
})
