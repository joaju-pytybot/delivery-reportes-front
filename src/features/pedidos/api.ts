import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { catalogoKeys } from '@/features/catalogo/api'
import { apiFetch } from '@/lib/api/client'
import { finDiaExclusivoISO, inicioDiaISO } from '@/lib/format'
import type { Paginated } from '@/lib/types'
import type { CreatePedidoPayload, Estado, Pedido, PedidoFiltros, Producto, UpdatePedidoPayload } from './types'

export type Transicion = 'tomar' | 'entregar' | 'cancelar'

/**
 * Body de una transición: al entregar, cómo se cobró (CU-08), pago directo o monto transferido;
 * al cancelar, el motivo (CU-25, obligatorio para los tres roles) y, si el delivery fue y no se lo recibieron, `viajeHecho` (CU-34). Tomar no lleva body.
 */
export type TransicionBody = { pagoDirectoVendedor: boolean } | { montoTransferencia: number } | { motivo: string; viajeHecho?: true }

/**
 * CU-26 (solo ADMIN): pasar el pedido a cualquier estado, con el motivo. `fecha` (YYYY-MM-DD) solo
 * con ENTREGADO: el día de la entrega (sin ella, ahora); en un pedido ya entregado, corrige esa fecha.
 */
export interface CambioEstadoBody {
  estado: Estado
  motivo: string
  fecha?: string
  /** Solo con CANCELADO (CU-34): el delivery hizo el viaje (true) o no (false, para corregir uno marcado). */
  viajeHecho?: boolean
}

/** Traduce los filtros de UI (días calendario) al contrato de la API (ISO con offset, [desde, hasta)). */
export function toListQuery({ desde, hasta, estado, ...rest }: PedidoFiltros) {
  return {
    ...rest,
    // Para la API los tres son INICIADO; los separa si están retenidos o si tienen delivery.
    ...(estado === 'EN_REVISION'
      ? { estado: 'INICIADO' as const, enRevision: true }
      : estado === 'SIN_ASIGNAR' || estado === 'ASIGNADO'
        ? { estado: 'INICIADO' as const, sinAsignar: estado === 'SIN_ASIGNAR' }
        : estado === 'NO_RECIBIDO'
          ? { estado: 'CANCELADO' as const, noRecibido: true }
          : { estado }),
    desde: desde ? inicioDiaISO(desde) : undefined,
    hasta: hasta ? finDiaExclusivoISO(hasta) : undefined,
  }
}

export const pedidosApi = {
  list: (filtros: PedidoFiltros) => apiFetch<Paginated<Pedido>>('/pedidos', { query: toListQuery(filtros) }),
  get: (id: string) => apiFetch<Pedido>(`/pedidos/${id}`),
  create: (payload: CreatePedidoPayload) => apiFetch<Pedido>('/pedidos', { method: 'POST', body: payload }),
  update: (id: string, payload: UpdatePedidoPayload) => apiFetch<Pedido>(`/pedidos/${id}`, { method: 'PATCH', body: payload }),
  // Tomar no lleva body (el backend rechaza campos desconocidos). Cancelar manda { motivo } (CU-25).
  // Entregar manda cómo se cobró (CU-08): todo al vendedor, todo contraentrega o el monto transferido (mixto).
  transicion: (id: string, accion: Transicion, body?: TransicionBody) => apiFetch<Pedido>(`/pedidos/${id}/${accion}`, { method: 'POST', body }),
  /** CU-12: asignar, cambiar o liberar (`null`) el delivery. Solo ADMIN. */
  resumenDeliverys: () => apiFetch<ResumenDeliverys>('/pedidos/resumen-deliverys'),
  /** CU-30: pedidos de un vendedor por estado y cuántos entregados se le pagaron. Solo ADMIN. */
  resumenVendedor: (id: string, { desde, hasta }: RangoFechas) =>
    apiFetch<ResumenVendedor>(`/pedidos/resumen-vendedor/${id}`, {
      query: { desde: desde ? inicioDiaISO(desde) : undefined, hasta: hasta ? finDiaExclusivoISO(hasta) : undefined },
    }),
  /** CU-33: pedidos del mismo cliente con el mismo producto. Solo ADMIN, igual que resolverlos o descartarlos. */
  duplicados: () => apiFetch<Duplicados>('/pedidos/duplicados'),
  resolverDuplicados: (body: ResolverDuplicadosBody) => apiFetch<{ cancelados: number }>('/pedidos/duplicados/resolver', { method: 'POST', body }),
  descartarDuplicados: (ids: string[]) => apiFetch<{ descartados: number }>('/pedidos/duplicados/descartar', { method: 'POST', body: { ids } }),
  /** CU-33: antes de guardar, qué productos ya le pidió ese cliente a otro vendedor. Solo ADMIN. */
  consultarDuplicados: (body: ConsultaDuplicados) => apiFetch<{ productos: string[] }>('/pedidos/duplicados/consultar', { method: 'POST', body }),
  /** CU-33: el pedido retenido sigue su camino, con el delivery de su zona. Solo ADMIN. */
  aprobar: (id: string) => apiFetch<Pedido>(`/pedidos/${id}/aprobar`, { method: 'POST' }),
  rendicion: (body: RendicionBody) => apiFetch<{ actualizados: number }>('/pedidos/rendicion', { method: 'POST', body }),
  /** CU-28: registrar (o deshacer) el pago del envío a los deliverys tercerizados. Solo ADMIN. */
  pagoDelivery: (body: PagoDeliveryBody) => apiFetch<{ actualizados: number }>('/pedidos/pago-delivery', { method: 'POST', body }),
  asignar: (id: string, repartidorId: string | null) => apiFetch<Pedido>(`/pedidos/${id}/asignar`, { method: 'POST', body: { repartidorId } }),
  cambiarEstado: (id: string, body: CambioEstadoBody) => apiFetch<Pedido>(`/pedidos/${id}/estado`, { method: 'POST', body }),
}

