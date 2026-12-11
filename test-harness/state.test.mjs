import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  createWorkspace,
  evaluate,
  seedRecords,
  scenarios,
  basisForItems,
  TICKET_TOP_GROSS,
  PROJECTION_TOP_GROSS,
  TOP_SIEVE_ID,
} from './build/app.mjs'
import { createSharedStore } from './shared-store.ts'

const params = { ...scenarios[0].values } // input 500, closure 0.5, percentile 50
const clone = value => structuredClone(value)
const selectAll = state => state.items.map(item => item.id)
const topGross = state => state.items.find(item => item.id === TOP_SIEVE_ID).values.gross

function seedState(overrides = {}) {
  return { items: clone(seedRecords), runs: [], handoffs: [], role: 'reviewer', ...overrides }
}

/** 按 7 层一组的口径独立复算留存与累计通过率 */
function recompute(items) {
  const rows = items
    .map(item => ({ id: item.id, name: item.name, opening: Number(item.values.opening), retained: Number(item.values.gross) - Number(item.values.tare) }))
    .sort((a, b) => b.opening - a.opening)
  const total = rows.reduce((sum, row) => sum + row.retained, 0)
  let accumulated = 0
  const sieves = rows.map(row => {
    accumulated += row.retained
    const passing = Number((100 * (total - accumulated) / total).toFixed(2))
    return { ...row, retained: Number(row.retained.toFixed(2)), passing }
  })
  return { total: Number(total.toFixed(2)), sieves }
}

// ── 1. 口径与数值：更正值 500.6 g、投影值 498.6 g ─────────────────────────────
test('秤票更正值口径：回收 500.6 g，曲线与各筛孔通过率和称量相符', () => {
  const result = evaluate(seedRecords, params)
  assert.equal(result.figures.basis.kind, 'ticket')
  assert.match(result.figures.basis.label, /秤票更正值/)
  assert.equal(result.figures.basis.topGross, TICKET_TOP_GROSS)
  assert.equal(result.figures.total, 500.6)
  assert.equal(result.headline, '筛分数据可交接')
  assert.equal(result.figures.closure, 0.12)

  const expected = recompute(seedRecords)
  assert.equal(result.figures.total, expected.total)
  assert.deepEqual(
    result.figures.sieves.map(row => [row.opening, row.retained, row.passing]),
    expected.sieves.map(row => [row.opening, row.retained, row.passing]),
  )
  // 顶层筛留存 10.0 g；底盘通过率 0
  const top = result.figures.sieves.find(row => row.id === TOP_SIEVE_ID)
  assert.equal(top.retained, 10)
  assert.equal(top.passing, 98.0)
  assert.equal(result.figures.sieves.at(-1).passing, 0)
  // 曲线上的点与结构化通过率一一对应
  const points = Object.fromEntries(result.plot.marks.map(mark => [mark.label, mark.value]))
  for (const row of result.figures.sieves.filter(r => r.opening > 0)) {
    assert.equal(points[`${row.opening} mm`], row.passing)
  }
})

test('课堂投影值口径：顶层筛 176.4 g 时回收 498.6 g，判定为投影曲线', () => {
  const projected = clone(seedRecords)
  projected[0].values.gross = PROJECTION_TOP_GROSS
  const result = evaluate(projected, params)
  assert.equal(result.figures.basis.kind, 'projection')
  assert.match(result.figures.basis.label, /课堂投影值/)
  assert.equal(result.figures.basis.topGross, PROJECTION_TOP_GROSS)
  assert.equal(result.figures.total, 498.6)
  const expected = recompute(projected)
  assert.deepEqual(
    result.figures.sieves.map(row => row.passing),
    expected.sieves.map(row => row.passing),
  )
})

test('basisForItems 在缺顶层筛或其它毛重时给出 unknown，不臆测口径', () => {
  const missing = seedRecords.filter(item => item.id !== TOP_SIEVE_ID)
  const basis = basisForItems(missing)
  assert.equal(basis.kind, 'unknown')
  const altered = clone(seedRecords)
  altered[0].values.gross = 177.7
  assert.equal(basisForItems(altered).kind, 'unknown')
})

