import type { Figures, Item, Parameters, Result, SieveFigure } from '../core/types'
import { basisForItems } from './basis'

type Sieve = { item: Item; opening: number; retained: number }
type Point = { opening: number; passing: number }

const rounded = (value: number, places = 2) => Number(value.toFixed(places))

function interpolate(points: Point[], percentile: number): number | undefined {
  const ordered = [...points].reverse()
  const exact = ordered.find(point => Math.abs(point.passing - percentile) < 1e-9)
  if (exact) return exact.opening
  for (let i=1;i<ordered.length;i++) {
    const low=ordered[i-1]
    const high=ordered[i]
    if (low.passing < percentile && percentile < high.passing) {
      const position=(percentile-low.passing)/(high.passing-low.passing)
      return Math.exp(Math.log(low.opening)+position*(Math.log(high.opening)-Math.log(low.opening)))
    }
  }
}

export function evaluate(items: Item[], parameters: Parameters): Result {
  const input=Number(parameters.input)
  const limit=Number(parameters.closure)
  const q=Number(parameters.percentile)
  const settings=[input,limit,q].every(Number.isFinite) && input>0 && limit>=0 && q>0 && q<100
  const rows:Sieve[]=[]
  const findings:Result['findings']=[]
  const seen=new Set<number>()
  const duplicates=new Set<number>()
  for (const item of items) {
    const opening=Number(item.values.opening)
    const tare=Number(item.values.tare)
    const gross=Number(item.values.gross)
    if (![opening,tare,gross].every(Number.isFinite) || opening<0 || tare<0 || tare>gross) {
      findings.push({id:item.id,title:item.name,detail:'检查孔径、空盘与毛重，毛重应不少于空盘。',value:'称量待核',tone:'warn'})
      continue
    }
    if (seen.has(opening)) duplicates.add(opening)
    seen.add(opening)
    rows.push({item,opening,retained:gross-tare})
  }
  const total=rows.reduce((sum,row)=>sum+row.retained,0)
  const complete=rows.length===items.length && !duplicates.size && seen.has(0) && seen.size>=3 && total>0
  const closure=settings ? 100*(total-input)/input : 0
  const points:Point[]=[]
  const figures: SieveFigure[]=[]
  let accumulated=0
  for (const row of rows.sort((a,b)=>b.opening-a.opening)) {
    accumulated+=row.retained
    const passing=total ? Math.max(0, Math.min(100,100*(total-accumulated)/total)) : 0
    if (row.opening>0 && complete) points.push({opening:row.opening,passing})
    figures.push({
      id:row.item.id,
      name:row.item.name,
      opening:row.opening,
      retained:rounded(row.retained),
      passing:complete ? rounded(passing) : null,
    })
    findings.push({id:row.item.id,title:row.item.name,
      detail:duplicates.has(row.opening) ? '发现重复孔径，需核对筛层记录。' : row.opening===0 ? '末层筛以下材料，纳入回收总量。' : complete ? `累计通过率 ${rounded(passing)}%。` : '补足完整筛栈后计算累计通过率。',
      value:`筛余 ${rounded(row.retained)} g`,tone:duplicates.has(row.opening)?'warn':'good'})
  }
  const diameter=(pct:number)=>{
    const value=interpolate(points,pct)
    return value===undefined?'超出筛网测量段':`${rounded(value,3)} mm`
  }
  const resultFigures: Figures = {
    total: rounded(total),
    closure: settings && complete ? rounded(closure) : null,
    basis: basisForItems(items),
    sieves: figures,
  }
  return {
    headline:!items.length?'等待筛层称量':!settings?'请核对投料与允差':!complete?'请补全筛层称量':Math.abs(closure)>limit+1e-9?'质量闭合需复称':'筛分数据可交接',
    summary:complete && settings ? `回收 ${rounded(total)} g，曲线依据${resultFigures.basis.label}；闭合偏差 ${rounded(closure)}%，额外 D${q} 为 ${diameter(q)}。` : '至少需要两种正孔径筛加底盘，且每个孔径仅登记一次。',
    metrics:[
      {label:'质量闭合偏差',value:settings && complete?`${rounded(closure)}%`:'—',detail:'用回收质量减投料质量，再除以投料质量'},
      {label:'D10',value:diameter(10),detail:'10% 累计通过所对应的粒径'},
      {label:'D30',value:diameter(30),detail:'30% 累计通过所对应的粒径'},
      {label:'D60',value:diameter(60),detail:'60% 累计通过所对应的粒径'},
    ],
    findings,
    plot:{title:'各筛孔的累计通过曲线 · ' + resultFigures.basis.label,unit:'%',variant:'line',marks:[...points].reverse().map(point=>({label:`${point.opening} mm`,value:rounded(point.passing),limit:settings?q:undefined}))},
    figures: resultFigures,
  }
}