/** Días calendario (YYYY-MM-DD), los dos incluidos. */
type RangoFechas = Pick<PedidoFiltros, 'desde' | 'hasta'>

export interface ResumenVendedor {
  vendedor: { _id: string; nombre: string; contacto: string; activo: boolean }
  /** CU-31: lo que se le cobra por cada pedido nuevo. `personalizado`: un admin le puso su propio monto. No viene en APIs anteriores. */
  fulfillment?: { porPedido: number; porDefecto: number; personalizado: boolean }
  /** Según las fechas elegidas (fecha del pedido). */
  pedidos: { creados: number; enCurso: number; entregados: number; cancelados: number; /** CU-34; no están en `cancelados`. */ noRecibidos?: number }
  /**
   * De todos sus entregados, sin importar las fechas. `porRendir`: esperan la rendición del delivery para entrar en
   * Saldos (no viene en APIs anteriores). `sinSaldo`: los que no entran en Saldos (CU-23).
   */
  pagos: { entregados: number; pagados: number; porPagar: number; porRendir?: number; sinSaldo: number; /** CU-34: envíos que todavía debe. */ noRecibidosPorPagar?: number }
}

/** Pedidos que un delivery tiene a su nombre, por estado, según las fechas elegidas (fecha del pedido). */
export interface ConteoRepartidor {
  asignados: number
  tomados: number
  entregados: number
  noRecibidos: number
  cancelados: number
}

/** La API no tiene un resumen por delivery como el del vendedor: se usa el total del listado de cada estado. */
async function contarPorRepartidor(repartidorId: string, rango: RangoFechas): Promise<ConteoRepartidor> {
  const contar = async (filtro: Pick<PedidoFiltros, 'estado' | 'noRecibido'>) => (await pedidosApi.list({ ...rango, repartidorId, ...filtro, limite: 1 })).total
  const [asignados, tomados, entregados, noRecibidos, cancelados] = await Promise.all([
    contar({ estado: 'INICIADO' }),
    contar({ estado: 'TOMADO' }),
    contar({ estado: 'ENTREGADO' }),
    contar({ estado: 'NO_RECIBIDO' }),
    contar({ estado: 'CANCELADO', noRecibido: false }),
  ])
  return { asignados, tomados, entregados, noRecibidos, cancelados }
}

/** Un pedido de la lista de duplicados: solo lo que hace falta para compararlo con los otros. */
export type PedidoDuplicado = Pick<
  Pedido,
  | '_id' | 'numero' | 'estado' | 'vendedorId' | 'vendedorNombre' | 'vendedorContacto' | 'repartidorId' | 'zonaNombre' | 'nombreCliente'
  | 'contactoCliente' | 'ubicacionEntrega' | 'totalVenta' | 'fechaPedido' | 'entregadoAt' | 'createdAt' | 'enRevision'
