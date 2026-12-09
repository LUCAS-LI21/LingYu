/** 解析 data/*.sql 中的 UPDATE poi_community 与 poi_field_source 插入，供盘点与重放复用。 */
import { readFileSync } from 'node:fs'

const ASSIGN = /^([a-z_]+)\s*=\s*([\s\S]+)$/

function splitAssignments(text) {
  const parts = []
  let current = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (ch === "'" && text[i + 1] === "'") {
      current += "''"
      i++
      continue
    }
    if (ch === "'") quoted = !quoted
    if (ch === ',' && !quoted) {
      parts.push(current.trim())
      current = ''
      continue
    }
    current += ch
  }
  if (current.trim()) parts.push(current.trim())
  return parts
}

function parseValue(raw) {
  const text = raw.trim()
  if (text.startsWith("'") && text.endsWith("'")) {
    return text.slice(1, -1).replace(/''/g, "'")
  }
  const num = Number(text)
  return Number.isFinite(num) ? num : text
}

/** 返回 [{ id, fields: { field: value } }]，跳过 updated_at。 */
export function parseUpdates(text) {
  const out = []
  const re = /UPDATE\s+poi_community\s+SET\s+([\s\S]*?)\s+WHERE\s+id\s*=\s*'([^']+)'\s*;/g
  let match
  while ((match = re.exec(text)) !== null) {
    const fields = {}
    for (const chunk of splitAssignments(match[1])) {
      const assign = chunk.match(ASSIGN)
      if (!assign) continue
      const [, field, raw] = assign
      if (field === 'updated_at') continue
      fields[field] = parseValue(raw)
    }
    out.push({ id: match[2], fields })
  }
  return out
}

/** 返回 Map，键 `${poiId}|${field}` → { source, sourceUrl }。 */
export function parseFieldSources(text) {
  const map = new Map()
  const re =
    /INSERT INTO poi_field_source \(poi_type, poi_id, field, source, source_url\)\s*VALUES\s*\('community',\s*'([^']+)',\s*'([^']+)',\s*'([^']*)',\s*'([^']*)'\)/g
  let match
  while ((match = re.exec(text)) !== null) {
    map.set(`${match[1]}|${match[2]}`, { source: match[3], sourceUrl: match[4] })
  }
  return map
}

export function readSqlSource(path) {
  const text = readFileSync(path, 'utf8')
  return { updates: parseUpdates(text), sources: parseFieldSources(text), text }
}
