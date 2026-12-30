import type { Para } from '../convert/layout.ts'
import { officeFile } from './props.ts'

const escape = (text: string) =>
  // oxlint-disable-next-line no-control-regex
  text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const NS = 'http://schemas.openxmlformats.org'
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
export const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

function paragraph({ text, size, bold }: Para) {
  const look = size || bold ? `<w:rPr>${bold ? '<w:b/>' : ''}${size ? `<w:sz w:val="${size * 2}"/>` : ''}</w:rPr>` : ''
  const runs = text.split('\t').map((part, i) => `${i ? '<w:tab/>' : ''}<w:t xml:space="preserve">${escape(part)}</w:t>`).join('')
  return `<w:p><w:pPr><w:spacing w:after="80"/></w:pPr><w:r>${look}${runs}</w:r></w:p>`
}

/** Word com texto editável, uma página por folha. Não reproduz o layout original. */
export function buildDocx(pages: (string | Para[])[]): Blob {
  const body = pages.map((page, index) => (index ? '<w:p><w:r><w:br w:type="page"/></w:r></w:p>' : '')
    + (typeof page === 'string' ? page.split('\n').map((text) => ({ text })) : page).map(paragraph).join('')).join('')
  return officeFile([
    { name: '[Content_Types].xml', data: `${HEAD}<Types xmlns="${NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${DOCX_TYPE}.main+xml"/></Types>` },
    { name: '_rels/.rels', data: `${HEAD}<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${NS}/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>` },
    { name: 'word/document.xml', data: `${HEAD}<w:document xmlns:w="${NS}/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr></w:body></w:document>` },
  ], DOCX_TYPE)
}