> & {
  productos: Pick<Producto, 'nombre' | 'cantidad' | 'precioUnitario' | 'catalogoId'>[]
  repartidor: { nombre: string; contacto: string } | null
  /** Los pedidos abiertos que se cancelan si el cliente se queda con este. */
  reemplaza: string[]
}

export interface GrupoDuplicado {
  /** Algún producto se escribió a mano: lo único seguro es que coincide el teléfono. */
  posible: boolean
  mismoVendedor: boolean
  /** Productos del catálogo que se repiten; vacío si todos se escribieron a mano. */
  productos: string[]
  /** Del más viejo al más nuevo. */
  pedidos: PedidoDuplicado[]
}

export interface Duplicados {
  datos: GrupoDuplicado[]
  total: number
}

/** `estado` es el que vio el admin: si el pedido cambió mientras tanto, la API no cancela nada (409). */
export interface ResolverDuplicadosBody {
  conservar: string
  cancelar: { id: string; estado: Estado }[]
}

/** `vendedorId`: a nombre de quién lo carga el admin. `pedidoId`: el que se está editando; solo cuenta lo que agrega el cambio. */
export interface ConsultaDuplicados {
  contactoCliente: string
  catalogoIds: string[]
  vendedorId?: string
  pedidoId?: string
}

/** Carga en curso (Asignado + Tomado) por delivery y por zona (CU-14). */
export interface CargaZona {
  zonaId: string
  zonaNombre: string
  total: number
  asignados: number
  tomados: number
}

export interface CargaDelivery {
  repartidorId: string
  nombre: string
  contacto?: string
  activo: boolean
  total: number
  asignados: number
  tomados: number
  zonas: CargaZona[]
  /** CU-18: entregados cuyo cobro (montoTotal) el delivery todavía no rindió, de cualquier fecha. No viene en APIs anteriores. */
  pendienteRendir?: { pedidos: number; monto: number }
  /** CU-28: cobra por envío. No viene en APIs anteriores. */
  tercerizado?: boolean
  /** CU-28: envíos entregados que falta pagarle. `sinTarifa`: cuántos no suman al monto porque su zona no tiene tarifa. */
  pendientePagar?: { pedidos: number; monto: number; sinTarifa: number }
}

export interface ResumenDeliverys {
  datos: CargaDelivery[]
  sinAsignar: Omit<CargaDelivery, 'repartidorId' | 'nombre' | 'contacto' | 'activo' | 'pendienteRendir' | 'tercerizado' | 'pendientePagar'>
  /** Hasta cuándo suma `pendientePagar`: se reenvía al pagar todo, para no incluir lo entregado después. */
  hasta?: string
}

/**
 * CU-18 (solo ADMIN): marcar como rendidos (o desmarcar) pedidos entregados, elegidos por id o
 * todos los pendientes de un delivery. `fecha` (YYYY-MM-DD) es el día de la rendición; sin ella, hoy.
 */
export type RendicionBody = ({ ids: string[] } | { repartidorId: string }) & { rendido: boolean; fecha?: string }

/**
 * CU-28 (solo ADMIN): marcar como pagado (o desmarcar) el envío de pedidos entregados por tercerizados,
 * elegidos por id o todo lo pendiente de un delivery hasta el `hasta` del resumen que se miró.
 */
export type PagoDeliveryBody = { ids: string[]; pagado: boolean; fecha?: string } | { repartidorId: string; hasta: string; pagado: true }

export const pedidoKeys = {
  lists: ['pedidos'] as const,
  list: (filtros: PedidoFiltros) => ['pedidos', filtros] as const,
  detail: (id: string) => ['pedido', id] as const,
}

export function usePedidos(filtros: PedidoFiltros, options: { refetchInterval?: number; enabled?: boolean } = {}) {
  return useQuery({
    queryKey: pedidoKeys.list(filtros),
    queryFn: () => pedidosApi.list(filtros),
    placeholderData: keepPreviousData,
    refetchInterval: options.refetchInterval,
    enabled: options.enabled,
  })
}

