import type { Context } from 'hono'

export type Idioma = 'pt' | 'en'

/** O idioma do aplicativo de quem pediu. As versões até a 0.39 só tinham português e não dizem nada. */
export const idiomaDe = (c: Context): Idioma => (c.req.header('Kymera-Idioma') === 'en' ? 'en' : 'pt')
