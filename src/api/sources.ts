export interface SourceRow {
  code: string
  name: string
  type: string
  storagePolicy: string
  license: string
  crawlPolicy: string
  rateLimitQps: number
  notes: string
  enabled: boolean
}

export interface SourceAuditSummary {
  total: number
  allowed: number
  blocked: number
  lastAt: string | null
}

export interface SourcesPayload {
  total: number
  categoryCount: number
  byType: Record<string, number>
  byStoragePolicy: Record<string, number>
  sources: SourceRow[]
  audit: SourceAuditSummary
}

export async function fetchSources(): Promise<SourcesPayload | null> {
  try {
    const response = await fetch('/api/v1/sources')
    if (!response.ok) return null
    const body = (await response.json()) as { data?: SourcesPayload }
    return body.data ?? null
  } catch {
    return null
  }
}
