import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

const ZIP_EOCD_SIGNATURE = 0x06054b50
const ZIP_CENTRAL_DIRECTORY_SIGNATURE = 0x02014b50
const ZIP_LOCAL_FILE_SIGNATURE = 0x04034b50

function normalizeString(value) {
  return typeof value === 'string' ? value.trim() : ''
}

export function normalizeStatementHeader(value) {
  return normalizeString(value)
    .replace(/^\uFEFF/, '')
    .replace(/^"(.*)"$/, '$1')
    .replace(/[\s-]/g, '_')
    .toLowerCase()
}

function parseCsvLine(line) {
  const values = []
  let current = ''
  let inQuotes = false

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index]
    const next = line[index + 1]

    if (char === '"' && inQuotes && next === '"') {
      current += '"'
      index += 1
      continue
    }

    if (char === '"') {
      inQuotes = !inQuotes
      continue
    }

    if (char === ',' && !inQuotes) {
      values.push(current)
      current = ''
      continue
    }

    current += char
  }

  values.push(current)
  return values.map((value) => normalizeString(value))
}

function parseDelimitedMatrix(source) {
  const lines = normalizeString(source).split(/\r?\n/).filter((line) => normalizeString(line))
  if (lines.length === 0) {
    return []
  }

  const delimiter = lines[0].includes('\t') ? '\t' : ','
  const parseLine = delimiter === '\t'
    ? (line) => line.split('\t').map((value) => normalizeString(value))
    : parseCsvLine
  return lines.map(parseLine)
}

export function parseDelimitedRows(source) {
  return rowsToObjects(parseDelimitedMatrix(source))
}

function parseDelimitedHeaderColumns(source) {
  return (parseDelimitedMatrix(source)[0] ?? []).map(normalizeStatementHeader).filter(Boolean)
}

function stripHtmlTags(value) {
  return decodeXml(value.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, ' '))
}

function parseHtmlTableMatrix(source) {
  return [...source.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)]
    .map((rowMatch) => [...rowMatch[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)]
      .map((cellMatch) => normalizeString(stripHtmlTags(cellMatch[1]))))
    .filter((row) => row.some(Boolean))
}

function decodeSpreadsheetText(buffer) {
  if (buffer.length >= 2 && buffer[0] === 0xFF && buffer[1] === 0xFE) {
    return buffer.subarray(2).toString('utf16le')
  }

  return buffer.toString('utf8')
}

function isOleCompoundDocument(buffer) {
  return buffer.length >= 8
    && buffer[0] === 0xD0
    && buffer[1] === 0xCF
    && buffer[2] === 0x11
    && buffer[3] === 0xE0
    && buffer[4] === 0xA1
    && buffer[5] === 0xB1
    && buffer[6] === 0x1A
    && buffer[7] === 0xE1
}

function parseLegacyXlsRows(filePath) {
  const buffer = fs.readFileSync(filePath)
  if (isOleCompoundDocument(buffer)) {
    throw new Error('legacy binary .xls is not supported; convert the sample to .xlsx, .csv, or .txt')
  }

  const source = decodeSpreadsheetText(buffer)
  if (/<tr\b/i.test(source) && /<t[dh]\b/i.test(source)) {
    return parseHtmlTableMatrix(source)
  }

  return parseDelimitedMatrix(source)
}

function rowsToObjects(rows) {
  const headers = (rows[0] ?? []).map(normalizeStatementHeader)
  return rows.slice(1).map((row) => {
    return Object.fromEntries(headers.map((header, index) => [header, normalizeString(row[index])]))
  })
}

function findEndOfCentralDirectory(buffer) {
  const minOffset = Math.max(0, buffer.length - 0xFFFF - 22)

  for (let offset = buffer.length - 22; offset >= minOffset; offset -= 1) {
    if (buffer.readUInt32LE(offset) === ZIP_EOCD_SIGNATURE) {
      return offset
    }
  }

  throw new Error('XLSX 文件缺少 ZIP 中央目录')
}

function normalizeZipPath(value) {
  return normalizeString(value).replace(/\\/g, '/').replace(/^\/+/, '')
}

