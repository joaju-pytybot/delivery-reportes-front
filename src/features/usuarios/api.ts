import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import { apiFetch } from '@/lib/api/client'
import type { Paginated } from '@/lib/types'
import type { EstadoCuenta, Rol, Usuario } from './types'

export interface UsuarioInput {
  nombre: string
  correo: string
  password: string
  rol: Rol
  contacto?: string
  activo?: boolean
  tercerizado?: boolean
  /** null vuelve al valor por defecto. */
  costoFulfillment?: number | null
}

export interface UsuarioFiltros {
  rol?: Rol
  activo?: boolean
  estadoCuenta?: EstadoCuenta
  /** Parte del nombre, sin distinguir mayúsculas (hasta 100 caracteres). */
  q?: string
  pagina?: number
  limite?: number
}

export type DecisionCuenta = 'aceptar' | 'rechazar'

export const usuariosApi = {
  list: (filtros: UsuarioFiltros) => apiFetch<Paginated<Usuario>>('/usuarios', { query: { ...filtros } }),
  get: (id: string) => apiFetch<Usuario>(`/usuarios/${id}`),
  create: (input: UsuarioInput) => apiFetch<Usuario>('/usuarios', { method: 'POST', body: input }),
  update: (id: string, input: Partial<UsuarioInput>) => apiFetch<Usuario>(`/usuarios/${id}`, { method: 'PATCH', body: input }),
  decidir: (id: string, decision: DecisionCuenta) => apiFetch<Usuario>(`/usuarios/${id}/${decision}`, { method: 'POST' }),
}

export const usuarioKeys = {
  all: ['usuarios'] as const,
  list: (filtros: UsuarioFiltros) => ['usuarios', filtros] as const,
  pendientes: ['usuarios', 'pendientes'] as const,
  detail: (id: string) => ['usuarios', 'detalle', id] as const,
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

/** Un usuario cualquiera (solo ADMIN). El de la sesión es `useUsuario`, de auth. */
export function useUsuarioPorId(id: string) {
  return useQuery({ queryKey: usuarioKeys.detail(id), queryFn: () => usuariosApi.get(id) })
}

/** Cuántas cuentas esperan aprobación (solo ADMIN). Se vuelve a consultar sola para avisar sin recargar. */
export function useCuentasPendientes() {
  return useQuery({
    queryKey: usuarioKeys.pendientes,
    queryFn: () => usuariosApi.list({ estadoCuenta: 'PENDIENTE', limite: 1 }),
    select: (pagina) => pagina.total,
    // Cada 2 minutos: la API limita las solicitudes por IP.
    refetchInterval: 2 * 60_000,
  })
}

/** Máximo por página que acepta la API. */
const LIMITE_MAXIMO = 100

/** Todos los usuarios aceptados de un rol: recorre las páginas, porque la API no devuelve más de 100 por pedido. */
async function listarTodosPorRol(rol: Rol): Promise<Usuario[]> {
  const primera = await usuariosApi.list({ rol, pagina: 1, limite: LIMITE_MAXIMO })
  const paginas = Math.ceil(primera.total / LIMITE_MAXIMO)
  const resto = await Promise.all(
    Array.from({ length: Math.max(0, paginas - 1) }, (_, index) => usuariosApi.list({ rol, pagina: index + 2, limite: LIMITE_MAXIMO })),
  )
  // La API ordena por bytes (minúsculas y tildes al final): se reordena en español.
  return [primera, ...resto]
    .flatMap((pagina) => pagina.datos)
    // Las cuentas sin aceptar nunca tuvieron pedidos: no van en los selectores.
    .filter((usuario) => (usuario.estadoCuenta ?? 'ACEPTADA') === 'ACEPTADA')
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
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
    // Los resúmenes muestran datos del usuario: si el delivery es tercerizado, el fulfillment del vendedor o del proveedor.
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: usuarioKeys.all }),
        queryClient.invalidateQueries({ queryKey: ['pedidos', 'resumen-deliverys'] }),
        queryClient.invalidateQueries({ queryKey: ['pedidos', 'resumen-vendedor'] }),
        queryClient.invalidateQueries({ queryKey: ['saldos', 'proveedores'] }),
      ]),
  })
}

/** Acepta o rechaza una cuenta. También refresca si falla: puede que otro admin ya la haya resuelto. */
export function useDecidirCuenta() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: DecisionCuenta }) => usuariosApi.decidir(id, decision),
    onSettled: () =>
      Promise.all([queryClient.invalidateQueries({ queryKey: usuarioKeys.all }), queryClient.invalidateQueries({ queryKey: ['pedidos', 'resumen-deliverys'] })]),
  })
}
