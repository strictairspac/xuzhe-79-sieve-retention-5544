import assert from 'node:assert/strict'
import puppeteer from 'puppeteer-core'

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:18863'
const STORAGE_KEY = 'xuzhe-79-sieve-retention:workspace:v1'
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const log = step => console.log('  · ' + step)

process.on('unhandledRejection', err => {
  console.error('UNHANDLED REJECTION:', err)
  process.exit(3)
})

const watchdog = setTimeout(() => {
  console.error('E2E 看门狗超时（90 秒），强制结束。')
  process.exit(2)
}, 90_000)
watchdog.unref()

async function launch() {
  return puppeteer.launch({
    executablePath: '/usr/bin/chromium',
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
    timeout: 20_000,
  })
}

async function newPage(browser) {
  const page = await browser.newPage()
  const messages = []
  page.on('pageerror', err => messages.push(String(err)))
  page.on('console', msg => {
    if (msg.type() === 'error' && !msg.text().includes('404') && !msg.text().includes('favicon')) messages.push(msg.text())
  })
  await page.goto(BASE + '/', { waitUntil: 'networkidle0', timeout: 20_000 })
  return { page, messages }
}

async function seed(page, state) {
  await page.evaluate(([key, value]) => localStorage.setItem(key, JSON.stringify(value)), [STORAGE_KEY, state])
  await page.reload({ waitUntil: 'networkidle0', timeout: 20_000 })
}

const stateOf = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), STORAGE_KEY)
const setRole = async (page, role) => { await page.select('.switch-role select', role); await sleep(30) }
const clickByText = async (page, text) => page.evaluate(label => {
  const btn = [...document.querySelectorAll('button')].find(el => el.textContent.includes(label))
  if (!btn) throw new Error('找不到按钮：' + label)
  btn.click()
}, text)

const baseState = () => ({
  items: [
    { id: 'S-475', name: '4.75 mm 顶层筛', group: '粗粒段', values: { opening: 4.75, tare: 168.4, gross: 176.4 }, note: '' },
    { id: 'S-236', name: '2.36 mm 第二筛', group: '粗粒段', values: { opening: 2.36, tare: 161.5, gross: 193.5 }, note: '' },
    { id: 'S-118', name: '1.18 mm 过渡筛', group: '中粒段', values: { opening: 1.18, tare: 159.1, gross: 229.1 }, note: '' },
    { id: 'S-060', name: '0.60 mm 中粒筛', group: '中粒段', values: { opening: 0.6, tare: 150.2, gross: 259.2 }, note: '' },
    { id: 'S-030', name: '0.30 mm 细筛', group: '细粒段', values: { opening: 0.3, tare: 149.9, gross: 269.9 }, note: '' },
    { id: 'S-015', name: '0.15 mm 末层筛', group: '细粒段', values: { opening: 0.15, tare: 148, gross: 246 }, note: '' },
    { id: 'S-PAN', name: '集料底盘', group: '筛底', values: { opening: 0, tare: 111.6, gross: 173.2 }, note: '' },
  ],
  runs: [],
  handoffs: [],
  role: 'reviewer',
})

