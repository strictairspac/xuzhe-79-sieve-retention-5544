/**
 * 双标签页并发测试台：用内存存储模拟 localStorage 与 storage 事件
 * （浏览器中 storage 事件只通知「其它」标签页，不通知写入页本身）。
 */
type State = Record<string, unknown>

type Listener = (state: State) => void

export function createSharedStore(initial: State) {
  const backing = { text: JSON.stringify(initial) }
  const listeners = new Map<object, Listener>()

  function makeAdapter() {
    const identity = {}
    return {
      read(): State | undefined {
        return backing.text ? (JSON.parse(backing.text) as State) : undefined
      },
      write(state: State) {
        backing.text = JSON.stringify(state)
        const snapshot = JSON.parse(backing.text) as State
        for (const [owner, listener] of listeners) {
          if (owner !== identity) listener(snapshot)
        }
        return ''
      },
      subscribe(listener: Listener) {
        listeners.set(identity, listener)
        return () => {
          listeners.delete(identity)
        }
      },
    }
  }

  /** 外部写入（模拟称量员在第三个页面更正称量簿），并通知所有已打开的标签页 */
  function externalWrite(mutate: (state: State) => State) {
    const next = mutate(JSON.parse(backing.text) as State)
    backing.text = JSON.stringify(next)
    const snapshot = JSON.parse(backing.text) as State
    for (const listener of listeners.values()) listener(snapshot)
  }

  function rawText() {
    return backing.text
  }

  return { makeAdapter, externalWrite, rawText }
}
