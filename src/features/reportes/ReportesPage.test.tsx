import { screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { makeUsuario, paginated } from '@/test/fixtures'
import { renderApp } from '@/test/renderApp'
import { API, server } from '@/test/server'

const TOTAL = 230
const vendedores = Array.from({ length: TOTAL }, (_, index) =>
  makeUsuario('VENDEDOR', { _id: `vendedor-${index + 1}`, nombre: index + 1 === TOTAL ? 'Zunilda Benítez' : `Vendedor ${String(index + 1).padStart(3, '0')}` }),
)

/** API con el tope real de 100 usuarios por página. */
function montar() {
  const reportes: URLSearchParams[] = []
  server.use(
    http.get(`${API}/zonas`, () => HttpResponse.json(paginated([]))),
    http.get(`${API}/usuarios`, ({ request }) => {
      const params = new URL(request.url).searchParams
      if (params.get('rol') !== 'VENDEDOR') return HttpResponse.json(paginated([]))
      const pagina = Number(params.get('pagina') ?? 1)
      const limite = Math.min(100, Number(params.get('limite')))
      return HttpResponse.json({ datos: vendedores.slice((pagina - 1) * limite, pagina * limite), total: TOTAL, pagina, limite })
    }),
    http.get(`${API}/reportes/mensual`, ({ request }) => {
      reportes.push(new URL(request.url).searchParams)
      return HttpResponse.json({ error: 'x' }, { status: 413 })
    }),
  )
  return { reportes, ...renderApp('/reportes', { usuario: makeUsuario('ADMIN') }) }
}

describe('filtro por vendedor del reporte', () => {
  it('lista a todos aunque ocupen varias páginas de la API', async () => {
    const { user } = montar()
    await user.click(await screen.findByRole('combobox', { name: /Vendedor/ }))
    await screen.findByRole('option', { name: 'Zunilda Benítez' })
    // Todos + 230 (los <option> de zona y delivery no están en esta lista).
    expect(screen.getByRole('listbox', { name: 'Vendedores' }).children).toHaveLength(TOTAL + 1)
  })

  it('busca sin tildes, elige con Enter sin descargar y filtra el reporte', async () => {
    const { user, reportes } = montar()
    const combo = await screen.findByRole('combobox', { name: /Vendedor/ })
    await user.click(combo)
    await screen.findByRole('option', { name: 'Zunilda Benítez' })
    await user.type(combo, 'benitez{Enter}')
    expect(combo).toHaveValue('Zunilda Benítez')
    expect(combo).toHaveAttribute('aria-expanded', 'false')
    expect(reportes).toHaveLength(0)

    await user.click(screen.getByRole('button', { name: /Descargar PDF/ }))
    await waitFor(() => expect(reportes).toHaveLength(1))
    expect(reportes[0].get('vendedorId')).toBe(`vendedor-${TOTAL}`)
  })

  it('un texto sin elegir vuelve a la selección anterior y borrar el texto vuelve a "Todos"', async () => {
    const { user, reportes } = montar()
    const combo = await screen.findByRole('combobox', { name: /Vendedor/ })
    await user.click(combo)
    await user.click(await screen.findByRole('option', { name: 'Vendedor 150' }))
    expect(combo).toHaveValue('Vendedor 150')

    await user.clear(combo)
    await user.type(combo, 'nadie')
    expect(screen.getByText('Sin resultados')).toBeInTheDocument()
    await user.tab()
    expect(combo).toHaveValue('Vendedor 150')

    await user.clear(combo)
    await user.tab()
    expect(combo).toHaveValue('')
    await user.click(screen.getByRole('button', { name: /Descargar PDF/ }))
    await waitFor(() => expect(reportes).toHaveLength(1))
    expect(reportes[0].has('vendedorId')).toBe(false)
  })
})
