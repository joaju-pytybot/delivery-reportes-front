/** Deja solo los dígitos de un número de pedido, sin ceros adelante ("#057" → "57"). */
export const soloNumero = (texto: string) => texto.replace(/\D/g, '').replace(/^0+/, '').slice(0, 9)
