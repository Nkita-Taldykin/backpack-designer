import fontkit from '@pdf-lib/fontkit'
import ExcelJS from 'exceljs'
import { PDFDocument, rgb } from 'pdf-lib'

export type SheetRow = {
  name: string
  areaM2: string
  weightKg: string
  cost: string
  note: string
}

export async function pdfFromLines(lines: string[], fontBytes: Uint8Array): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  doc.registerFontkit(fontkit)
  const font = await doc.embedFont(fontBytes, { subset: true })
  let page = doc.addPage([595.28, 841.89])
  let y = 800
  for (const line of lines) {
    const text = line.length > 0 ? line : ' '
    if (y < 48) {
      page = doc.addPage([595.28, 841.89])
      y = 800
    }
    page.drawText(text.slice(0, 180), { x: 48, y, size: 11, font, color: rgb(0.12, 0.1, 0.08) })
    y -= 16
  }
  return doc.save()
}

export async function workbookFromRows(rows: SheetRow[]): Promise<Uint8Array> {
  const book = new ExcelJS.Workbook()
  book.creator = 'Backpack Designer'
  const sheet = book.addWorksheet('Ведомость')
  sheet.addRow(['Название', 'Площадь, м²', 'Вес, кг', 'Оценка', 'Заметка'])
  for (const row of rows) {
    sheet.addRow([row.name, row.areaM2, row.weightKg, row.cost, row.note])
  }
  sheet.columns.forEach((column) => {
    column.width = 22
  })
  const buffer = await book.xlsx.writeBuffer()
  return new Uint8Array(buffer)
}