// ── 2. 并发：两标签页在更正前打开，同时提交后毛重不回退 ──────────────────────
test('storage 事件送达：两人同时签发只产生一张，称量簿保持 178.4 g', () => {
  const store = createSharedStore(seedState())
  const tabA = createWorkspace(store.makeAdapter())
  const tabB = createWorkspace(store.makeAdapter())
  // 两人都在更正前打开页面，先各自基于旧称量簿做一次演算
  const oldItems = clone(seedRecords)
  oldItems[0].values.gross = PROJECTION_TOP_GROSS
  store.externalWrite(state => ({ ...state, items: oldItems }))
  assert.equal(topGross(tabA.state()), PROJECTION_TOP_GROSS)
  assert.equal(topGross(tabB.state()), PROJECTION_TOP_GROSS)

  tabA.run(params, scenarios[0].name, selectAll(tabA.state()))
  const runId = tabA.state().runs[0].id
  // 称量员按秤票更正毛重并重新演算（两个标签页通过 storage 事件同步）
  store.externalWrite(state => {
    const items = clone(state.items)
    items[0].values.gross = TICKET_TOP_GROSS
    const corrected = evaluate(items, params)
    const run = {
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
      scenario: scenarios[0].name,
      parameters: { ...params },
      inputs: items.map(item => item.name + ' · ' + item.id),
      basis: corrected.figures.basis,
      result: corrected,
      figures: corrected.figures,
    }
    return { ...state, items, runs: [run, ...state.runs] }
  })
  assert.equal(topGross(tabA.state()), TICKET_TOP_GROSS)
  assert.equal(topGross(tabB.state()), TICKET_TOP_GROSS)
  const correctedRunId = tabA.state().runs[0].id

  // 两人同时对同一张凭证按下签发
  const errA = tabA.sign(correctedRunId, '复核员甲：依据秤票更正值签发。')
  const errB = tabB.sign(correctedRunId, '复核员乙：同一批次复核。')
  assert.equal(errA, '')
  assert.equal(errB, '')
  const finalState = JSON.parse(store.rawText())
  assert.equal(finalState.handoffs.length, 1)
  assert.equal(finalState.handoffs[0].runId, correctedRunId)
  assert.equal(topGross(finalState), TICKET_TOP_GROSS)
  // 两个标签页都能认出档案袋里最后收的那一张
  assert.equal(tabA.state().handoffs.length, 1)
  assert.equal(tabB.state().handoffs.length, 1)
  assert.equal(tabA.state().handoffs[0].runId, tabB.state().handoffs[0].runId)
  assert.equal(runId !== correctedRunId, true)
})

test('storage 事件丢失：提交前重读存储仍阻止丢失更新，重试不新增第二张', () => {
  const store = createSharedStore(seedState())
  const tabA = createWorkspace(store.makeAdapter())
  const tabB = createWorkspace(store.makeAdapter())
  tabA.run(params, scenarios[0].name, selectAll(tabA.state()))
  const runId = tabA.state().runs[0].id
  assert.equal(topGross(tabA.state()), TICKET_TOP_GROSS)

  // 两人同时按下；标签页 B 的内存此刻没有收到任何通知，靠提交前重读存储兜底
  const errA = tabA.sign(runId, '第一位复核员。')
  const errB = tabB.sign(runId, '第二位复核员重试同一凭证。')
  assert.equal(errA, '')
  assert.equal(errB, '') // 幂等：已存在时返回成功而不是报错
  const finalState = JSON.parse(store.rawText())
  assert.equal(finalState.handoffs.length, 1)
  assert.equal(finalState.handoffs[0].note, '第一位复核员。') // 保留先入袋的那张
  assert.equal(topGross(finalState), TICKET_TOP_GROSS)

  // 再重试任意次都不新增
  assert.equal(tabA.sign(runId, '重复提交'), '')
  assert.equal(tabB.sign(runId, '重复提交'), '')
  assert.equal(JSON.parse(store.rawText()).handoffs.length, 1)
})

test('并发更正与并发签发交错：后到提交基于最新存储，不覆盖他人写入', () => {
  const store = createSharedStore(seedState({ role: 'operator' }))
  const tabA = createWorkspace(store.makeAdapter())
  const tabB = createWorkspace(store.makeAdapter())
  // 标签页 A 持旧内存（176.4），标签页 B 已先把秤票更正值写入
  const staleItems = clone(seedRecords)
  staleItems[0].values.gross = PROJECTION_TOP_GROSS
  // 直接替换 A 的内部状态：模拟它停留在更正前快照且未收到事件
  tabA.role('operator')
  store.externalWrite(state => ({ ...state, items: staleItems }))
  const corrected = clone(seedRecords) // 含 178.4
  const saved = tabB.save(corrected[0])
  assert.equal(saved, '')
  assert.equal(topGross(tabB.state()), TICKET_TOP_GROSS)
  // A 再保存一份其它筛层修订，顶层筛毛重不得被它的陈旧内存改回 176.4
  const otherLayer = clone(tabA.state().items.find(item => item.id === 'S-236'))
  otherLayer.note = '标签页 A 补充边缘残留说明。'
  assert.equal(tabA.save(otherLayer), '')
  const finalState = JSON.parse(store.rawText())
  assert.equal(topGross(finalState), TICKET_TOP_GROSS)
  assert.equal(finalState.items.find(item => item.id === 'S-236').note, otherLayer.note)
  assert.equal(finalState.items.length, 7)
})