function readZipEntries(buffer) {
  const eocdOffset = findEndOfCentralDirectory(buffer)
  const centralDirectorySize = buffer.readUInt32LE(eocdOffset + 12)
  const centralDirectoryOffset = buffer.readUInt32LE(eocdOffset + 16)
  const entries = new Map()
  let offset = centralDirectoryOffset
  const centralDirectoryEnd = centralDirectoryOffset + centralDirectorySize

  while (offset < centralDirectoryEnd) {
    if (buffer.readUInt32LE(offset) !== ZIP_CENTRAL_DIRECTORY_SIGNATURE) {
      throw new Error('XLSX 文件中央目录格式不正确')
    }

    const flags = buffer.readUInt16LE(offset + 8)
    const method = buffer.readUInt16LE(offset + 10)
    const compressedSize = buffer.readUInt32LE(offset + 20)
    const fileNameLength = buffer.readUInt16LE(offset + 28)
    const extraLength = buffer.readUInt16LE(offset + 30)
    const commentLength = buffer.readUInt16LE(offset + 32)
    const localHeaderOffset = buffer.readUInt32LE(offset + 42)
    const name = buffer
      .subarray(offset + 46, offset + 46 + fileNameLength)
      .toString((flags & 0x0800) === 0x0800 ? 'utf8' : 'utf8')

    entries.set(normalizeZipPath(name), {
      compressedSize,
      localHeaderOffset,
      method
    })

    offset += 46 + fileNameLength + extraLength + commentLength
  }

  return entries
}

function readZipEntry(buffer, entries, entryName) {
  const entry = entries.get(normalizeZipPath(entryName))
  if (!entry) {
    return null
  }

  const localOffset = entry.localHeaderOffset
  if (buffer.readUInt32LE(localOffset) !== ZIP_LOCAL_FILE_SIGNATURE) {
    throw new Error(`XLSX 文件条目 ${entryName} 本地头格式不正确`)
  }

  const fileNameLength = buffer.readUInt16LE(localOffset + 26)
  const extraLength = buffer.readUInt16LE(localOffset + 28)
  const dataStart = localOffset + 30 + fileNameLength + extraLength
  const compressed = buffer.subarray(dataStart, dataStart + entry.compressedSize)

  if (entry.method === 0) {
    return compressed
  }

  if (entry.method === 8) {
    return zlib.inflateRawSync(compressed)
  }

  throw new Error(`XLSX 文件条目 ${entryName} 使用了不支持的压缩方式 ${entry.method}`)
}

function readZipText(buffer, entries, entryName) {
  const content = readZipEntry(buffer, entries, entryName)
  return content ? content.toString('utf8') : ''
}

function decodeXml(value) {
  return normalizeString(value).replace(/&(#x?[0-9a-fA-F]+|amp|lt|gt|quot|apos);/g, (match, entity) => {
    if (entity === 'amp') return '&'
    if (entity === 'lt') return '<'
    if (entity === 'gt') return '>'
    if (entity === 'quot') return '"'
    if (entity === 'apos') return "'"

    if (entity.startsWith('#x')) {
      return String.fromCodePoint(Number.parseInt(entity.slice(2), 16))
    }

    if (entity.startsWith('#')) {
      return String.fromCodePoint(Number.parseInt(entity.slice(1), 10))
    }

    return match
  })
}

function getXmlAttribute(source, name) {
  const match = source.match(new RegExp(`(?:^|\\s)${name.replace(':', '\\:')}=["']([^"']*)["']`))
  return match ? decodeXml(match[1]) : ''
}

function joinZipTarget(baseDirectory, target) {
  const normalizedTarget = normalizeZipPath(target)
  if (!normalizedTarget) {
    return ''
  }
  if (target.startsWith('/')) {
    return normalizedTarget
  }
  return normalizeZipPath(path.posix.normalize(`${baseDirectory}/${normalizedTarget}`))
}

