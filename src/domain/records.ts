import type { Field, Item } from '../core/types'

export const fields: Field[] = [
  {key:'opening',label:'筛孔径（底盘填 0）',type:'number',min:0,max:60,unit:'mm',step:0.001},
  {key:'tare',label:'空盘重量',type:'number',min:0,max:10000,unit:'g',step:0.1},
  {key:'gross',label:'装料毛重',type:'number',min:0,max:10000,unit:'g',step:0.1},
]

export const seedRecords: Item[] = [
  {id:'S-475',name:'4.75 mm 顶层筛',group:'粗粒段',values:{opening:4.75,tare:168.4,gross:178.4},note:'粗料称清后才取出顶层筛；秤票更正值 178.4 g（课堂投影原录毛重 176.4 g）。'},
  {id:'S-236',name:'2.36 mm 第二筛',group:'粗粒段',values:{opening:2.36,tare:161.5,gross:193.5},note:'本层记录连同边缘残留。'},
  {id:'S-118',name:'1.18 mm 过渡筛',group:'中粒段',values:{opening:1.18,tare:159.1,gross:229.1},note:'称前轻敲筛框。'},
  {id:'S-060',name:'0.60 mm 中粒筛',group:'中粒段',values:{opening:0.6,tare:150.2,gross:259.2},note:'本层粗砂留量最多。'},
  {id:'S-030',name:'0.30 mm 细筛',group:'细粒段',values:{opening:0.3,tare:149.9,gross:269.9},note:'在干托上复点零位。'},
  {id:'S-015',name:'0.15 mm 末层筛',group:'细粒段',values:{opening:0.15,tare:148,gross:246},note:'小刷清下的筛余一并称入。'},
  {id:'S-PAN',name:'集料底盘',group:'筛底',values:{opening:0,tare:111.6,gross:173.2},note:'收集通过末层筛的全部散料。'},
]
