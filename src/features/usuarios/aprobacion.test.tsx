import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { makeUsuario, paginated } from '@/test/fixtures'
import { renderApp } from '@/test/renderApp'
import { API, server } from '@/test/server'
import type { Usuario } from './types'

const admin = { usuario: makeUsuario('ADMIN') }
let usuarios: Usuario[]

/** API en memoria: filtra como la real y guarda las decisiones. */
beforeEach(() => {
  usuarios = [
    makeUsuario('ADMIN'),
    makeUsuario('VENDEDOR', { nombre: 'Nora Nueva', activo: false, estadoCuenta: 'PENDIENTE' }),
    // De una API anterior: sin el campo.
    makeUsuario('REPARTIDOR', { nombre: 'Carlos Gómez' }),
  ]
  const decidir = (cambios: Partial<Usuario>) => ({ params }: { params: Record<string, unknown> }) => {
    usuarios = usuarios.map((usuario) => (usuario._id === params.id ? { ...usuario, ...cambios } : usuario))
    return HttpResponse.json(usuarios.find((usuario) => usuario._id === params.id))
  }
  server.use(
    http.get(`${API}/usuarios`, ({ request }) => {
      const params = new URL(request.url).searchParams
      return HttpResponse.json(paginated(usuarios.filter((usuario) =>
        (!params.has('rol') || usuario.rol === params.get('rol')) &&
        (!params.has('activo') || String(usuario.activo) === params.get('activo')) &&
        (!params.has('estadoCuenta') || (usuario.estadoCuenta ?? 'ACEPTADA') === params.get('estadoCuenta')))))
    }),
    http.post(`${API}/usuarios/:id/aceptar`, decidir({ estadoCuenta: 'ACEPTADA', activo: true })),
    http.post(`${API}/usuarios/:id/rechazar`, decidir({ estadoCuenta: 'RECHAZADA', activo: false })),
    http.get(`${API}/pedidos`, () => HttpResponse.json(paginated([]))),
    http.get(`${API}/zonas`, () => HttpResponse.json(paginated([]))),
  )
})

const fila = async (nombre: string) => (await screen.findByText(nombre)).closest<HTMLElement>('.divide-y > div')!

describe('aprobación de cuentas (CU-01, CU-02)', () => {
  it('avisa al admin en cualquier pantalla y lo lleva a aceptarla', async () => {
    const { user, router } = renderApp('/admin/pedidos', admin)
    expect(await screen.findByText('Hay 1 cuenta esperando tu aprobación.')).toBeInTheDocument()
    // Todavía no es un vendedor que se pueda elegir.
    expect(screen.queryByRole('option', { name: 'Nora Nueva' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: 'Revisar' }))
    expect(router.state.location.search).toBe('?estado=pendientes')

    const nora = await fila('Nora Nueva')
    expect(screen.queryByText('Carlos Gómez')).not.toBeInTheDocument()
    expect(within(nora).queryByRole('button', { name: 'Activar' })).not.toBeInTheDocument()
    await user.click(within(nora).getByRole('button', { name: 'Aceptar' }))
    expect(await screen.findByText('Nora Nueva ya puede ingresar.')).toBeInTheDocument()
    expect(await screen.findByText('No hay cuentas esperando aprobación')).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Estado'), 'Activos')
    expect(within(await fila('Nora Nueva')).getByRole('button', { name: 'Desactivar' })).toBeInTheDocument()
    expect(screen.queryByText(/esperando tu aprobación/)).not.toBeInTheDocument()
  })

  it('la rechaza y después puede aceptarla', async () => {
    const { user } = renderApp('/admin/usuarios', admin)
    await user.click(within(await fila('Nora Nueva')).getByRole('button', { name: 'Rechazar' }))
    expect(await screen.findByText('Rechazaste la cuenta de Nora Nueva.')).toBeInTheDocument()
    await waitFor(async () => expect(within(await fila('Nora Nueva')).getByText('Rechazado')).toBeInTheDocument())
    const nora = await fila('Nora Nueva')
    expect(within(nora).queryByRole('button', { name: 'Rechazar' })).not.toBeInTheDocument()
    expect(within(nora).getByRole('button', { name: 'Aceptar' })).toBeInTheDocument()
    // Rechazada no es lo mismo que desactivada.
    await user.selectOptions(screen.getByLabelText('Estado'), 'Inactivos')
    expect(await screen.findByText('No hay usuarios con esos filtros')).toBeInTheDocument()
  })

  it('si otro admin ya la resolvió, lo dice y actualiza la lista', async () => {
    server.use(http.post(`${API}/usuarios/:id/rechazar`, () => {
      usuarios = usuarios.map((usuario) => (usuario.nombre === 'Nora Nueva' ? { ...usuario, estadoCuenta: 'ACEPTADA', activo: true } : usuario))
      return HttpResponse.json({ error: 'La cuenta ya no está pendiente' }, { status: 409 })
    }))
    const { user } = renderApp('/admin/usuarios', admin)
    await user.click(within(await fila('Nora Nueva')).getByRole('button', { name: 'Rechazar' }))
    expect(await screen.findByText('La cuenta ya no está pendiente')).toBeInTheDocument()
    await waitFor(async () => expect(within(await fila('Nora Nueva')).getByRole('button', { name: 'Desactivar' })).toBeInTheDocument())
  })

  it('al editar una cuenta pendiente no ofrece activarla', async () => {
    const { user } = renderApp('/admin/usuarios?estado=pendientes', admin)
    await user.click(within(await fila('Nora Nueva')).getByRole('button', { name: 'Editar' }))
    expect(screen.queryByRole('checkbox', { name: /Activo/ })).not.toBeInTheDocument()
  })

  it('no le pregunta por cuentas a quien no es admin', async () => {
    let consultas = 0
    server.use(http.get(`${API}/usuarios`, () => {
      consultas++
      return HttpResponse.json(paginated(usuarios))
    }))
    renderApp('/pedidos', { usuario: makeUsuario('VENDEDOR') })
    expect(await screen.findByRole('heading', { name: 'Mis pedidos' })).toBeInTheDocument()
    expect(consultas).toBe(0)
  })
})
