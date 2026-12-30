import type { ConvertId } from '../convert/tools.ts'
import { t } from '../i18n/index.ts'

export type EditId = 'merge' | 'split' | 'organize' | 'rotate' | 'delete' | 'watermark' | 'protect' | 'sign'
export type ToolId = EditId | ConvertId
const EDITS: string[] = ['merge', 'split', 'organize', 'rotate', 'delete', 'watermark', 'protect', 'sign'] satisfies EditId[]
export const isEditTool = (id: ToolId): id is EditId => EDITS.includes(id)

export const EDIT_TOOLS: Record<EditId, { label: string; hint: string }> = {
  merge: { label: t('Juntar PDF'), hint: t('Escolha vários PDFs ou imagens. Depois, mude a ordem se quiser.') },
  split: { label: t('Dividir PDF'), hint: t('Toque nas páginas que quer separar e em Exportar.') },
  organize: { label: t('Organizar PDF'), hint: t('Toque numa página e use as setas para mudar de lugar.') },
  rotate: { label: t('Girar páginas'), hint: t('Toque nas páginas e em Girar. Sem seleção, gira todas.') },
  delete: { label: t('Apagar páginas'), hint: t('Toque nas páginas que quer tirar e em Apagar.') },
  watermark: { label: t('Marca-d’água'), hint: t('O texto entra na diagonal de todas as páginas.') },
  protect: { label: t('Proteger com senha'), hint: t('O PDF exportado só abre com a senha (AES-256).') },
  sign: { label: t('Assinar PDF'), hint: t('Toque na página que vai receber a assinatura e em Assinar.') },
}

const PDF = 'application/pdf,.pdf'
export const CONVERT_TOOLS: Record<ConvertId, { label: string; from: string; accept: string; multiple?: boolean; about: string }> = {
  'pdf-word': { label: t('PDF para Word'), from: 'PDF', accept: PDF, about: t('Extrai o texto em parágrafos editáveis. PDF escaneado passa por OCR. Imagens e layout não são reproduzidos.') },
  'pdf-excel': { label: t('PDF para Excel'), from: 'PDF', accept: PDF, about: t('Encontra linhas e colunas pelo alinhamento. Valores como 1.850,00 viram números. Uma aba por página.') },
  'pdf-ppt': { label: t('PDF para PPT'), from: 'PDF', accept: PDF, about: t('Cada página vira um slide com a imagem fiel da página. O texto não fica editável.') },
  'pdf-jpg': { label: t('PDF para JPG'), from: 'PDF', accept: PDF, about: t('Uma imagem em alta resolução por página.') },
  'word-pdf': { label: t('Word para PDF'), from: 'Word', accept: '.docx', about: t('Mantém texto, estilos, listas, tabelas e imagens. Fontes viram Helvetica; cabeçalho, rodapé e colunas não entram.') },
  'excel-pdf': { label: t('Excel para PDF'), from: 'Excel', accept: '.xlsx', about: t('Uma tabela por aba, com o último valor calculado das fórmulas. Gráficos e cores não entram.') },
  'ppt-pdf': { label: t('PPT para PDF'), from: 'PowerPoint', accept: '.pptx', about: t('Mantém textos, imagens, tabelas e cores de fundo. Gráficos, SmartArt e degradês não entram.') },
  'jpg-pdf': { label: t('Imagem para PDF'), from: t('imagens'), accept: 'image/jpeg,image/png,image/webp,image/heic,image/heif', multiple: true, about: t('JPG, PNG ou WebP. Uma página por imagem, sem recorte nem filtro.') },
}
