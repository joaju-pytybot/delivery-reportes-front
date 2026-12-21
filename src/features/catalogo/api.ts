import { useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiFetch } from '@/lib/api/client'
import type { Paginated } from '@/lib/types'
import { fotosApi, subirFoto } from './fotos'
import type { CatalogoFiltros, CrearProductoGeneral, EditarProductoGeneral, ProductoGeneral } from './types'

export const catalogoApi = {
  list: (filtros: CatalogoFiltros) => apiFetch<Paginated<ProductoGeneral>>('/catalogo', { query: { ...filtros } }),
  get: (id: string) => apiFetch<ProductoGeneral>(`/catalogo/${id}`),
  create: (input: CrearProductoGeneral) => apiFetch<ProductoGeneral>('/catalogo', { method: 'POST', body: input }),
  update: (id: string, input: EditarProductoGeneral) => apiFetch<ProductoGeneral>(`/catalogo/${id}`, { method: 'PATCH', body: input }),
  agregarVariante: (id: string, input: { nombre: string; stock: number }) =>
    apiFetch<ProductoGeneral>(`/catalogo/${id}/variantes`, { method: 'POST', body: input }),
  editarVariante: (id: string, varianteId: string, input: { nombre?: string; activo?: boolean }) =>
    apiFetch<ProductoGeneral>(`/catalogo/${id}/variantes/${varianteId}`, { method: 'PATCH', body: input }),
  /** El stock solo cambia con un ajuste (positivo suma, negativo resta): es atómico y nunca queda negativo. */
  ajustarStock: (id: string, varianteId: string, ajuste: number) =>
    apiFetch<ProductoGeneral>(`/catalogo/${id}/variantes/${varianteId}/stock`, { method: 'POST', body: { ajuste } }),
}

export const catalogoKeys = {
  lists: ['catalogo'] as const,
  list: (filtros: CatalogoFiltros) => ['catalogo', filtros] as const,
  details: ['catalogo-producto'] as const,
  detail: (id: string) => ['catalogo-producto', id] as const,
}

export function useCatalogo(filtros: CatalogoFiltros, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: catalogoKeys.list(filtros),
    queryFn: () => catalogoApi.list(filtros),
    placeholderData: keepPreviousData,
    enabled: options.enabled,
  })
}

export function useProductoGeneral(id: string) {
  return useQuery({ queryKey: catalogoKeys.detail(id), queryFn: () => catalogoApi.get(id) })
}

/** Cada escritura devuelve el producto completo: se usa para el detalle y se refrescan los listados. */
function useSyncProducto() {
  const queryClient = useQueryClient()
  return (producto: ProductoGeneral) => {
    queryClient.setQueryData(catalogoKeys.detail(producto._id), producto)
    return queryClient.invalidateQueries({ queryKey: catalogoKeys.lists })
  }
}

export function useCrearProductoGeneral() {
  const sync = useSyncProducto()
  return useMutation({ mutationFn: catalogoApi.create, onSuccess: sync })
}

export function useEditarProductoGeneral(id: string) {
  const sync = useSyncProducto()
  return useMutation({ mutationFn: (input: EditarProductoGeneral) => catalogoApi.update(id, input), onSuccess: sync })
}

export function useAgregarVariante(id: string) {
  const sync = useSyncProducto()
  return useMutation({ mutationFn: (input: { nombre: string; stock: number }) => catalogoApi.agregarVariante(id, input), onSuccess: sync })
}

export function useEditarVariante(id: string) {
  const sync = useSyncProducto()
  return useMutation({
    mutationFn: ({ varianteId, ...input }: { varianteId: string; nombre?: string; activo?: boolean }) => catalogoApi.editarVariante(id, varianteId, input),
    onSuccess: sync,
  })
}

/** Un 409 (sin stock suficiente, tope) significa que el dato cambió: se recarga el producto. */
export function useAjustarStock(id: string) {
  const sync = useSyncProducto()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ varianteId, ajuste }: { varianteId: string; ajuste: number }) => catalogoApi.ajustarStock(id, varianteId, ajuste),
    onSuccess: sync,
    onError: () => void queryClient.invalidateQueries({ queryKey: catalogoKeys.detail(id) }),
  })
}

/** Avance de una subida de varias fotos: cuál va y en qué paso está. */
export interface AvanceFotos {
  actual: number
  total: number
  etapa: 'preparando' | 'subiendo' | 'guardando'
}

/**
 * CU-24: sube las fotos elegidas una por una (hasta completar 8). Cada foto confirmada ya actualiza
 * el producto, así que si una falla las anteriores quedan.
 */
export function useSubirFotos(id: string) {
  const sync = useSyncProducto()
  const [avance, setAvance] = useState<AvanceFotos | null>(null)
  const mutation = useMutation({
    mutationFn: async (files: File[]) => {
      let producto: ProductoGeneral | undefined
      for (const [index, file] of files.entries()) {
        const paso = (etapa: AvanceFotos['etapa']) => setAvance({ actual: index + 1, total: files.length, etapa })
        paso('preparando')
        producto = await subirFoto(id, file, paso)
        void sync(producto)
      }
      return producto
    },
    onSettled: () => setAvance(null),
  })
  return { ...mutation, avance }
}

export function usePortadaFoto(id: string) {
  const sync = useSyncProducto()
  return useMutation({ mutationFn: (fotoId: string) => fotosApi.portada(id, fotoId), onSuccess: sync })
}

export function useQuitarFoto(id: string) {
  const sync = useSyncProducto()
  return useMutation({ mutationFn: (fotoId: string) => fotosApi.quitar(id, fotoId), onSuccess: sync })
}
