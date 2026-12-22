import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import { apiFetch } from '@/lib/api/client'
import type { Paginated } from '@/lib/types'
import type { Rol, Usuario } from './types'

export interface UsuarioInput {
  nombre: string
  correo: string
  password: string
  rol: Rol
  contacto?: string
  activo?: boolean
  tercerizado?: boolean
}

export interface UsuarioFiltros {
  rol?: Rol
  activo?: boolean
  pagina?: number
  limite?: number
}

export const usuariosApi = {
  list: (filtros: UsuarioFiltros) => apiFetch<Paginated<Usuario>>('/usuarios', { query: { ...filtros } }),
  create: (input: UsuarioInput) => apiFetch<Usuario>('/usuarios', { method: 'POST', body: input }),
  update: (id: string, input: Partial<UsuarioInput>) => apiFetch<Usuario>(`/usuarios/${id}`, { method: 'PATCH', body: input }),
}

export const usuarioKeys = {
  all: ['usuarios'] as const,
  list: (filtros: UsuarioFiltros) => ['usuarios', filtros] as const,
  porRol: (rol: Rol) => ['usuarios', 'por-rol', rol] as const,
}

export function useUsuarios(filtros: UsuarioFiltros, enabled = true) {
  return useQuery({
    queryKey: usuarioKeys.list(filtros),
    queryFn: () => usuariosApi.list(filtros),
    placeholderData: keepPreviousData,
    enabled,
  })
}

/** Máximo por página que acepta la API. */
const LIMITE_MAXIMO = 100

/** Todos los usuarios de un rol: recorre las páginas, porque la API no devuelve más de 100 por pedido. */
async function listarTodosPorRol(rol: Rol): Promise<Usuario[]> {
  const primera = await usuariosApi.list({ rol, pagina: 1, limite: LIMITE_MAXIMO })
  const paginas = Math.ceil(primera.total / LIMITE_MAXIMO)
  const resto = await Promise.all(
    Array.from({ length: Math.max(0, paginas - 1) }, (_, index) => usuariosApi.list({ rol, pagina: index + 2, limite: LIMITE_MAXIMO })),
  )
  // La API ordena por bytes (minúsculas y tildes al final): se reordena en español.
  return [primera, ...resto].flatMap((pagina) => pagina.datos).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
}

/** Usuarios de un rol para selectores y para mostrar nombres (solo ADMIN). */
export function useUsuariosPorRol(rol: Rol, enabled = true) {
  const query = useQuery({
    queryKey: usuarioKeys.porRol(rol),
    queryFn: () => listarTodosPorRol(rol),
    staleTime: 60_000,
    enabled,
  })
  const porId = useMemo(() => new Map((query.data ?? []).map((usuario) => [usuario._id, usuario])), [query.data])
  return { ...query, porId }
}

export function useGuardarUsuario() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: Partial<UsuarioInput> }) =>
      id ? usuariosApi.update(id, input) : usuariosApi.create(input as UsuarioInput),
    // El resumen de deliverys (clave 'pedidos') muestra datos del usuario, como si es tercerizado.
    onSuccess: () =>
      Promise.all([queryClient.invalidateQueries({ queryKey: usuarioKeys.all }), queryClient.invalidateQueries({ queryKey: ['pedidos', 'resumen-deliverys'] })]),
  })
}
