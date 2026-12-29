import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useEffectEvent, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useSearchParams } from 'react-router'
import { z } from 'zod'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Badge, Card, EmptyState, ErrorState, PageHeader } from '@/components/ui/Card'
import { Dialog } from '@/components/ui/Dialog'
import { Checkbox, Field, FormError, Input, Select } from '@/components/ui/Field'
import { Icon } from '@/components/ui/Icon'
import { Pagination } from '@/components/ui/Pagination'
import { PageLoader } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/useToast'
import { useUsuario } from '@/features/auth/useAuth'
import { useDecidirCuenta, useGuardarUsuario, useUsuarios, type DecisionCuenta, type UsuarioFiltros, type UsuarioInput } from '@/features/usuarios/api'
import { esProveedor, ROLES, rolLabels, type Rol, type Usuario } from '@/features/usuarios/types'
import { getErrorMessage } from '@/lib/api/client'
import { applyApiErrors } from '@/lib/api/errors'
import { formatFecha } from '@/lib/format'
import { useDebounced } from '@/lib/useDebounced'

const rolBadge: Record<Rol, string> = {
  ADMIN: 'bg-azul text-white',
  VENDEDOR: 'bg-celeste-50 text-azul ring-1 ring-inset ring-celeste',
  REPARTIDOR: 'bg-cafe-50 text-cafe ring-1 ring-inset ring-cafe/25',
}

/** Máximo que acepta la API en `q`. */
const BUSQUEDA_MAXIMA = 100

/** Opciones de "Estado". Una cuenta sin aceptar no cuenta como inactiva: nunca llegó a entrar. */
const estados: Record<string, { label: string; filtro: UsuarioFiltros }> = {
  activos: { label: 'Activos', filtro: { activo: true } },
  inactivos: { label: 'Inactivos', filtro: { activo: false, estadoCuenta: 'ACEPTADA' } },
  pendientes: { label: 'Pendientes', filtro: { estadoCuenta: 'PENDIENTE' } },
  rechazados: { label: 'Rechazados', filtro: { estadoCuenta: 'RECHAZADA' } },
}

