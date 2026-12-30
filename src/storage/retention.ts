import { t } from '../i18n/index.ts'
export const DAY = 86_400_000
export const RETENTION_OPTIONS = [1, 7, 30, 90] as const
export const DEFAULT_RETENTION = 90
export type RetentionDays = (typeof RETENTION_OPTIONS)[number]

/** O prazo conta da digitalização: editar ou abrir o documento não o prolonga. */
export const expiryOf = (createdAt: number, days: number) => createdAt + days * DAY
export const daysLeft = (expiresAt: number, now = Date.now()) => Math.max(0, Math.ceil((expiresAt - now) / DAY))

export function expiryLabel(expiresAt: number, now = Date.now()) {
  const days = daysLeft(expiresAt, now)
  return days <= 1 ? t('Some em até 1 dia') : t`Some em ${days} dias`
}
