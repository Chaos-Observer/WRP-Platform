/** Public metadata only. Never include a search string, actor or capability. */
export const origin = 'https://openwrp.space'

export const pages = [
  { path: '/', name: '开放世界网络', description: '探索开放的 WRP 世界。与同伴建设前哨、观测雪山，或从一颗种子创造岛屿。', index: true },
  { path: '/worlds', name: '发现世界', description: '浏览可试玩的 3D 世界，选择本地体验或连接自己的节点。', index: true },
  { path: '/world/pelagos', name: '沧海环礁', description: '生成岛屿，用已登记的设备共同修复栖息地，导出可独立重放的调查记录。', index: true },
  { path: '/world/alpine', name: '北岭气象站', description: '穿越雪场校准仪器，与同伴一起将观测数据送回基站。', index: true },
  { path: '/world/helios', name: '赫利俄斯前哨', description: '在海岸采集样本，返回前哨建造信标。支持本地与节点协作体验。', index: true },
  { path: '/world/orbital-city', name: '曙光轨道城', description: '查看由固定种子生成的轨道城示例，选择区域并连接自己的 WRP DomainInstance。', index: true },
  { path: '/download', name: '下载客户端', description: '选择 WRP 受控体验包，在本机核对 ZIP 摘要，启动双人体验或独立运行副本检查。', index: true },
  { path: '/community', name: '社区', description: '在你选择的社交节点管理关系与房间。', index: false },
  { path: '/inbox', name: '消息', description: '通过本机伴随客户端访问你选择的消息节点。', index: false },
  { path: '/studio', name: '创作空间', description: '生成地形，检查内容清单并导出可复核的作品。', index: true },
  { path: '/assets', name: '资产', description: '检查所选节点的余额与未完成操作，导出恢复记录。', index: false },
  { path: '/account', name: '个人空间', description: '选择独立客户端，了解连接方式与账户权限。', index: false },
  { path: '/console', name: '运行工作台', description: '管理节点连接、账户域、世界域、角色能力与跨世界活动回执。', index: false },
] as const

export const missing = { path: '/404', name: '找不到这个页面', description: '从世界目录重新开始探索。', index: false }
export type Page = (typeof pages)[number] | typeof missing

export function pageFor(pathname: string): Page {
  const path = pathname.replace(/\/+$/, '') || '/'
  return pages.find(page => page.path === path) ?? missing
}
export function pageTitle(page: Page) {
  return page.name + ' · WRP'
}
