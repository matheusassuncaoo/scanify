/** Escritor ZIP mínimo (sem compressão), suficiente para DOCX e pacotes de JPG. */
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c
})

export function crc32(bytes: Uint8Array) {
  let c = 0xffffffff
  for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/** Data e hora no formato do ZIP, no fuso do aparelho. O formato começa em 1980. */
export function dosTime(when: Date): [time: number, date: number] {
  const year = Math.min(2107, Math.max(1980, when.getFullYear()))
  return [when.getHours() << 11 | when.getMinutes() << 5 | when.getSeconds() >> 1, year - 1980 << 9 | when.getMonth() + 1 << 5 | when.getDate()]
}

export function zip(files: { name: string; data: Uint8Array | string }[], type = 'application/zip', when = new Date()): Blob {
  const [time, date] = dosTime(when)
  const encoder = new TextEncoder()
  const parts: Uint8Array<ArrayBuffer>[] = []
  const directory: Uint8Array<ArrayBuffer>[] = []
  let offset = 0
  for (const file of files) {
    const name = encoder.encode(file.name)
    const data = typeof file.data === 'string' ? encoder.encode(file.data) : new Uint8Array(file.data)
    const common = new DataView(new ArrayBuffer(26))
    common.setUint16(0, 20, true)
    common.setUint16(2, 0x0800, true) // nomes em UTF-8
    common.setUint16(6, time, true)
    common.setUint16(8, date, true)
    common.setUint32(10, crc32(data), true)
    common.setUint32(14, data.length, true)
    common.setUint32(18, data.length, true)
    common.setUint16(22, name.length, true)
    const shared = new Uint8Array(common.buffer)
    parts.push(new Uint8Array([0x50, 0x4b, 3, 4]), shared, name, data)
    const tail = new DataView(new ArrayBuffer(14))
    tail.setUint32(10, offset, true)
    directory.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0]), shared, new Uint8Array(tail.buffer), name)
    offset += 30 + name.length + data.length
  }
  const size = directory.reduce((sum, part) => sum + part.length, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, files.length, true)
  end.setUint16(10, files.length, true)
  end.setUint32(12, size, true)
  end.setUint32(16, offset, true)
  return new Blob([...parts, ...directory, end.buffer], { type })
}