/** Gestión de usuarios (solo ADMIN). Los filtros van en la URL: el aviso de cuentas pendientes enlaza acá. */
export function UsuariosPage() {
  const yo = useUsuario()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const rol = ROLES.find((value) => value === params.get('rol'))
  const estado = Object.keys(estados).find((value) => value === params.get('estado'))
  const q = (params.get('q') ?? '').trim().slice(0, BUSQUEDA_MAXIMA)
  const pagina = Math.max(1, Math.trunc(Number(params.get('pagina'))) || 1)
  const [editando, setEditando] = useState<Usuario | 'nuevo' | null>(null)
  const guardar = useGuardarUsuario()
  const decidir = useDecidirCuenta()
  const query = useUsuarios({ rol, ...(estado ? estados[estado].filtro : {}), q: q || undefined, pagina, limite: 20 })

  /** Cambiar un filtro vuelve a la primera página. */
  function filtrar(clave: 'q' | 'rol' | 'estado' | 'pagina', valor: string) {
    setParams(
      (actuales) => {
        const nuevos = new URLSearchParams(actuales)
        nuevos.delete('pagina')
        if (valor) nuevos.set(clave, valor)
        else nuevos.delete(clave)
        return nuevos
      },
      { replace: true },
    )
  }

  function decidirCuenta(usuario: Usuario, decision: DecisionCuenta) {
    decidir.mutate(
      { id: usuario._id, decision },
      {
        onSuccess: () => toast.success(decision === 'aceptar' ? `${usuario.nombre} ya puede ingresar.` : `Rechazaste la cuenta de ${usuario.nombre}.`),
        onError: (error) => toast.error(getErrorMessage(error)),
      },
    )
  }

  function toggleActivo(usuario: Usuario) {
    guardar.mutate(
      { id: usuario._id, input: { activo: !usuario.activo } },
      {
        onSuccess: () => toast.success(usuario.activo ? `${usuario.nombre} ya no puede ingresar.` : `${usuario.nombre} fue reactivado.`),
        onError: (error) => toast.error(getErrorMessage(error)),
      },
    )
  }

  return (
    <>
      <PageHeader
        title="Usuarios"
        description="Vendedores, deliverys y administradores. Desactivar a alguien le corta el acceso al instante."
        actions={
          <Button onClick={() => setEditando('nuevo')}>
            <Icon name="plus" className="size-4" /> Nuevo usuario
          </Button>
        }
      />

      <div className="mb-4 grid max-w-3xl grid-cols-2 gap-3 sm:grid-cols-4">
        <Buscador valor={q} onBuscar={(texto) => {
          if (texto !== q) filtrar('q', texto)
        }} />
        <Field label="Rol">
          {(a11y) => (
            <Select
              {...a11y}
              value={rol ?? ''}
              onChange={(event) => filtrar('rol', event.target.value)}
            >
              <option value="">Todos</option>
              {ROLES.map((value) => (
                <option key={value} value={value}>
                  {rolLabels[value]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Estado">
          {(a11y) => (
            <Select
              {...a11y}
              value={estado ?? ''}
              onChange={(event) => filtrar('estado', event.target.value)}
            >
              <option value="">Todos</option>
              {Object.entries(estados).map(([value, { label }]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>

      {query.isPending ? (
        <PageLoader />
      ) : query.isError ? (
        <ErrorState message={getErrorMessage(query.error)} onRetry={() => query.refetch()} />
      ) : query.data.total === 0 ? (
        <EmptyState title={q ? `No hay usuarios con “${q}” en el nombre${rol || estado ? ' y esos filtros' : ''}` : estado === 'pendientes' ? 'No hay cuentas esperando aprobación' : 'No hay usuarios con esos filtros'} />
      ) : (
        <>
          <Card className="divide-y divide-linea">
            {query.data.datos.map((usuario) => {
              const soyYo = usuario._id === yo._id
              const cuenta = usuario.estadoCuenta ?? 'ACEPTADA'
              const decidiendo = decidir.isPending && decidir.variables.id === usuario._id ? decidir.variables.decision : null
              return (
                <div key={usuario._id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-crema font-bold text-cafe" aria-hidden="true">
                      {usuario.nombre.trim().charAt(0).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-semibold">
                        {usuario.nombre} {soyYo && <span className="text-xs font-normal text-gris">(vos)</span>}
                      </p>
                      <p className="truncate text-xs text-gris">
                        {usuario.correo}
                        {usuario.contacto && ` · ${usuario.contacto}`} · desde {formatFecha(usuario.createdAt)}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge className={rolBadge[usuario.rol]}>{rolLabels[usuario.rol]}</Badge>
                    {esProveedor(usuario) && <Badge className="bg-naranja-50 text-naranja-700">Proveedor</Badge>}
                    {cuenta === 'PENDIENTE' && <Badge className="bg-naranja-50 text-naranja-700">Esperando aprobación</Badge>}
                    {cuenta === 'RECHAZADA' && <Badge className="bg-peligro-50 text-peligro">Rechazado</Badge>}
                    {cuenta === 'ACEPTADA' && !usuario.activo && <Badge className="bg-apagado-50 text-apagado">Inactivo</Badge>}
                    {usuario.rol !== 'ADMIN' && cuenta === 'ACEPTADA' && (
                      <ButtonLink size="sm" variant="secondary" to={usuario.rol === 'REPARTIDOR' ? `/admin/usuarios/deliverys/${usuario._id}` : `/admin/usuarios/${usuario._id}`}>
                        Ver detalle<span className="sr-only"> de {usuario.nombre}</span>
                      </ButtonLink>
                    )}
                    <Button size="sm" variant="secondary" onClick={() => setEditando(usuario)}>
                      Editar
                    </Button>
                    {cuenta !== 'ACEPTADA' && (
                      <Button size="sm" onClick={() => decidirCuenta(usuario, 'aceptar')} loading={decidiendo === 'aceptar'} disabled={decidiendo !== null}>
                        Aceptar
                      </Button>
                    )}
                    {cuenta === 'PENDIENTE' && (
                      <Button size="sm" variant="danger" onClick={() => decidirCuenta(usuario, 'rechazar')} loading={decidiendo === 'rechazar'} disabled={decidiendo !== null}>
                        Rechazar
                      </Button>
                    )}
                    {!soyYo && cuenta === 'ACEPTADA' && (
                      <Button size="sm" variant={usuario.activo ? 'danger' : 'ghost'} onClick={() => toggleActivo(usuario)} loading={guardar.isPending && guardar.variables?.id === usuario._id}>
                        {usuario.activo ? 'Desactivar' : 'Activar'}
                      </Button>
                    )}
                  </div>
                </div>
              )
            })}
          </Card>
          <Pagination pagina={query.data.pagina} limite={query.data.limite} total={query.data.total} onChange={(nueva) => filtrar('pagina', String(nueva))} />
        </>
      )}

      {editando && <UsuarioFormDialog usuario={editando === 'nuevo' ? null : editando} soyYo={editando !== 'nuevo' && editando._id === yo._id} onClose={() => setEditando(null)} />}
    </>
  )
}

/** Busca al dejar de escribir. El texto es propio (la URL cambia después) y sigue a `valor` si cambia desde afuera. */
function Buscador({ valor, onBuscar }: { valor: string; onBuscar: (texto: string) => void }) {
  const [texto, setTexto] = useState(valor)
  const [aplicado, setAplicado] = useState(valor)
  const listo = useDebounced(texto.trim())
  if (valor !== aplicado) {
    setAplicado(valor)
    if (valor !== listo) setTexto(valor)
  }
  const buscar = useEffectEvent(onBuscar)
  useEffect(() => {
    buscar(listo)
  }, [listo])

  return (
    <Field label="Buscar" className="col-span-2">
      {(a11y) => <Input {...a11y} type="search" placeholder="Nombre del usuario" maxLength={BUSQUEDA_MAXIMA} value={texto} onChange={(event) => setTexto(event.target.value)} />}
    </Field>
  )
}

function crearSchema(esNuevo: boolean) {
  return z.object({
    nombre: z.string().trim().min(1, 'Ingresá un nombre').max(150, 'Máximo 150 caracteres'),
    correo: z.string().trim().min(1, 'Ingresá un correo').max(254).pipe(z.email('Correo inválido')),
    contacto: z.string().trim().max(150, 'Máximo 150 caracteres'),
    rol: z.enum(ROLES),
    activo: z.boolean(),
    puedeCargarProductos: z.boolean(),
    // Sin reglas en el front (las aplica el backend). En edición, vacío = no cambiar la contraseña.
    password: esNuevo ? z.string().min(1, 'Ingresá una contraseña') : z.string(),
  })
}
type Values = z.infer<ReturnType<typeof crearSchema>>

function UsuarioFormDialog({ usuario, soyYo, onClose }: { usuario: Usuario | null; soyYo: boolean; onClose: () => void }) {
  const toast = useToast()
  const guardar = useGuardarUsuario()
  const [formError, setFormError] = useState<string | null>(null)
  const schema = crearSchema(!usuario)
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting, dirtyFields },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: usuario
      ? { nombre: usuario.nombre, correo: usuario.correo, contacto: usuario.contacto ?? '', rol: usuario.rol, activo: usuario.activo, puedeCargarProductos: usuario.puedeCargarProductos ?? false, password: '' }
      : { nombre: '', correo: '', contacto: '', rol: 'VENDEDOR', activo: true, puedeCargarProductos: false, password: '' },
  })
  const esVendedor = useWatch({ control, name: 'rol' }) === 'VENDEDOR'

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null)
    let input: Partial<UsuarioInput>
    if (usuario) {
      input = {}
      if (dirtyFields.nombre) input.nombre = values.nombre
      if (dirtyFields.correo) input.correo = values.correo
      // `contacto` exige al menos 1 carácter: vacío no se puede enviar.
      if (dirtyFields.contacto && values.contacto) input.contacto = values.contacto
      if (dirtyFields.rol) input.rol = values.rol
      if (dirtyFields.activo) input.activo = values.activo
      if (dirtyFields.puedeCargarProductos && values.rol === 'VENDEDOR') input.puedeCargarProductos = values.puedeCargarProductos
      if (values.password) input.password = values.password
      if (Object.keys(input).length === 0) return onClose()
    } else {
      const { contacto, puedeCargarProductos, ...rest } = values
      input = { ...rest, ...(contacto ? { contacto } : {}), ...(rest.rol === 'VENDEDOR' && puedeCargarProductos ? { puedeCargarProductos } : {}) }
    }
    try {
      await guardar.mutateAsync({ id: usuario?._id, input })
      toast.success(usuario ? 'Usuario actualizado.' : 'Usuario creado.')
      onClose()
    } catch (error) {
      setFormError(
        applyApiErrors(error, setError, Object.keys(schema.shape)),
      )
    }
  })

  return (
    <Dialog
      open
      onClose={onClose}
      title={usuario ? 'Editar usuario' : 'Nuevo usuario'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancelar
          </Button>
          <Button type="submit" form="usuario-form" loading={isSubmitting}>
            {usuario ? 'Guardar' : 'Crear usuario'}
          </Button>
        </>
      }
    >
      <form id="usuario-form" onSubmit={onSubmit} noValidate className="space-y-4">
        <FormError message={formError} />
        <Field label="Nombre" error={errors.nombre?.message}>
          {(a11y) => <Input {...a11y} {...register('nombre')} />}
        </Field>
        <Field label="Correo" error={errors.correo?.message}>
          {(a11y) => <Input {...a11y} type="email" autoComplete="off" {...register('correo')} />}
        </Field>
        <Field label="Contacto" optional error={errors.contacto?.message}>
          {(a11y) => <Input {...a11y} type="tel" {...register('contacto')} />}
        </Field>
        {soyYo ? (
          <p className="rounded-xl bg-celeste-50 px-3 py-2.5 text-sm text-azul-900">
            Sos {rolLabels[usuario?.rol ?? 'ADMIN'].toLowerCase()}. No podés cambiar tu propio rol ni desactivarte.
          </p>
        ) : (
        <Field label="Rol" error={errors.rol?.message}>
          {(a11y) => (
            <Select {...a11y} {...register('rol')}>
              {ROLES.map((value) => (
                <option key={value} value={value}>
                  {rolLabels[value]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        )}
        {esVendedor && (
          <Checkbox
            className="items-start rounded-xl border border-linea p-3 has-checked:border-azul has-checked:bg-celeste-50"
            label={
              <>
                <span className="block font-semibold">Puede cargar productos (proveedor)</span>
                <span className="block text-xs text-gris">Suma sus productos al catálogo. Salen a la venta cuando un administrador les pone el precio a vendedores.</span>
              </>
            }
            {...register('puedeCargarProductos')}
          />
        )}
        <Field
          label={usuario ? 'Nueva contraseña' : 'Contraseña'}
          optional={Boolean(usuario)}
          hint={usuario ? 'Dejala vacía para no cambiarla.' : 'Compartila con la persona por un canal seguro.'}
          error={errors.password?.message}
        >
          {(a11y) => <Input {...a11y} type="password" autoComplete="new-password" {...register('password')} />}
        </Field>
        {/* Una cuenta sin aceptar se habilita con "Aceptar", no desde acá. */}
        {!soyYo && (usuario?.estadoCuenta ?? 'ACEPTADA') === 'ACEPTADA' && <Checkbox label="Activo (puede iniciar sesión)" {...register('activo')} />}
      </form>
    </Dialog>
  )
}
