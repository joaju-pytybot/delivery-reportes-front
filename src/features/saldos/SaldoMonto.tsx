import { cn } from '@/components/ui/cn'
import { formatGs } from '@/lib/format'

/** Monto del saldo sin signo: verde si la empresa le debe al vendedor, rojo si es al revés. */
export function SaldoMonto({ saldo, className }: { saldo: number; className?: string }) {
  return <span className={cn('tabular font-extrabold', saldo > 0 ? 'text-exito' : saldo < 0 ? 'text-peligro' : 'text-gris', className)}>{formatGs(Math.abs(saldo))}</span>
}
