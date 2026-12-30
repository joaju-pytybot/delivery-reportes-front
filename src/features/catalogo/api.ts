import { useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiFetch } from '@/lib/api/client'
import type { Paginated } from '@/lib/types'
import { fotosApi, subirFoto } from './fotos'
import type {
  CatalogoFiltros,
  CompraInput,
  CrearProductoGeneral,
  EditarProductoGeneral,
  MotivoBaja,
  Movimiento,
  ProductoGeneral,
  Rentabilidad,
} from './types'

export const MOVIMIENTOS_POR_PAGINA = 10

export interface Proveedor {
  _id: string
  nombre: string
}

/** `costoUnitario`: lo que costó cada unidad del stock inicial. */
interface NuevaVariante {
  nombre: string
  stock: number
  costoUnitario?: number
}

interface BajaInput {
  unidades: number
  motivo: MotivoBaja
  nota?: string
}

export const catalogoApi = {
  list: (filtros: CatalogoFiltros) => apiFetch<Paginated<ProductoGeneral>>('/catalogo', { query: { ...filtros } }),
  proveedores: () => apiFetch<{ datos: Proveedor[] }>('/catalogo/proveedores'),
  get: (id: string) => apiFetch<ProductoGeneral>(`/catalogo/${id}`),
  create: (input: CrearProductoGeneral) => apiFetch<ProductoGeneral>('/catalogo', { method: 'POST', body: input }),
  update: (id: string, input: EditarProductoGeneral) => apiFetch<ProductoGeneral>(`/catalogo/${id}`, { method: 'PATCH', body: input }),
  agregarVariante: (id: string, input: NuevaVariante) =>
    apiFetch<ProductoGeneral>(`/catalogo/${id}/variantes`, { method: 'POST', body: input }),
  editarVariante: (id: string, varianteId: string, input: { nombre?: string; activo?: boolean }) =>
    apiFetch<ProductoGeneral>(`/catalogo/${id}/variantes/${varianteId}`, { method: 'PATCH', body: input }),
  /** El stock solo cambia comprando o restando (CU-20, CU-27): es atómico y nunca queda negativo. */
  comprar: (id: string, varianteId: string, input: CompraInput) =>
    apiFetch<ProductoGeneral>(`/catalogo/${id}/variantes/${varianteId}/compras`, { method: 'POST', body: input }),
  restar: (id: string, varianteId: string, input: BajaInput) =>
    apiFetch<ProductoGeneral>(`/catalogo/${id}/variantes/${varianteId}/bajas`, { method: 'POST', body: input }),
  inversionInicial: (id: string, input: CompraInput) =>
    apiFetch<ProductoGeneral>(`/catalogo/${id}/inversion-inicial`, { method: 'POST', body: input }),
  corregirCompra: (id: string, movimientoId: string, input: { costoUnitario?: number; unidades?: number }) =>
    apiFetch<ProductoGeneral>(`/catalogo/${id}/movimientos/${movimientoId}`, { method: 'PATCH', body: input }),
  movimientos: (id: string, pagina: number) =>
    apiFetch<Paginated<Movimiento>>(`/catalogo/${id}/movimientos`, { query: { pagina, limite: MOVIMIENTOS_POR_PAGINA } }),
  rentabilidad: (id: string) => apiFetch<Rentabilidad>(`/catalogo/${id}/rentabilidad`),
}

export const catalogoKeys = {
  lists: ['catalogo'] as const,
  list: (filtros: CatalogoFiltros) => ['catalogo', filtros] as const,
  // Cuelga de los listados: un producto nuevo puede sumar un proveedor.
  proveedores: ['catalogo', 'proveedores'] as const,
  details: ['catalogo-producto'] as const,
  detail: (id: string) => ['catalogo-producto', id] as const,
  // Cuelgan del detalle: los cambios de pedidos, que refrescan `details`, también los refrescan.
  rentabilidad: (id: string) => ['catalogo-producto', id, 'rentabilidad'] as const,
  movimientos: (id: string) => ['catalogo-producto', id, 'movimientos'] as const,
}

export function useCatalogo(filtros: CatalogoFiltros, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: catalogoKeys.list(filtros),
    queryFn: () => catalogoApi.list(filtros),
    placeholderData: keepPreviousData,
    enabled: options.enabled,
  })
}

