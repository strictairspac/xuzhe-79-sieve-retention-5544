export type InputValue = string | number
export type Field = { key: string; label: string; type: 'number' | 'text' | 'select'; unit?: string; min?: number; max?: number; step?: number; options?: string[] }
export type Item = { id: string; name: string; group: string; values: Record<string, InputValue>; note: string }
export type Scenario = { name: string; description: string; values: Record<string, InputValue> }
export type Tone = 'good' | 'warn' | 'neutral'
export type Finding = { id: string; title: string; detail: string; value: string; tone: Tone }
export type Metric = { label: string; value: string; detail: string }
export type Mark = { label: string; value: number; limit?: number; group?: string }
export type PlotBlock = { x: number; y: number; width: number; height: number; label?: string; tone?: Tone }
export type PlotPath = { points: [number, number][]; tone?: Tone; color?: string; filled?: boolean }
export type PlotLayout = { width: number; height: number; blocks?: PlotBlock[]; paths?: PlotPath[] }
export type Plot = { title: string; unit: string; marks: Mark[]; variant: 'bars' | 'line' | 'range' | 'matrix' | 'stack'; layout?: PlotLayout }
export type Result = { headline: string; summary: string; metrics: Metric[]; findings: Finding[]; plot: Plot; figures: Figures }
export type Parameters = Record<string, InputValue>

export type Role = 'operator' | 'reviewer' | 'reader'
export type Basis = 'ticket' | 'projection' | 'unknown'
export type BasisInfo = { kind: Basis; label: string; topGross: number | null }
export type SieveFigure = { id: string; name: string; opening: number; retained: number; passing: number | null }
export type Figures = {
  total: number
  closure: number | null
  basis: BasisInfo
  sieves: SieveFigure[]
}
export type Snapshot = {
  id: string
  at: string
  scenario: string
  parameters: Parameters
  inputs: string[]
  basis: BasisInfo
  result: Result
  figures: Figures
}
export type Handoff = {
  runId: string
  at: string
  note: string
  basis: BasisInfo
  figures: Figures
}
export type State = { items: Item[]; runs: Snapshot[]; handoffs: Handoff[]; role: Role }
