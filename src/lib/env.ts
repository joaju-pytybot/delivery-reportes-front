import { z } from 'zod'

const schema = z.object({
  VITE_API_URL: z
    .string()
    .trim()
    .min(1)
    .default('/api/v1')
    .transform((value) => value.replace(/\/+$/, '')),
  /** CU-29: primer día que muestran las estadísticas al entrar. Vacío: sin límite. */
  VITE_ESTADISTICAS_DESDE: z.union([z.literal(''), z.iso.date()]).default(''),
})

export const env = schema.parse(import.meta.env)
