import { useLocation } from 'react-router'
import { ButtonLink } from '@/components/ui/Button'
import { Icon } from '@/components/ui/Icon'
import { useCuentasPendientes } from './api'

const RUTA = '/admin/usuarios'

/** Avisa al admin, en cualquier pantalla, que hay cuentas esperando que las acepte. */
export function AvisoCuentasPendientes() {
  const { data: total = 0 } = useCuentasPendientes()
  const { pathname, search } = useLocation()
  const yaLasVe = pathname === RUTA && new URLSearchParams(search).get('estado') === 'pendientes'

  return (
    // El contenedor queda siempre montado: los lectores de pantalla anuncian lo que aparece adentro.
    <div aria-live="polite">
      {total > 0 && !yaLasVe && (
        <div className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl border border-celeste bg-celeste-50 px-4 py-3 text-azul-900">
          <Icon name="users" className="size-5 shrink-0" />
          <p className="min-w-0 flex-1 text-sm font-semibold">
            {total === 1 ? 'Hay 1 cuenta esperando tu aprobación.' : `Hay ${total} cuentas esperando tu aprobación.`}
          </p>
          <ButtonLink to={`${RUTA}?estado=pendientes`} size="sm" variant="secondary">
            Revisar
          </ButtonLink>
        </div>
      )}
    </div>
  )
}
