import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { makePedido, makeProductoGeneral, makeUsuario, makeZona, paginated } from '@/test/fixtures'
import { renderApp } from '@/test/renderApp'
import { API, server } from '@/test/server'
import { toListQuery } from './api'
import { accionesDisponibles } from './permisos'
import { estadoVisible, etiquetaEstado } from './types'

const zona = makeZona()
const remera = makeProductoGeneral()
const vendedor = makeUsuario('VENDEDOR')
const admin = makeUsuario('ADMIN')
const retenido = makePedido({ numero: 90, enRevision: true, vendedorId: vendedor._id })
const TITULO = 'Este cliente ya tiene un pedido del mismo producto con otro vendedor'

describe('pedido en revisión (CU-33)', () => {
  it('es un estado propio, que solo avanza si el admin lo aprueba', () => {
    expect(estadoVisible(retenido)).toBe('EN_REVISION')
    expect(etiquetaEstado(retenido)).toBe('En revisión')
    // La marca no importa en un pedido que ya avanzó.
    expect(estadoVisible({ ...retenido, estado: 'CANCELADO' })).toBe('CANCELADO')
    expect(toListQuery({ estado: 'EN_REVISION' })).toMatchObject({ estado: 'INICIADO', enRevision: true })
    expect(accionesDisponibles(retenido, admin)).toMatchObject({ aprobar: true, asignar: false, cancelar: true, editar: true })
    expect(accionesDisponibles(retenido, vendedor)).toMatchObject({ aprobar: false, cancelar: true, editar: true })
    expect(accionesDisponibles(makePedido(), admin)).toMatchObject({ aprobar: false, asignar: true })
  })

  it('al vendedor no le avisa mientras lo carga; al guardar le dice que quedó en revisión', async () => {
    let consultas = 0
    server.use(
      http.get(`${API}/zonas`, () => HttpResponse.json(paginated([zona]))),
      http.get(`${API}/catalogo/:id`, () => HttpResponse.json(remera)),
      http.post(`${API}/pedidos/duplicados/consultar`, () => {
        consultas++
        return HttpResponse.json({ productos: [remera._id] })
      }),
      http.post(`${API}/pedidos`, () => HttpResponse.json(retenido, { status: 201 })),
      http.get(`${API}/pedidos/:id`, () => HttpResponse.json(retenido)),
    )
    const { user } = renderApp(`/pedidos/nuevo?catalogo=${remera._id}`, { usuario: vendedor })
    const dialogo = within(await screen.findByRole('dialog', { name: 'Agregar Remera' }, { timeout: 5000 }))
    await user.click(dialogo.getByRole('radio', { name: /Rojo \/ M/ }))
    await user.click(dialogo.getByRole('button', { name: 'Agregar al pedido' }))
    await user.type(screen.getByLabelText('Contacto'), '0981 222 333')
    await user.type(screen.getByLabelText('Nombre del cliente'), 'Rosa Díaz')
    await user.selectOptions(screen.getByLabelText('Zona de entrega'), zona._id)
    await user.type(screen.getByLabelText(/Entrega: dirección o link/), 'Av. Principal 123')
    // Más que la espera del aviso, para que no pase solo por llegar antes.
    await new Promise((resolve) => setTimeout(resolve, 500))
    expect(screen.queryByText(TITULO)).not.toBeInTheDocument()
    expect(consultas).toBe(0)
    await user.click(screen.getByRole('button', { name: 'Crear pedido' }))
    expect(await screen.findByText(/Pedido #90 creado. Queda en revisión/)).toBeInTheDocument()
    expect(await screen.findByText('Pedido en revisión')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Aprobar pedido' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'comparar los pedidos' })).not.toBeInTheDocument()
  })

  it('al admin sí le avisa antes de guardar, y se va si deja de coincidir', async () => {
    const consultas: unknown[] = []
    server.use(
      http.get(`${API}/zonas`, () => HttpResponse.json(paginated([zona]))),
      http.get(`${API}/usuarios`, () => HttpResponse.json(paginated([]))),
      http.get(`${API}/catalogo/:id`, () => HttpResponse.json(remera)),
      http.post(`${API}/pedidos/duplicados/consultar`, async ({ request }) => {
        const consulta = (await request.json()) as { contactoCliente: string }
        consultas.push(consulta)
        return HttpResponse.json({ productos: consulta.contactoCliente === '0981 222 333' ? [remera._id] : [] })
      }),
    )
    const { user } = renderApp(`/admin/pedidos/nuevo?catalogo=${remera._id}`, { usuario: admin })
    const dialogo = within(await screen.findByRole('dialog', { name: 'Agregar Remera' }, { timeout: 5000 }))
    await user.click(dialogo.getByRole('radio', { name: /Rojo \/ M/ }))
    await user.click(dialogo.getByRole('button', { name: 'Agregar al pedido' }))
    await user.type(screen.getByLabelText('Contacto'), '0981 222 333')
    expect(await screen.findByText(TITULO)).toBeInTheDocument()
    expect(screen.getByText('Si lo guardás igual, sale como cualquier otro pedido.')).toBeInTheDocument()
    expect(consultas.at(-1)).toEqual({ contactoCliente: '0981 222 333', catalogoIds: [remera._id] })
    await user.type(screen.getByLabelText('Contacto'), '4')
    // El aviso se va al salir la consulta nueva: hay que esperarla, o le llega a la prueba siguiente.
    await waitFor(() => expect(consultas.at(-1)).toEqual({ contactoCliente: '0981 222 3334', catalogoIds: [remera._id] }))
    await waitFor(() => expect(screen.queryByText(TITULO)).not.toBeInTheDocument())
  })

  it('si la consulta falla, el formulario sigue igual', async () => {
    let consultas = 0
    server.use(
      http.get(`${API}/zonas`, () => HttpResponse.json(paginated([zona]))),
      http.get(`${API}/pedidos/:id`, () => HttpResponse.json(retenido)),
      http.post(`${API}/pedidos/duplicados/consultar`, async ({ request }) => {
        consultas++
        expect(await request.json()).toMatchObject({ pedidoId: retenido._id })
        return HttpResponse.json({ error: 'Error interno' }, { status: 500 })
      }),
    )
    const conCatalogo = { ...retenido, productos: [{ ...retenido.productos[0], catalogoId: remera._id, varianteId: remera.variantes[0]._id }] }
    server.use(http.get(`${API}/pedidos/:id`, () => HttpResponse.json(conCatalogo)))
    renderApp(`/admin/pedidos/${retenido._id}/editar`, { usuario: admin })
    expect(await screen.findByRole('button', { name: 'Guardar cambios' })).toBeEnabled()
    await waitFor(() => expect(consultas).toBe(1))
    expect(screen.queryByText(TITULO)).not.toBeInTheDocument()
    expect(screen.queryByText('Error interno')).not.toBeInTheDocument()
  })

  it('el admin lo aprueba desde el detalle, con la lista de duplicados a mano', async () => {
    let actual = retenido
    server.use(
      http.get(`${API}/pedidos/:id`, () => HttpResponse.json(actual)),
      http.get(`${API}/usuarios`, () => HttpResponse.json(paginated([]))),
      http.post(`${API}/pedidos/:id/aprobar`, async ({ request }) => {
        expect(await request.text()).toBe('')
        actual = { ...retenido, enRevision: false }
        return HttpResponse.json(actual)
      }),
    )
    const { user } = renderApp(`/admin/pedidos/${retenido._id}`, { usuario: admin })
    expect(await screen.findByRole('link', { name: 'comparar los pedidos' })).toHaveAttribute('href', '/admin/pedidos/duplicados')
    expect(screen.queryByRole('button', { name: 'Asignar delivery' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Aprobar pedido' }))
    await user.click(screen.getByRole('button', { name: 'Sí, aprobar' }))
    expect(await screen.findByText('Pedido #90 aprobado.')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Asignar delivery' })).toBeInTheDocument()
    expect(screen.queryByText('Pedido en revisión')).not.toBeInTheDocument()
  })
})
