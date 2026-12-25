import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { MoneyInput } from './MoneyInput'

function Campo({ inicial }: { inicial: number }) {
  const [valor, setValor] = useState(inicial)
  return <MoneyInput aria-label="Precio" value={valor} onChange={setValor} />
}

function montar(inicial = 45000) {
  render(<Campo inicial={inicial} />)
  return { user: userEvent.setup(), input: screen.getByLabelText<HTMLInputElement>('Precio') }
}

describe('MoneyInput', () => {
  it('escribir en el medio no manda los dígitos al final', async () => {
    const { user, input } = montar()
    await user.type(input, '123', { initialSelectionStart: 1, initialSelectionEnd: 1 })
    expect(input).toHaveValue('41.235.000')
  })

  it('pegar un importe con decimales no lo multiplica', async () => {
    const { user, input } = montar()
    await user.tripleClick(input)
    await user.paste('60.000,00')
    expect(input).toHaveValue('60.000')
  })

  it('pegar sin decimales y borrar siguen funcionando', async () => {
    const { user, input } = montar()
    await user.tripleClick(input)
    await user.paste('1.250.000 Gs')
    expect(input).toHaveValue('1.250.000')
    await user.type(input, '{Backspace}')
    expect(input).toHaveValue('125.000')
    await user.clear(input)
    expect(input).toHaveValue('')
  })
})
