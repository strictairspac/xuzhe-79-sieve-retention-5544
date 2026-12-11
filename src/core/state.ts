import { fields, seedRecords } from '../domain/records'
import { controls } from '../domain/controls'
import { readState, subscribeStorage, writeState } from './storage'
import { evaluate } from '../domain/analysis'
import { validateFields } from './validation'
import type { Handoff, Item, Parameters, Role, Snapshot, State } from './types'

type StorageAdapter = {
  read: () => State | undefined
  write: (state: State) => string
  subscribe: (onChange: (state: State) => void) => () => void
}

export function createWorkspace(adapter?: StorageAdapter) {
  const storage = adapter ?? {
    read: readState,
    write: writeState,
    subscribe: subscribeStorage,
  }
  let current: State = storage.read() ?? { items: structuredClone(seedRecords), runs: [], handoffs: [], role: 'operator' }
  const observers = new Set<() => void>()

  function publish() {
    for (const refresh of observers) refresh()
  }

  /**
   * 提交前始终重新读取站点存储，在最新状态上做读-改-写。
   * 这样在另一个标签页（或本页早前流程）已更正称量簿后，
   * 后到的签发不会用陈旧内存把毛重覆盖回旧值，避免丢失更新。
   */
  function commit(next: State) {
    const stored = storage.read()
    if (stored && stored !== current) current = stored
    const error = storage.write(next)
    if (!error) {
      current = next
      publish()
    }
    return error
  }

  /** 其它标签页写入存储后，直接采用其最新状态（同一站点、同一份凭证） */
  const unsubscribe = storage.subscribe(latest => {
    if (latest !== current) {
      current = latest
      publish()
    }
  })

  return {
    state: () => current,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    dispose: unsubscribe,
    role(role: Role) { return commit({ ...storage.read() ?? current, role }) },
    save(source: Item) {
      const latest = storage.read() ?? current
      if (latest.role !== 'operator') return '当前身份仅可查看原始记录。'
      const item = { ...source, name: source.name.trim(), group: source.group.trim(), values: { ...source.values } }
      if (!item.name || !item.group) return '请填写记录名称和分组。'
      const error = validateFields(fields, item.values)
      if (error) return error
      if (!item.id) return commit({ ...latest, items: [...latest.items, { ...item, id: crypto.randomUUID() }] })
      return commit({ ...latest, items: latest.items.map(existing => existing.id === item.id ? item : existing) })
    },
    remove(id: string) {
      const latest = storage.read() ?? current
      if (latest.role !== 'operator') return '当前身份仅可查看原始记录。'
      return commit({ ...latest, items: latest.items.filter(item => item.id !== id) })
    },
    run(parameters: Parameters, scenario: string, selected: string[]) {
      const latest = storage.read() ?? current
      if (latest.role === 'reader') return '访客仅可查看已有结论。'
      const items = latest.items.filter(item => selected.includes(item.id))
      if (!items.length) return '请至少选择一条记录。'
      const error = validateFields(controls, parameters)
      if (error) return error
      try {
        const result = evaluate(items, parameters)
        const run: Snapshot = {
          id: crypto.randomUUID(),
          at: new Date().toISOString(),
          scenario,
          parameters: { ...parameters },
          inputs: items.map(item => item.name + ' · ' + item.id),
          basis: result.figures.basis,
          result,
          figures: result.figures,
        }
        return commit({ ...latest, runs: [run, ...latest.runs] })
      } catch {
        return '演算未完成，请检查当前输入和参数。'
      }
    },
    /**
     * 签发同一演算记录是幂等操作：
     * 已存在凭证时直接返回成功并给出原凭证，重试不会新增第二张。
     * 签发在最新存储状态上完成，凭证快照保存该次称量的口径与全部筛孔数据。
     */
    sign(runId: string, note: string) {
      const latest = storage.read() ?? current
      if (latest.role !== 'reviewer') return '请切换到复核员后签发。'
      const existing = latest.handoffs.find(handoff => handoff.runId === runId)
      if (existing) {
        if (current !== latest) {
          current = latest
          publish()
        }
        return ''
      }
      const target = latest.runs.find(run => run.id === runId)
      if (!target) return '这份演算记录已经不存在。'
      if (!note.trim()) return '请填写交接说明。'
      const handoff: Handoff = {
        runId,
        at: new Date().toISOString(),
        note: note.trim(),
        basis: target.basis,
        figures: target.figures,
      }
      return commit({ ...latest, handoffs: [handoff, ...latest.handoffs] })
    },
  }
}

export const workspace = createWorkspace()
