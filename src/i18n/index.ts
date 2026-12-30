import { EN } from './en.ts'

/** Idioma: escolha da pessoa, ou o do aparelho. Português para pt-*, inglês para os demais. */
export type Lang = 'pt' | 'en'
const STORE = 'scanify-idioma'
const saved = () => { try { return localStorage.getItem(STORE) } catch { return null } }

export function detect(preferred: string | null, languages: readonly string[]): Lang {
  if (preferred === 'pt' || preferred === 'en') return preferred
  // O primeiro idioma atendido, na ordem de preferência do aparelho.
  for (const language of languages) {
    if (/^pt\b/i.test(language)) return 'pt'
    if (/^en\b/i.test(language)) return 'en'
  }
  return 'en'
}

// Fora do navegador (testes), vale o texto original.
export const LANG: Lang = typeof document === 'undefined' ? 'pt' : detect(saved(), navigator.languages ?? [navigator.language])
export const LOCALE = LANG === 'pt' ? 'pt-BR' : 'en-US'
if (typeof document !== 'undefined') document.documentElement.lang = LOCALE

export const forgetLang = () => { try { localStorage.removeItem(STORE); localStorage.removeItem(NOTICE) } catch { /* nada guardado */ } }

/** Aviso de armazenamento local, mostrado uma vez. */
const NOTICE = 'scanify-aviso'
export const noticeSeen = () => { try { return localStorage.getItem(NOTICE) === '1' } catch { return true } }
export const dismissNotice = () => { try { localStorage.setItem(NOTICE, '1') } catch { /* aparece de novo na próxima vez */ } }

export function setLang(lang: Lang) {
  try { localStorage.setItem(STORE, lang) } catch { /* sem armazenamento, vale o idioma do aparelho */ }
  location.reload()
}

/** Uso: t('Salvar') ou t`Página ${n} de ${total}`. Texto sem tradução aparece em português. */
export function t(text: string | TemplateStringsArray, ...values: unknown[]): string {
  const key = typeof text === 'string' ? text : text.reduce((all, part, i) => `${all}{${i - 1}}${part}`)
  const found = LANG === 'en' ? EN[key] ?? key : key
  return values.length ? found.replace(/\{(\d+)\}/g, (_, i) => String(values[Number(i)])) : found
}
