import { apiRequest } from './server'

/** 后端返回的结构化条件；字段缺失表示该条件未识别。 */
export interface AiNumericRange {
  min?: number | null
  max?: number | null
}

export interface AiQueryFilters {
  district?: string | null
  brand?: string | null
  branchType?: 'branch' | 'atm' | 'all' | null
  serviceTypes?: string[]
  openingHours?: {
    weekend?: boolean
    holiday?: boolean
  } | null
  priceRange?: AiNumericRange | null
  yearRange?: AiNumericRange | null
}

export interface AiQueryResponse {
  filters: AiQueryFilters
  explanation: string
  confidence: number
  engine: 'rule' | 'llm'
  unsupported: string[]
}

/** 一句话解析为结构化条件；失败由调用方保留原筛选。 */
export function parseAiQuery(text: string): Promise<AiQueryResponse> {
  return apiRequest<AiQueryResponse>('/ai/query', {
    method: 'POST',
    body: JSON.stringify({ text }),
  })
}