/** CU-14 (solo ADMIN). Comparte el prefijo 'pedidos': se invalida con cada cambio de pedido. */
export function useResumenDeliverys() {
  return useQuery({ queryKey: ['pedidos', 'resumen-deliverys'], queryFn: pedidosApi.resumenDeliverys })
}

/** Todas las páginas: el total del desglose tiene que ser el de todos los pedidos, no el de los primeros 100. */
async function listarEnviosPorPagar() {
  const pedidos: Pedido[] = []
  for (let pagina = 1; ; pagina++) {
    const { datos, total } = await pedidosApi.list({ envioPagado: false, pagina, limite: 100 })
    pedidos.push(...datos)
    if (datos.length === 0 || pedidos.length >= total) return pedidos
  }
}

/** CU-28 (solo ADMIN): los envíos de tercerizados sin pagar, de todos los deliverys. */
export function useEnviosPorPagar() {
  return useQuery({ queryKey: ['pedidos', 'envios-por-pagar'], queryFn: listarEnviosPorPagar })
}

/** CU-30 (solo ADMIN). También se refresca con cada cambio de pedido o de pago. */
export function useResumenVendedor(id: string, rango: RangoFechas) {
  return useQuery({
    queryKey: ['pedidos', 'resumen-vendedor', id, rango],
    queryFn: () => pedidosApi.resumenVendedor(id, rango),
    // Al cambiar las fechas quedan los números anteriores; los de otro vendedor, no.
    placeholderData: (previo) => (previo?.vendedor._id === id ? previo : undefined),
  })
}

/** Solo ADMIN. Como el del vendedor, se refresca con cada cambio de pedido. */
export function useConteoRepartidor(id: string, rango: RangoFechas) {
  return useQuery({
    queryKey: ['pedidos', 'conteo-repartidor', id, rango],
    queryFn: () => contarPorRepartidor(id, rango),
    // Al cambiar las fechas quedan los números anteriores; los de otro delivery, no.
    placeholderData: (previo, anterior) => (anterior?.queryKey[2] === id ? previo : undefined),
  })
}

export function usePedido(id: string) {
  return useQuery({ queryKey: pedidoKeys.detail(id), queryFn: () => pedidosApi.get(id) })
}

/**
 * Crear, editar y cancelar mueven el stock del catálogo general (CU-22): se refresca lo que se
 * esté mostrando de él. En un 409 de stock también, porque alguien vendió esas unidades.
 */
function useRefrescarCatalogo() {
  const queryClient = useQueryClient()
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: catalogoKeys.lists }),
      queryClient.invalidateQueries({ queryKey: catalogoKeys.details }),
    ])
}

/**
 * Desde CU-26 el admin puede cambiar un pedido entregado, y eso deshace su rendición o su liquidación:
 * cualquier cambio de pedido, y cada rendición, refresca también el reporte de saldos. Es la clave `saldosKeys.all`,
 * escrita acá para no importar saldos (que ya importa pedidos).
 */
const SALDOS = ['saldos'] as const

function useSyncPedido() {
  const queryClient = useQueryClient()
  const refrescarCatalogo = useRefrescarCatalogo()
  return (pedido: Pedido) => {
    queryClient.setQueryData(pedidoKeys.detail(pedido._id), pedido)
    if (pedido.productos.some((producto) => producto.catalogoId)) void refrescarCatalogo()
    void queryClient.invalidateQueries({ queryKey: SALDOS })
    return queryClient.invalidateQueries({ queryKey: pedidoKeys.lists })
  }
}

export function useCrearPedido() {
  const sync = useSyncPedido()
  const refrescarCatalogo = useRefrescarCatalogo()
  return useMutation({ mutationFn: pedidosApi.create, onSuccess: sync, onError: () => void refrescarCatalogo() })
}

export function useActualizarPedido(id: string) {
  const sync = useSyncPedido()
  const refrescarCatalogo = useRefrescarCatalogo()
  return useMutation({
    mutationFn: (payload: UpdatePedidoPayload) => pedidosApi.update(id, payload),
    // Al editar se puede haber quitado la última línea del catálogo: se refresca siempre que se tocaron productos.
    onSuccess: (pedido, payload) => {
      if (payload.productos) void refrescarCatalogo()
      return sync(pedido)
    },
    onError: () => void refrescarCatalogo(),
  })
}