/** Quiénes cargaron productos que el usuario puede ver, para el filtro. */
export function useProveedores() {
  return useQuery({ queryKey: catalogoKeys.proveedores, queryFn: catalogoApi.proveedores, select: ({ datos }) => datos })
}

export function useProductoGeneral(id: string) {
  return useQuery({ queryKey: catalogoKeys.detail(id), queryFn: () => catalogoApi.get(id) })
}

/** Cada escritura devuelve el producto completo: se usa para el detalle y se refrescan los listados. */
function useSyncProducto() {
  const queryClient = useQueryClient()
  return (producto: ProductoGeneral) => {
    queryClient.setQueryData(catalogoKeys.detail(producto._id), producto)
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: catalogoKeys.lists }),
      queryClient.invalidateQueries({ queryKey: catalogoKeys.rentabilidad(producto._id) }),
      queryClient.invalidateQueries({ queryKey: catalogoKeys.movimientos(producto._id) }),
    ])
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
  return useMutation({ mutationFn: (input: NuevaVariante) => catalogoApi.agregarVariante(id, input), onSuccess: sync })
}

export function useEditarVariante(id: string) {
  const sync = useSyncProducto()
  return useMutation({
    mutationFn: ({ varianteId, ...input }: { varianteId: string; nombre?: string; activo?: boolean }) => catalogoApi.editarVariante(id, varianteId, input),
    onSuccess: sync,
  })
}

/** CU-27 (ADMIN o el proveedor dueño). */
export function useRentabilidad(id: string, enabled = true) {
  return useQuery({ queryKey: catalogoKeys.rentabilidad(id), queryFn: () => catalogoApi.rentabilidad(id), enabled })
}

export function useMovimientos(id: string, pagina: number) {
  return useQuery({
    queryKey: [...catalogoKeys.movimientos(id), pagina],
    queryFn: () => catalogoApi.movimientos(id, pagina),
    placeholderData: keepPreviousData,
  })
}

/** Un error (sin stock suficiente, ya cargado por otro admin) suele ser que el dato cambió: se recarga. */
function useMovimiento<Input>(id: string, mutationFn: (input: Input) => Promise<ProductoGeneral>) {
  const sync = useSyncProducto()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn,
    onSuccess: sync,
    onError: () => void queryClient.invalidateQueries({ queryKey: catalogoKeys.detail(id) }),
  })
}

export const useComprar = (id: string, varianteId: string) => useMovimiento(id, (input: CompraInput) => catalogoApi.comprar(id, varianteId, input))

export const useRestarStock = (id: string, varianteId: string) => useMovimiento(id, (input: BajaInput) => catalogoApi.restar(id, varianteId, input))

export const useInversionInicial = (id: string) => useMovimiento(id, (input: CompraInput) => catalogoApi.inversionInicial(id, input))

export const useCorregirCompra = (id: string, movimientoId: string) =>
  useMovimiento(id, (input: { costoUnitario?: number; unidades?: number }) => catalogoApi.corregirCompra(id, movimientoId, input))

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
        producto = await subirFoto(id, file, { onEtapa: paso })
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

/**
 * Foto propia de una variante. Se suelen cargar varias seguidas sin esperar: las respuestas pueden
 * llegar desordenadas, así que además se vuelve a pedir el producto.
 */
function useFotoVariante<Input>(id: string, mutationFn: (input: Input) => Promise<ProductoGeneral>) {
  const sync = useSyncProducto()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn,
    onSuccess: async (producto) => {
      await sync(producto)
      await queryClient.invalidateQueries({ queryKey: catalogoKeys.detail(id), exact: true })
    },
  })
}

export const useSubirFotoVariante = (id: string, varianteId: string) => useFotoVariante(id, (file: File) => subirFoto(id, file, { varianteId }))

export const useQuitarFotoVariante = (id: string, varianteId: string) => useFotoVariante<void>(id, () => fotosApi.quitarDeVariante(id, varianteId))

export function useQuitarFoto(id: string) {
  const sync = useSyncProducto()
  return useMutation({ mutationFn: (fotoId: string) => fotosApi.quitar(id, fotoId), onSuccess: sync })
}
