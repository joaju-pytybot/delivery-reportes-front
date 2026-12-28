import { NavLink, Outlet, ScrollRestoration } from 'react-router'
import { cn } from '@/components/ui/cn'
import { Icon, type IconName } from '@/components/ui/Icon'
import { useUsuario, useAuth } from '@/features/auth/useAuth'
import { AvisoCuentasPendientes } from '@/features/usuarios/AvisoCuentasPendientes'
import { esProveedor, rolLabels, type Rol } from '@/features/usuarios/types'
import { Brand } from './Brand'

interface NavItem {
  to: string
  label: string
  /** En la barra del celular, si el nombre completo no entra en una línea. */
  labelCelular?: string
  icon: IconName
  end?: boolean
  /** No entra en la barra de abajo del celular: ahí se llega desde otra pantalla. */
  soloEscritorio?: boolean
  /** Solo para vendedores que también cargan productos (CU-32). */
  soloProveedor?: boolean
}

const navPorRol: Record<Rol, NavItem[]> = {
  VENDEDOR: [
    { to: '/pedidos', label: 'Mis pedidos', icon: 'box', end: true },
    { to: '/pedidos/nuevo', label: 'Nuevo', icon: 'plus' },
    { to: '/catalogo', label: 'Catálogo', icon: 'store' },
    { to: '/mis-productos', label: 'Mis productos', labelCelular: 'Productos', icon: 'tag', soloProveedor: true },
    { to: '/saldo', label: 'Mi saldo', icon: 'wallet' },
    { to: '/reportes', label: 'Reportes', icon: 'file' },
    // Última: en una tablet no entran todas, y a esta también se llega con el botón de Mis pedidos (en el celular, solo así).
    { to: '/estadisticas', label: 'Estadísticas', icon: 'chart', soloEscritorio: true },
  ],
  REPARTIDOR: [
    { to: '/entregas', label: 'Entregas', icon: 'truck' },
    { to: '/reportes', label: 'Reportes', icon: 'file' },
  ],
  ADMIN: [
    { to: '/admin/pedidos', label: 'Pedidos', icon: 'box' },
    { to: '/admin/deliverys', label: 'Deliverys', icon: 'truck' },
    { to: '/admin/saldos', label: 'Saldos', icon: 'wallet' },
    { to: '/admin/zonas', label: 'Zonas', icon: 'map' },
    { to: '/admin/catalogo', label: 'Catálogo', icon: 'store' },
    { to: '/admin/usuarios', label: 'Usuarios', icon: 'users' },
    // En el celular se entra desde el botón de Pedidos.
    { to: '/admin/estadisticas', label: 'Estadísticas', icon: 'chart', soloEscritorio: true },
    { to: '/reportes', label: 'Reportes', icon: 'file' },
  ],
}

export function AppLayout() {
  const usuario = useUsuario()
  const { logout } = useAuth()
  const items = navPorRol[usuario.rol].filter((item) => !item.soloProveedor || esProveedor(usuario))
  const itemsCelular = items.filter((item) => !item.soloEscritorio)

  return (
    <div className="min-h-dvh">
      <a href="#contenido" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-white focus:px-3 focus:py-2">
        Saltar al contenido
      </a>
      <header className="sticky top-0 z-30 border-b border-linea bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 xl:gap-6">
          <Brand />
          {/* Con muchas secciones (admin) el menú se desplaza dentro de sí mismo en vez de ensanchar la página. */}
          <nav aria-label="Principal" className="hidden min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none] md:flex">
            {items.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-10 shrink-0 items-center gap-2 rounded-xl px-2.5 text-sm font-semibold whitespace-nowrap transition-colors xl:px-3',
                    isActive ? 'bg-naranja-50 text-naranja-700' : 'text-gris hover:text-naranja-700',
                  )
                }
              >
                {/* Con las 8 secciones del admin, los íconos dejarían las últimas fuera de la vista. */}
                {items.length <= 7 && <Icon name={item.icon} className="hidden size-4 xl:block" />}
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex shrink-0 items-center gap-3">
            {/* Por debajo de xl el nombre cede lugar al menú: queda la inicial (con su nombre accesible). */}
            <div className="hidden max-w-48 text-right leading-tight xl:block">
              <p className="truncate text-sm font-semibold text-tinta">{usuario.nombre}</p>
              <p className="text-xs text-gris">{rolLabels[usuario.rol]}</p>
            </div>
            <span
              title={usuario.nombre}
              className="grid size-9 place-items-center rounded-full bg-celeste text-sm font-bold text-azul-900 xl:hidden"
              aria-label={`${usuario.nombre}, ${rolLabels[usuario.rol]}`}
            >
              {usuario.nombre.trim().charAt(0).toUpperCase()}
            </span>
            <button
              type="button"
              onClick={logout}
              aria-label="Cerrar sesión"
              className="flex min-h-10 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-gris transition-colors hover:bg-crema hover:text-cafe"
            >
              <Icon name="logout" className="size-4" />
              <span className="hidden xl:inline">Salir</span>
            </button>
          </div>
        </div>
      </header>

      {/* Cada página nueva arranca arriba (y "volver" recupera el scroll anterior). */}
      <ScrollRestoration />
      <main id="contenido" className="mx-auto max-w-6xl px-4 pt-6 pb-28 md:pb-12">
        {usuario.rol === 'ADMIN' && <AvisoCuentasPendientes />}
        <Outlet />
      </main>

      <nav aria-label="Principal" className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-linea bg-white/95 backdrop-blur md:hidden">
        <ul className="mx-auto flex max-w-md">
          {itemsCelular.map((item) => (
            <li key={item.to} className="min-w-0 flex-1">
              <NavLink
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-16 flex-col items-center justify-center gap-1 font-semibold transition-colors',
                    // El admin tiene 7 secciones acá: en 375 px los nombres no entran a 11 px.
                    itemsCelular.length > 6 ? 'text-[10px] tracking-tighter' : 'text-[11px]',
                    isActive ? 'text-naranja-700' : 'text-gris',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <span className={cn('grid h-7 w-full max-w-12 place-items-center rounded-full transition-colors', isActive && 'bg-naranja-50')}>
                      <Icon name={item.icon} />
                    </span>
                    {item.labelCelular ?? item.label}
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
