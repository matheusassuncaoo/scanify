import { officeFile } from '../export/props.ts'

/** Geradores mínimos de XLSX e PPTX. */
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
const OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006'
export const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
export const PPTX_TYPE = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'

// oxlint-disable-next-line no-control-regex
export const escapeXml = (text: string) => text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const rels = (list: [id: string, type: string, target: string][]) =>
  `${HEAD}<Relationships xmlns="${PACKAGE}/relationships">${list.map(([id, type, target]) => `<Relationship Id="${id}" Type="${OFFICE}/${type}" Target="${target}"/>`).join('')}</Relationships>`
const types = (defaults: [string, string][], overrides: [string, string][]) =>
  `${HEAD}<Types xmlns="${PACKAGE}/content-types">${defaults.map(([e, t]) => `<Default Extension="${e}" ContentType="${t}"/>`).join('')}${overrides.map(([p, t]) => `<Override PartName="${p}" ContentType="${t}"/>`).join('')}</Types>`
const BASE: [string, string][] = [['rels', 'application/vnd.openxmlformats-package.relationships+xml'], ['xml', 'application/xml']]

const columnName = (index: number): string => (index >= 26 ? columnName(Math.floor(index / 26) - 1) : '') + String.fromCharCode(65 + (index % 26))

/** Só vira número o que é inequívoco: "1.850,00", "150,00" ou "42". CPF, CEP e zeros à esquerda ficam texto. */
export function parseNumber(text: string): number | null {
  const clean = text.trim().replace(/^(R|US)?\$\s*/, '')
  if (/^-?(\d{1,3}(\.\d{3})+|\d+),\d{1,4}$/.test(clean)) return Number(clean.replace(/\./g, '').replace(',', '.'))
  // Formato americano, só quando não há dúvida: 1,850.00 ou 150.00.
  if (/^-?(\d{1,3}(,\d{3})+|\d+)\.\d{2}$/.test(clean)) return Number(clean.replace(/,/g, ''))
  if (/^-?(0|[1-9]\d{0,8})$/.test(clean)) return Number(clean)
  return null
}