/** CU-12: el 409 significa que el pedido cambió (entregado, cancelado o reasignado en paralelo). */
export function useAsignarPedido() {
  const sync = useSyncPedido()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, repartidorId }: { id: string; repartidorId: string | null }) => pedidosApi.asignar(id, repartidorId),
    onSuccess: sync,
    onError: (_error, { id }) => {
      void queryClient.invalidateQueries({ queryKey: pedidoKeys.lists })
      void queryClient.invalidateQueries({ queryKey: pedidoKeys.detail(id) })
    },
  })
}

/**
 * CU-26: el admin pasa el pedido a otro estado. Mueve stock (cancelar lo devuelve, reactivar lo
 * vuelve a tomar), así que en un error también se refresca el catálogo: un 409 puede ser falta de stock.
 */
export function useCambiarEstado() {
  const sync = useSyncPedido()
  const refrescarCatalogo = useRefrescarCatalogo()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: CambioEstadoBody }) => pedidosApi.cambiarEstado(id, body),
    onSuccess: sync,
    onError: (_error, { id }) => {
      void refrescarCatalogo()
      void queryClient.invalidateQueries({ queryKey: pedidoKeys.lists })
      void queryClient.invalidateQueries({ queryKey: pedidoKeys.detail(id) })
    },
  })
}

/** CU-18. Cambia muchos pedidos a la vez: refresca listados, resumen de deliverys y detalles abiertos. */
export function useRendicion() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: pedidosApi.rendicion,
    // Lo que rinde el delivery es lo que entra en el saldo de los vendedores (CU-23).
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: pedidoKeys.lists }),
        queryClient.invalidateQueries({ queryKey: ['pedido'] }),
        queryClient.invalidateQueries({ queryKey: SALDOS }),
      ]),
  })
}

/** CU-33. Comparte el prefijo 'pedidos': se actualiza con cada cambio de pedido. */
export function useDuplicados() {
  return useQuery({ queryKey: ['pedidos', 'duplicados'], queryFn: pedidosApi.duplicados })
}

/** Al terminar, también con error: un 409 significa que los pedidos cambiaron y la lista quedó vieja. */
export function useResolverDuplicados() {
  const queryClient = useQueryClient()
  const refrescarCatalogo = useRefrescarCatalogo()
  return useMutation({
    mutationFn: pedidosApi.resolverDuplicados,
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: pedidoKeys.lists }),
        queryClient.invalidateQueries({ queryKey: ['pedido'] }),
        refrescarCatalogo(),
      ]),
  })
}

export function useDescartarDuplicados() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: pedidosApi.descartarDuplicados,
    onSettled: () => queryClient.invalidateQueries({ queryKey: pedidoKeys.lists }),
  })
}

/** Es solo un aviso: si falla no se reintenta ni se muestra nada, y la API decide igual al guardar. */
export function useConsultaDuplicados(consulta: ConsultaDuplicados | null) {
  return useQuery({
    queryKey: ['consulta-duplicados', consulta],
    queryFn: () => pedidosApi.consultarDuplicados(consulta!),
    enabled: consulta !== null,
    retry: false,
    gcTime: 0,
  })
}

/** El 409 significa que otro admin ya lo resolvió. */
export function useAprobarPedido() {
  const sync = useSyncPedido()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: pedidosApi.aprobar,
    onSuccess: sync,
    onError: (_error, id) => {
      void queryClient.invalidateQueries({ queryKey: pedidoKeys.lists })
      void queryClient.invalidateQueries({ queryKey: pedidoKeys.detail(id) })
    },
  })
}

/** CU-28. Como la rendición, cambia muchos pedidos a la vez. */
export function usePagoDelivery() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: pedidosApi.pagoDelivery,
    onSettled: () => Promise.all([queryClient.invalidateQueries({ queryKey: pedidoKeys.lists }), queryClient.invalidateQueries({ queryKey: ['pedido'] })]),
  })
}

export function useTransicionPedido() {
  const sync = useSyncPedido()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, accion, body }: { id: string; accion: Transicion; body?: TransicionBody }) => pedidosApi.transicion(id, accion, body),
    onSuccess: sync,
    // Un 409 significa que el pedido cambió: refrescar para mostrar el estado real.
    onError: (_error, { id }) => {
      void queryClient.invalidateQueries({ queryKey: pedidoKeys.lists })
      void queryClient.invalidateQueries({ queryKey: pedidoKeys.detail(id) })
    },
  })
}