// ── 3. 凭证内容与重开一致性 ─────────────────────────────────────────────────
test('凭证携带口径、回收量与全部筛孔通过率，且与演算快照一致', () => {
  const store = createSharedStore(seedState())
  const tab = createWorkspace(store.makeAdapter())
  tab.run(params, scenarios[0].name, selectAll(tab.state()))
  const run = tab.state().runs[0]
  assert.equal(tab.sign(run.id, '签发：秤票更正值，回收 500.6 g。'), '')
  const handoff = tab.state().handoffs[0]
  assert.equal(handoff.runId, run.id)
  assert.equal(handoff.basis.kind, 'ticket')
  assert.equal(handoff.figures.total, 500.6)
  assert.deepEqual(handoff.figures, run.figures)
  assert.equal(handoff.figures.sieves.length, 7)
  // 课后重开（全新工作区实例从同一份存储装载）
  const reopened = createWorkspace(store.makeAdapter())
  assert.equal(topGross(reopened.state()), TICKET_TOP_GROSS)
  assert.equal(reopened.state().handoffs.length, 1)
  assert.equal(reopened.state().handoffs[0].runId, run.id)
  assert.deepEqual(reopened.state().handoffs[0].figures, run.figures)
  // 重开后再次签发同一 run 仍然幂等
  assert.equal(reopened.sign(run.id, '重开后重试'), '')
  assert.equal(JSON.parse(store.rawText()).handoffs.length, 1)
})

test('非复核员不能签发；缺少说明不能签发；不存在的 run 不能签发', () => {
  const store = createSharedStore(seedState({ role: 'operator' }))
  const tab = createWorkspace(store.makeAdapter())
  tab.run(params, scenarios[0].name, selectAll(tab.state()))
  const runId = tab.state().runs[0].id
  assert.match(tab.sign(runId, 'x'), /复核员/)
  tab.role('reviewer')
  assert.match(tab.sign(runId, '   '), /交接说明/)
  assert.match(tab.sign(crypto.randomUUID(), 'x'), /不存在/)
  assert.equal(JSON.parse(store.rawText()).handoffs.length, 0)
})

// ── 4. 96 份记录（672 条筛层）下的签发性能 ≤ 300 ms ─────────────────────────
test('96 份七层筛分记录：从按下签发到凭证可见不超过 300 毫秒', () => {
  const groups = []
  for (let g = 0; g < 96; g += 1) {
    for (const seed of seedRecords) {
      const item = clone(seed)
      item.id = `G${String(g).padStart(2, '0')}-${seed.id}`
      item.name = `第${g + 1}袋 · ${seed.name}`
      groups.push(item)
    }
  }
  assert.equal(groups.length, 96 * 7)
  const store = createSharedStore(seedState({ items: groups }))
  const tab = createWorkspace(store.makeAdapter())

  // 每袋七层独立演算；96 份记录全部过一遍曲线与通过率计算
  const bagResults = []
  const evalStart = performance.now()
  for (let g = 0; g < 96; g += 1) {
    const bag = groups.slice(g * 7, g * 7 + 7)
    bagResults.push(evaluate(bag, params))
  }
  const evalMs = performance.now() - evalStart
  assert.equal(bagResults.length, 96)
  assert.ok(bagResults.every(result => result.figures.sieves.length === 7))

  // 称量簿保留全部 672 条；对第一袋的演算快照走完整签发路径
  const firstBag = groups.slice(0, 7)
  const result = bagResults[0]
  const runId = crypto.randomUUID()
  const run = {
    id: runId,
    at: new Date().toISOString(),
    scenario: scenarios[0].name,
    parameters: { ...params },
    inputs: firstBag.map(item => item.name + ' · ' + item.id),
    basis: result.figures.basis,
    result,
    figures: result.figures,
  }
  store.externalWrite(state => ({ ...state, runs: [run] }))

  // 模拟点击「签发」到工作区状态更新（凭证在页面可见）的完整路径
  const start = performance.now()
  let sawVoucher = false
  const unsubscribe = tab.subscribe(() => {
    if (tab.state().handoffs.some(h => h.runId === runId)) sawVoucher = true
  })
  const error = tab.sign(runId, '96 份记录批次签发。')
  const elapsed = performance.now() - start
  unsubscribe()
  assert.equal(error, '')
  assert.equal(sawVoucher, true)
  assert.ok(elapsed <= 300, `签发耗时 ${elapsed.toFixed(1)} ms 超过 300 ms 上限`)
  assert.ok(evalMs <= 300, `96 份记录演算耗时 ${evalMs.toFixed(1)} ms 超过 300 ms`)
  console.log(`  性能实测：96 袋 672 条演算 ${evalMs.toFixed(2)} ms；单次签发到凭证可见 ${elapsed.toFixed(2)} ms（上限 300 ms）`)

  // 凭证中的通过率必须与该次称量独立复算结果一致
  const expected = recompute(firstBag)
  const voucher = tab.state().handoffs[0]
  assert.deepEqual(voucher.figures.sieves.map(r => r.passing), expected.sieves.map(r => r.passing))
  assert.equal(voucher.figures.total, expected.total)
  assert.equal(voucher.figures.total, 500.6)
  assert.equal(voucher.basis.kind, 'ticket')
})