export function buildXlsx(sheets: { name: string; rows: string[][] }[]): Blob {
  const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
  const files = sheets.map(({ rows }, index) => {
    const widths = rows.reduce<number[]>((acc, row) => { row.forEach((cell, i) => { acc[i] = Math.min(60, Math.max(acc[i] ?? 8, cell.length + 2)) }); return acc }, [])
    const body = rows.map((row, r) => `<row r="${r + 1}">${row.map((cell, c) => {
      if (!cell) return ''
      const ref = `${columnName(c)}${r + 1}`
      const number = parseNumber(cell)
      return number === null ? `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(cell)}</t></is></c>` : `<c r="${ref}"${/[.,]/.test(cell) ? ' s="1"' : ''}><v>${number}</v></c>`
    }).join('')}</row>`).join('')
    const columns = widths.length ? `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : ''
    return { name: `xl/worksheets/sheet${index + 1}.xml`, data: `${HEAD}<worksheet xmlns="${main}">${columns}<sheetData>${body}</sheetData></worksheet>` }
  })
  return officeFile([
    { name: '[Content_Types].xml', data: types(BASE, [['/xl/workbook.xml', `${XLSX_TYPE}.main+xml`], ['/xl/styles.xml', 'application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml'], ...sheets.map((_, i): [string, string] => [`/xl/worksheets/sheet${i + 1}.xml`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml'])]) },
    { name: '_rels/.rels', data: rels([['rId1', 'officeDocument', 'xl/workbook.xml']]) },
    { name: 'xl/workbook.xml', data: `${HEAD}<workbook xmlns="${main}" xmlns:r="${OFFICE}"><sheets>${sheets.map((s, i) => `<sheet name="${escapeXml(s.name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', data: rels([...sheets.map((_, i): [string, string, string] => [`rId${i + 1}`, 'worksheet', `worksheets/sheet${i + 1}.xml`]), ['rIdS', 'styles', 'styles.xml']]) },
    { name: 'xl/styles.xml', data: `${HEAD}<styleSheet xmlns="${main}"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>` },
    ...files,
  ], XLSX_TYPE)
}

export type SlideImage = { jpeg: Uint8Array; width: number; height: number; text: string }

/** Um slide por página: a imagem fiel da página, com o texto nas anotações alternativas da figura. */
export function buildPptx(slides: SlideImage[]): Blob {
  const P = 'http://schemas.openxmlformats.org/presentationml/2006/main', A = 'http://schemas.openxmlformats.org/drawingml/2006/main'
  const ns = `xmlns:a="${A}" xmlns:r="${OFFICE}" xmlns:p="${P}"`
  const first = slides[0]
  const long = 12192000
  const cx = Math.round(first.width >= first.height ? long : (long * first.width) / first.height)
  const cy = Math.round(first.width >= first.height ? (long * first.height) / first.width : long)
  const tree = (content = '') => `<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${content}</p:spTree></p:cSld>`
  const fill = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'
  const line = `<a:ln w="6350">${fill}</a:ln>`
  const color = (name: string, hex: string) => `<a:${name}><a:srgbClr val="${hex}"/></a:${name}>`
  const theme = `${HEAD}<a:theme xmlns:a="${A}" name="Scanify"><a:themeElements><a:clrScheme name="Scanify">${[['dk1', '000000'], ['lt1', 'FFFFFF'], ['dk2', '17212B'], ['lt2', 'F2F2F7'], ['accent1', '087D78'], ['accent2', '1B3FAE'], ['accent3', 'C46A00'], ['accent4', '7A3FA0'], ['accent5', '1F9D6B'], ['accent6', 'D0281E'], ['hlink', '087D78'], ['folHlink', '66666C']].map(([n, h]) => color(n, h)).join('')}</a:clrScheme><a:fontScheme name="Scanify">${['major', 'minor'].map((k) => `<a:${k}Font><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:${k}Font>`).join('')}</a:fontScheme><a:fmtScheme name="Scanify"><a:fillStyleLst>${fill.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${line.repeat(3)}</a:lnStyleLst><a:effectStyleLst>${'<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${fill.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`
  const mime = 'application/vnd.openxmlformats-officedocument.presentationml'
  return officeFile([
    { name: '[Content_Types].xml', data: types([...BASE, ['jpg', 'image/jpeg']], [['/ppt/presentation.xml', `${mime}.presentation.main+xml`], ['/ppt/slideMasters/slideMaster1.xml', `${mime}.slideMaster+xml`], ['/ppt/slideLayouts/slideLayout1.xml', `${mime}.slideLayout+xml`], ['/ppt/theme/theme1.xml', 'application/vnd.openxmlformats-officedocument.theme+xml'], ...slides.map((_, i): [string, string] => [`/ppt/slides/slide${i + 1}.xml`, `${mime}.slide+xml`])]) },
    { name: '_rels/.rels', data: rels([['rId1', 'officeDocument', 'ppt/presentation.xml']]) },
    { name: 'ppt/presentation.xml', data: `${HEAD}<p:presentation ${ns}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rIdM"/></p:sldMasterIdLst><p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 1}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${cx}" cy="${cy}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>` },
    { name: 'ppt/_rels/presentation.xml.rels', data: rels([['rIdM', 'slideMaster', 'slideMasters/slideMaster1.xml'], ['rIdT', 'theme', 'theme/theme1.xml'], ...slides.map((_, i): [string, string, string] => [`rId${i + 1}`, 'slide', `slides/slide${i + 1}.xml`])]) },
    { name: 'ppt/theme/theme1.xml', data: theme },
    { name: 'ppt/slideMasters/slideMaster1.xml', data: `${HEAD}<p:sldMaster ${ns}>${tree()}<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>` },
    { name: 'ppt/slideMasters/_rels/slideMaster1.xml.rels', data: rels([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'], ['rId2', 'theme', '../theme/theme1.xml']]) },
    { name: 'ppt/slideLayouts/slideLayout1.xml', data: `${HEAD}<p:sldLayout ${ns} type="blank">${tree()}</p:sldLayout>` },
    { name: 'ppt/slideLayouts/_rels/slideLayout1.xml.rels', data: rels([['rId1', 'slideMaster', '../slideMasters/slideMaster1.xml']]) },
    ...slides.flatMap((slide, i) => {
      const scale = Math.min(cx / slide.width, cy / slide.height)
      const w = Math.round(slide.width * scale), h = Math.round(slide.height * scale)
      return [
        { name: `ppt/media/image${i + 1}.jpg`, data: slide.jpeg },
        { name: `ppt/slides/_rels/slide${i + 1}.xml.rels`, data: rels([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'], ['rId2', 'image', `../media/image${i + 1}.jpg`]]) },
        { name: `ppt/slides/slide${i + 1}.xml`, data: `${HEAD}<p:sld ${ns}>${tree(`<p:pic><p:nvPicPr><p:cNvPr id="2" name="Página ${i + 1}" descr="${escapeXml(slide.text.slice(0, 4000))}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${Math.round((cx - w) / 2)}" y="${Math.round((cy - h) / 2)}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`)}</p:sld>` },
      ]
    }),
  ], PPTX_TYPE)
}
