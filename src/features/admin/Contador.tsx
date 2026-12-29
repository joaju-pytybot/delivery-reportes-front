import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Card } from '@/components/ui/Card'
import { cn } from '@/components/ui/cn'

/** Un número con su etiqueta; con `to`, toda la tarjeta abre ese listado. */
export function Contador({ label, valor, to, nota, destacado }: { label: string; valor: number; to?: string; nota?: ReactNode; destacado?: boolean }) {
  return (
    <li>
      <Card className={cn('relative h-full p-3 shadow-none sm:p-4', destacado && 'border-naranja/30 bg-naranja-50/40', to && 'transition-colors hover:border-celeste hover:bg-celeste-50/50')}>
        {to ? (
          <Link to={to} className="text-sm font-semibold text-azul after:absolute after:inset-0 after:rounded-2xl">
            {label}
            <span className="sr-only">: {valor}</span>
          </Link>
        ) : (
          <p className="text-sm font-semibold text-gris">{label}</p>
        )}
        <p aria-hidden={to ? true : undefined} className={cn('tabular mt-1 text-2xl font-extrabold', destacado ? 'text-naranja-700' : valor ? 'text-azul-900' : 'text-gris')}>
          {valor}
        </p>
        {nota && <p className="text-xs text-gris">{nota}</p>}
      </Card>
    </li>
  )
}
