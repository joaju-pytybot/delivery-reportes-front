import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { sessionStore } from '@/features/auth/session'
import { makeRentabilidad, paginated } from './fixtures'

/** Prefijo que matchea la API sin importar el origen (jsdom usa http://localhost:3000). */
export const API = '*/api/v1'

/**
 * Handlers base: GET /auth/me (lo llama AuthProvider al montar) devuelve el usuario de la sesión. La
 * consulta de duplicados la hace el formulario de pedidos del admin mientras se completa; la rentabilidad y las
 * compras las pide el detalle de un producto cada vez que lo abre un admin.
 */
const defaults = [
  http.get(`${API}/auth/me`, () => {
    const usuario = sessionStore.get().session?.usuario
    return usuario ? HttpResponse.json(usuario) : HttpResponse.json({ error: 'Autenticación requerida' }, { status: 401 })
  }),
  http.post(`${API}/pedidos/duplicados/consultar`, () => HttpResponse.json({ productos: [] })),
  http.get(`${API}/catalogo/proveedores`, () => HttpResponse.json({ datos: [] })),
  http.get(`${API}/catalogo/:id/rentabilidad`, () => HttpResponse.json(makeRentabilidad())),
  http.get(`${API}/catalogo/:id/movimientos`, () => HttpResponse.json(paginated([]))),
]

/** Servidor MSW compartido; cada test agrega sus handlers con server.use(...). */
export const server = setupServer(...defaults)
