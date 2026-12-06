import { innerBox } from './cavity.ts'
import { itemVolumeLiters, packReport } from './fit.ts'
import { estimateMaterials } from './materials.ts'
import { volumeLiters, type ProjectFile } from './project.ts'

export type BomRow = {
  name: string
  areaM2: string
  weightKg: string
  cost: string
  note: string
}

export type ExportPack = {
  title: string
  lines: string[]
  rows: BomRow[]
}

const CATEGORY: Record<ProjectFile['product']['category'], string> = {
  backpack: 'Рюкзак',
  bag: 'Сумка',
  'toiletry-kit': 'Несессер',
}

/** Russian factory summary. Numbers stay in centimeters and liters. */
export function buildExportPack(project: ProjectFile, shellLiters: number | null): ExportPack {
  const product = project.product
  const boxLiters = volumeLiters(product.widthCm, product.heightCm, product.depthCm)
  const liters = shellLiters && shellLiters > 0 ? shellLiters : boxLiters
  const materials = estimateMaterials(product.panels, product.elements)
  const cavity = innerBox(product.widthCm, product.heightCm, product.depthCm)
  const fit = packReport(project.fit.items, { ...cavity, liters: shellLiters && shellLiters > 0 ? shellLiters : cavity.liters }, project.fit)
  const lines = [
    `${CATEGORY[product.category]}`,
    `Размеры: ${product.widthCm.toFixed(1)} × ${product.heightCm.toFixed(1)} × ${product.depthCm.toFixed(1)} см`,
    `Объём: ${liters.toFixed(1)} л`,
    `Вес материалов: ${materials.weightKg.toFixed(2)} кг`,
    `Оценка стоимости: ${materials.cost.toFixed(0)}`,
    '',
    'Панели',
    ...product.panels.map((panel) => `${panel.name}: ${panel.material}, толщина ${panel.thicknessCm.toFixed(2)} см, припуск ${panel.seamAllowanceCm.toFixed(1)} см`),
    '',
    'Элементы',
    ...(product.elements.length === 0
      ? ['Нет элементов.']
      : product.elements.map(
          (item) =>
            `${item.name}: ${item.widthCm.toFixed(1)} × ${item.heightCm.toFixed(1)} × ${item.depthCm.toFixed(1)} см, ${item.placement === 'inside' ? 'внутри' : 'снаружи'}`,
        )),
    '',
    'Проверка вместимости',
    `Занято ${fit.usedLiters.toFixed(1)} л, свободно ${fit.freeLiters.toFixed(1)} л, заполнение ${fit.fillPercent.toFixed(0)}%.`,
    ...(fit.items.length === 0 ? ['Вещи не поставлены.'] : fit.items.map((item) => {
      const source = project.fit.items.find((entry) => entry.id === item.id)
      const volume = source ? itemVolumeLiters(source).toFixed(2) : '0'
      return `${source?.name ?? item.id}: ${volume} л. ${item.report.note}`
    })),
  ]
  const rows: BomRow[] = materials.lines.map((line) => ({
    name: line.name,
    areaM2: line.areaM2.toFixed(3),
    weightKg: line.weightKg.toFixed(3),
    cost: line.cost.toFixed(0),
    note: line.difficulty,
  }))
  return { title: 'Конструктор рюкзака', lines, rows }
}
