import type { Field, Scenario } from '../core/types'

export const controls: Field[] = [
  {key:'input',label:'试样投料干质量',type:'number',min:1,max:20000,unit:'g',step:0.1},
  {key:'closure',label:'绝对闭合偏差上限',type:'number',min:0.05,max:20,unit:'%',step:0.01},
  {key:'percentile',label:'额外标记通过率',type:'number',min:1,max:99,unit:'%',step:1},
]

export const scenarios: Scenario[] = [
  {name:'A-07 课堂复核',description:'确认 500 g 投料，按本堂的 0.5% 复称界限审核。',values:{input:500,closure:0.5,percentile:50}},
  {name:'精称演示',description:'采用 0.15% 复称界限，比较闭合差判定。',values:{input:500,closure:0.15,percentile:25}},
  {name:'旧称量单修订',description:'若投料原记录为 502 g，检查同一份筛余台账。',values:{input:502,closure:0.5,percentile:90}},
]