function resolveFirstWorksheetPath(buffer, entries) {
  const workbookXml = readZipText(buffer, entries, 'xl/workbook.xml')
  const workbookRelsXml = readZipText(buffer, entries, 'xl/_rels/workbook.xml.rels')
  const firstSheetTag = workbookXml.match(/<sheet\b[^>]*>/)?.[0] ?? ''
  const relationshipId = getXmlAttribute(firstSheetTag, 'r:id')

  if (relationshipId && workbookRelsXml) {
    const relationshipTags = [...workbookRelsXml.matchAll(/<Relationship\b[^>]*>/g)].map((match) => match[0])
    const relationshipTag = relationshipTags.find((tag) => getXmlAttribute(tag, 'Id') === relationshipId) ?? ''
    const target = getXmlAttribute(relationshipTag, 'Target')
    const worksheetPath = joinZipTarget('xl', target)
    if (worksheetPath && entries.has(worksheetPath)) {
      return worksheetPath
    }
  }

  return entries.has('xl/worksheets/sheet1.xml') ? 'xl/worksheets/sheet1.xml' : ''
}

function parseSharedStrings(xml) {
  if (!xml) {
    return []
  }

  return [...xml.matchAll(/<si\b[\s\S]*?<\/si>/g)].map((match) => {
    const texts = [...match[0].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((textMatch) => decodeXml(textMatch[1]))
    return texts.join('')
  })
}

function columnReferenceToIndex(reference) {
  const column = normalizeString(reference).match(/[A-Z]+/i)?.[0]?.toUpperCase() ?? ''
  let index = 0

  for (const char of column) {
    index = index * 26 + char.charCodeAt(0) - 64
  }

  return Math.max(0, index - 1)
}

function readCellText(cellBody, cellType, sharedStrings) {
  if (cellType === 'inlineStr') {
    return [...cellBody.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((match) => decodeXml(match[1])).join('')
  }

  const rawValue = cellBody.match(/<v\b[^>]*>([\s\S]*?)<\/v>/)?.[1] ?? ''
  const value = decodeXml(rawValue)

  if (cellType === 's') {
    const sharedStringIndex = Number.parseInt(value, 10)
    return Number.isInteger(sharedStringIndex) ? normalizeString(sharedStrings[sharedStringIndex]) : ''
  }

  return value
}

function parseWorksheetRows(xml, sharedStrings) {
  const rows = []

  for (const rowMatch of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const values = []
    for (const cellMatch of rowMatch[1].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
      const attributes = cellMatch[1]
      const reference = getXmlAttribute(attributes, 'r')
      const cellType = getXmlAttribute(attributes, 't')
      const cellIndex = reference ? columnReferenceToIndex(reference) : values.length
      values[cellIndex] = readCellText(cellMatch[2], cellType, sharedStrings)
    }

    const normalizedValues = values.map((value) => normalizeString(value))
    if (normalizedValues.some(Boolean)) {
      rows.push(normalizedValues)
    }
  }

  return rows
}

function parseXlsxRows(filePath) {
  const buffer = fs.readFileSync(filePath)
  const entries = readZipEntries(buffer)
  const worksheetPath = resolveFirstWorksheetPath(buffer, entries)

  if (!worksheetPath) {
    throw new Error('XLSX 文件缺少第一张工作表')
  }

  const sharedStrings = parseSharedStrings(readZipText(buffer, entries, 'xl/sharedStrings.xml'))
  return parseWorksheetRows(readZipText(buffer, entries, worksheetPath), sharedStrings)
}

export function parseStatementHeaderColumnsFromFile(filePath) {
  const extension = path.extname(filePath).toLowerCase()

  if (extension === '.xlsx') {
    return (parseXlsxRows(filePath)[0] ?? []).map(normalizeStatementHeader).filter(Boolean)
  }
  if (extension === '.xls') {
    return (parseLegacyXlsRows(filePath)[0] ?? []).map(normalizeStatementHeader).filter(Boolean)
  }

  return parseDelimitedHeaderColumns(fs.readFileSync(filePath, 'utf8'))
}

export function loadStatementRowsFromFile(filePath) {
  const extension = path.extname(filePath).toLowerCase()

  if (extension === '.xlsx') {
    return rowsToObjects(parseXlsxRows(filePath))
  }
  if (extension === '.xls') {
    return rowsToObjects(parseLegacyXlsRows(filePath))
  }

  return parseDelimitedRows(fs.readFileSync(filePath, 'utf8'))
}
