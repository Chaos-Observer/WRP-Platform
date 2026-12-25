import { worldManifest } from '../../worlds/manifest'
/** Catalogue ids are stable local routes, never peer identities or runtime status. */
export const playable = [
  {
    id: 'pelagos',
    name: '沧海环礁',
    tag: '海岛调查',
    description: '探索种子地形，修复三处海岸栖息地。',
    access: '本地重放 · 可用账户协作',
    manifest: worldManifest('pelagos'),
  },
  {
    id: 'alpine',
    name: '北岭气象站',
    tag: '协作观测',
    description: '校准雪场仪器，返回基站汇总读数。',
    access: '本地体验 · 可连接协作节点',
    manifest: worldManifest('alpine'),
  },
  {
    id: 'helios',
    name: '赫利俄斯前哨',
    tag: '采集建造',
    description: '沿海岸采集三件样本，点亮信标。',
    access: '本地体验 · 可连接共同世界',
    manifest: worldManifest('helios'),
  },
  {
    id: 'orbital-city',
    name: '曙光轨道城',
    tag: '程序化轨道城',
    description: '在固定种子生成的轨道城市中选择居住环、港口或实验穹顶。',
    access: '3D 预览 · 可连接 DomainInstance',
    manifest: worldManifest('orbital-city'),
  },
] as const

export const concepts = [
  {
    id: 'aurora',
    name: '曙光轨道站',
    tag: '协作生存',
    description: '交换物资，协力维持边境空间站的运行。',
    glyph: '◉',
    creative: false,
  },
  {
    id: 'library',
    name: '群星档案馆',
    tag: '故事共创',
    description: '与伙伴和 AI 一起书写不同星系的故事。',
    glyph: '✦',
    creative: true,
  },
  {
    id: 'garden',
    name: '潮汐花园',
    tag: '生态共创',
    description: '设计一片由访客持续照料的潮间带。',
    glyph: '✺',
    creative: true,
  },
] as const

export type Playable = (typeof playable)[number]
export type Entry = Playable | (typeof concepts)[number]
export const filters = [
  { id: 'all', label: '全部世界' },
  { id: 'play', label: '3D 场景' },
  { id: 'creative', label: '适合共创' },
  { id: 'online', label: '正在运行' },
] as const
export type Filter = (typeof filters)[number]['id']

export function selectWorlds(filter: Filter, text: string): Entry[] {
  const pattern = text.trim().toLowerCase()
  if (filter === 'online') return []
  const candidates: Entry[] = [...playable, ...concepts]
  return candidates.filter((entry) => {
    if (filter === 'play' && !('access' in entry)) return false
    if (filter === 'creative' && !('creative' in entry && entry.creative)) return false
    return [entry.id, entry.name, entry.description, entry.tag].some((field) =>
      field.toLowerCase().includes(pattern),
    )
  })
}
