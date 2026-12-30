import { zip } from './zip.ts'

type Entry = { name: string; data: Uint8Array | string }

/** Fecha um arquivo do Office com as datas de criação e modificação que Word, Excel e PowerPoint mostram em Propriedades. */
export function officeFile(files: Entry[], type: string, when = new Date()): Blob {
  const stamp = `${when.toISOString().slice(0, 19)}Z`
  const insert = ({ name, data }: Entry): Entry => {
    if (typeof data !== 'string') return { name, data }
    if (name === '[Content_Types].xml') return { name, data: data.replace('</Types>', '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>') }
    if (name === '_rels/.rels') return { name, data: data.replace('</Relationships>', '<Relationship Id="rIdCore" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>') }
    return { name, data }
  }
  return zip([...files.map(insert), {
    name: 'docProps/core.xml',
    data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:creator>Scanify</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${stamp}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${stamp}</dcterms:modified></cp:coreProperties>`,
  }], type, when)
}
