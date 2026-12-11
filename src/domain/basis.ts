import type { Basis, BasisInfo, Item } from '../core/types'

/** 顶层筛（4.75 mm，编号 S-475）的两种课堂称量口径 */
export const TOP_SIEVE_ID = 'S-475'
export const TOP_SIEVE_OPENING = 4.75
export const TICKET_TOP_GROSS = 178.4
export const PROJECTION_TOP_GROSS = 176.4

export const basisLabels: Record<Basis, string> = {
  ticket: `秤票更正值（顶层筛毛重 ${TICKET_TOP_GROSS} g）`,
  projection: `课堂投影值（顶层筛毛重 ${PROJECTION_TOP_GROSS} g）`,
  unknown: '未识别的称量口径',
}

function topSieve(items: Item[]): Item | undefined {
  const positive = items.filter(item => Number(item.values.opening) > 0)
  return positive.find(item => item.id === TOP_SIEVE_ID)
    ?? positive.reduce<Item | undefined>((top, item) => {
      if (!top || Number(item.values.opening) > Number(top.values.opening)) return item
      return top
    }, undefined)
}

/** 按本批称量记录顶层筛的毛重，判定曲线依据的是秤票更正值还是课堂投影值 */
export function basisForItems(items: Item[]): BasisInfo {
  const top = topSieve(items)
  const gross = top === undefined ? null : Number(top.values.gross)
  let kind: Basis = 'unknown'
  if (gross !== null && Number.isFinite(gross)) {
    if (Math.abs(gross - TICKET_TOP_GROSS) < 1e-9) kind = 'ticket'
    else if (Math.abs(gross - PROJECTION_TOP_GROSS) < 1e-9) kind = 'projection'
  }
  return { kind, label: basisLabels[kind], topGross: gross }
}