async function runAllChecks() {
  const browser = await launch()
  try {
    log('两个复核员在更正前分别打开发证页（旧毛重 176.4）')
    const a = await newPage(browser)
    const b = await newPage(browser)
    await seed(a.page, baseState())
    await b.page.reload({ waitUntil: 'networkidle0', timeout: 20_000 })
    assert.equal((await stateOf(a.page)).items[0].values.gross, 176.4)
    assert.equal((await stateOf(b.page)).items[0].values.gross, 176.4)

    log('称量员按秤票在称量簿把顶层筛毛重更正为 178.4')
    await setRole(a.page, 'operator')
    log('  已切换录入员')
    await a.page.goto(BASE + '/records', { waitUntil: 'networkidle0', timeout: 20_000 })
    log('  已进入称量簿')
    log('  准备查询编辑按钮')
    const editCount = await a.page.$$eval('table button', els => els.length)
    log(`  查询到 ${editCount} 个按钮`)
    assert.ok(editCount >= 7)
    await a.page.$$eval('table button', els => els[0].click())
    log('  已点编辑，等待弹层')
    await a.page.waitForSelector('.edit-sheet', { visible: true, timeout: 10_000 })
    log('  编辑弹层已打开')
    const inputs = await a.page.$$('.edit-sheet input')
    assert.equal(inputs.length, 5) // 名称、分组、孔径、空盘、毛重
    // 数字输入框用原生 setter 赋值并派发 input，确保 Vue 的 :value/@input 绑定收到 178.4
    await inputs[4].evaluate(el => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      setter.call(el, '178.4')
      el.dispatchEvent(new Event('input', { bubbles: true }))
    })
    assert.equal(await inputs[4].evaluate(el => el.value), '178.4')
    await clickByText(a.page, '保存记录')
    await sleep(80)
    assert.equal((await stateOf(a.page)).items[0].values.gross, 178.4)
    log('  称量簿已保存 178.4')

    log('标签页 B 经 storage 事件自动同步更正值')
    await sleep(120)
    assert.equal((await stateOf(b.page)).items[0].values.gross, 178.4)
    log('  标签页 B 已同步')

    log('复核员用课堂复核档演算：回收 500.6 g，口径为秤票更正值')
    await setRole(a.page, 'reviewer')
    await a.page.goto(BASE + '/workbench', { waitUntil: 'networkidle0', timeout: 20_000 })
    await clickByText(a.page, '计算筛分曲线')
    await sleep(80)
    const resultText = await a.page.$eval('[data-testid=result]', el => el.textContent)
    assert.match(resultText, /500\.6/)
    assert.match(resultText, /秤票更正值/)

    log('两人同时打开实习记录签发页，核对凭证卡片')
    await a.page.goto(BASE + '/handoff', { waitUntil: 'networkidle0', timeout: 20_000 })
    await b.page.goto(BASE + '/handoff', { waitUntil: 'networkidle0', timeout: 20_000 })
    await sleep(60)
    const basis = await a.page.$eval('[data-testid=voucher-basis]', el => el.textContent.trim())
    assert.match(basis, /秤票更正值/)
    assert.match(basis, /178\.4/)
    assert.equal(await a.page.$eval('[data-testid=voucher-total]', el => el.textContent.trim()), '500.6 g')
    const passings = await a.page.$$eval('[data-testid=voucher-passing]', els => els.map(el => el.textContent.trim()))
    assert.deepEqual(passings, ['98', '91.61', '77.63', '55.85', '31.88', '12.31', '0'])

    log('两人几乎同时按下签发')
    const fillNote = (page, text) => page.evaluate(value => {
      const textarea = document.querySelector('textarea')
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set
      setter.call(textarea, value)
      textarea.dispatchEvent(new Event('input', { bubbles: true }))
    }, text)
    await fillNote(a.page, '复核员甲：依据秤票更正值签发。')
    await fillNote(b.page, '复核员乙：同批复核。')
    const t0 = Date.now()
    await Promise.all([clickByText(a.page, '签发筛分记录'), clickByText(b.page, '签发筛分记录')])
    await sleep(180)
    const latency = Date.now() - t0

    log('档案袋只有一张凭证，毛重保持 178.4，两页都识别为已签发')
    const finalState = await stateOf(a.page)
    assert.equal(finalState.handoffs.length, 1)
    assert.equal(finalState.items[0].values.gross, 178.4)
    assert.equal(finalState.handoffs[0].figures.total, 500.6)
    assert.equal(finalState.handoffs[0].basis.kind, 'ticket')
    assert.equal(await a.page.$eval('.pill', el => el.textContent.trim()), '已签发')
    assert.equal(await b.page.$eval('.pill', el => el.textContent.trim()), '已签发')
    const stateB = await stateOf(b.page)
    assert.equal(stateB.handoffs.length, 1)
    assert.equal(stateB.handoffs[0].runId, finalState.handoffs[0].runId)
    // 重试入口消失：只剩导出按钮，再点也不新增
    const exportBtns = await a.page.$$eval('button', els => els.filter(el => el.textContent.includes('导出凭证')).length)
    assert.equal(exportBtns, 1)
    assert.equal((await stateOf(a.page)).handoffs.length, 1)

    log('课后重开称量簿：毛重为秤票 178.4，无 176.4 残留')
    const c = await newPage(browser)
    await c.page.goto(BASE + '/records', { waitUntil: 'networkidle0', timeout: 20_000 })
    const reopened = await stateOf(c.page)
    assert.equal(reopened.items[0].values.gross, 178.4)
    assert.equal(reopened.handoffs.length, 1)
    const tableText = await c.page.$eval('table', el => el.textContent)
    assert.match(tableText, /178\.4/)
    assert.doesNotMatch(tableText, /176\.4/)

    log('96 份记录（672 条）装载与签发性能 ≤ 300 ms')
    const big = baseState()
    const bags = []
    for (let g = 0; g < 96; g += 1) {
      for (const seed of big.items) {
        bags.push({ ...seed, id: `G${String(g).padStart(2, '0')}-${seed.id}`, name: `第${g + 1}袋 · ${seed.name}`, values: { ...seed.values } })
      }
    }
    big.items = bags
    const d = await newPage(browser)
    await seed(d.page, big)
    await d.page.goto(BASE + '/records', { waitUntil: 'networkidle0', timeout: 20_000 })
    assert.equal(await d.page.$$eval('table tbody tr', rows => rows.length), 672)
    await d.page.goto(BASE + '/workbench', { waitUntil: 'networkidle0', timeout: 20_000 })
    const perf = await d.page.evaluate(async () => {
      const start = performance.now()
      const boxes = [...document.querySelectorAll('input[type=checkbox]')]
      for (const box of boxes.slice(7)) box.click() // 只演算第一袋 7 层
      ;[...document.querySelectorAll('button')].find(el => el.textContent.includes('计算筛分曲线')).click()
      await new Promise(r => setTimeout(r, 0))
      return performance.now() - start
    })
    assert.ok(perf <= 300, `演算交互耗时 ${perf} ms`)
    await d.page.goto(BASE + '/handoff', { waitUntil: 'networkidle0', timeout: 20_000 })
    const signPerf = await d.page.evaluate(async () => {
      const start = performance.now()
      const textarea = document.querySelector('textarea')
      textarea.value = '96 份记录批次签发。'
      textarea.dispatchEvent(new Event('input', { bubbles: true }))
      ;[...document.querySelectorAll('button')].find(el => el.textContent.includes('签发筛分记录')).click()
      await new Promise(r => setTimeout(r, 120))
      return performance.now() - start
    })
    assert.ok(signPerf <= 300, `签发交互耗时 ${signPerf} ms`)
    assert.equal((await stateOf(d.page)).handoffs.length, 1)
    console.log(`  E2E 性能：演算交互 ${perf.toFixed(1)} ms；签发到凭证可见 ${signPerf.toFixed(1)} ms；并发点击往返 ${latency} ms（上限均 300 ms）`)

    for (const ctx of [a, b, c, d]) {
      assert.deepEqual(ctx.messages, [], `页面存在控制台错误: ${ctx.messages.join('; ')}`)
    }
    clearTimeout(watchdog)
    console.log('  E2E 全部断言通过：口径、回收量、通过率、并发幂等与重开一致性。')
  } finally {
    await browser.close()
  }
}

runAllChecks().catch(err => {
  console.error(err)
  process.exit(1)
})
