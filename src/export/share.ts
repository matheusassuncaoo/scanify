import { zip } from './zip.ts'
import { LANG, LOCALE, t } from '../i18n/index.ts'

export const safeName = (name: string) => {
  // oxlint-disable-next-line no-control-regex
  const clean = name.replace(/(\d)\/(?=\d)/g, '$1-').replace(/(\d):(?=\d)/g, LANG === 'pt' ? '$1h' : '$1.').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+/, '')
  return clean.slice(0, 80) || t('Documento')
}

export const toFile = (blob: Blob, name: string, extension: string) => new File([blob], `${safeName(name)}.${extension}`, { type: blob.type })

export const canShare = (files: File[]) => !!navigator.canShare?.({ files })

/** Abre a folha de compartilhamento do sistema. Cancelar não é erro. */
export async function share(files: File[]) {
  try {
    await navigator.share({ files })
    return true
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return false
    throw new Error(t('O sistema não aceitou compartilhar este arquivo. Use Salvar.'))
  }
}

export function download(file: File) {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Vários arquivos viram um ZIP para salvar de uma vez. */
export const bundleOf = async (files: File[], title: string) =>
  files.length === 1 ? files[0] : toFile(zip(await Promise.all(files.map(async (file) => ({ name: file.name, data: new Uint8Array(await file.arrayBuffer()) })))), title, 'zip')

export const formatSize = (bytes: number) => bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1_000_000).toLocaleString(LOCALE, { maximumFractionDigits: 1 })} MB`
