import type { TrialService } from '../../protocol/suiteRoute'

export const services = {
  helios: {
    label: '海岸', name: '赫利俄斯前哨', task: '一起建造海岸信标',
    guide: '分头采集三份样本，回到信标旁交给同一位探索者，再建造信标。',
  },
  alpine: {
    label: '雪山', name: '北岭气象站', task: '完成一轮联合观测',
    guide: '按顺序校准三台仪器。队友可以留在基站，等观测完成后汇总。',
  },
  pelagos: {
    label: '环礁', name: '沧海环礁', task: '共同恢复沧海环礁',
    guide: '使用已登记的合成设备，在三处海域完成采样和恢复，再导出调查记录。',
  },
  assets: {
    label: '资产', name: '个人资产实验室', task: '盘点并交接调查合金',
    guide: '探索者一可发行合金。双方用各自登记的设备盘点、转交和预留份额。',
  },
  social: {
    label: '消息', name: '社区与消息', task: '建立联系并交换测试信封',
    guide: '先关注对方，就可以收到对方的合成信封。还可以邀请队友加入房间。',
  },
} as const satisfies Record<TrialService, { label: string, name: string, task: string, guide: string }>
