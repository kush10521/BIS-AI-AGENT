/* Domain API modules — every backend call the frontend makes. */

import {
  API_BASE,
  get,
  post,
  postForm,
  qs,
  saveAuditToken,
  getAuditToken,
  getSessionId,
  getSavedAuditIds,
} from './client'
import type {
  AgentRunResponse, ChatResponse, HealthResponse,
} from '../types/api'

/* ---- chat (Ask BIS) ---- */
export const chatApi = {
  send: (message: string, conversationId: string, language: string, signal?: AbortSignal) =>
    post<ChatResponse>('/chat', { message, conversation_id: conversationId, language }, 300000, signal),
}

/* ---- agent ---- */
export const agentApi = {
  run: (message: string, conversationId: string, language: string, signal?: AbortSignal) =>
    post<AgentRunResponse>('/agent/run', { message, conversation_id: conversationId, language }, 300000, signal),
}

/* ---- health ---- */
export const healthApi = {
  check: () => get<HealthResponse>('/health', 15000),
}

/* ---- standards ---- */
export const standardsApi = {
  detail: (isNumber: string) => get<any>(`/standards/${encodeURIComponent(isNumber)}`),
  qco: (isNumber: string) => get<any>(`/qco/${encodeURIComponent(isNumber)}`),
  scheme: (isNumber: string) => get<any>(`/schemes/${encodeURIComponent(isNumber)}`),
  tests: (isNumber: string) => get<any>(`/tests/${encodeURIComponent(isNumber)}`),
  labs: (isNumber: string) => get<any>(`/labs/${encodeURIComponent(isNumber)}`),
  search: (q: string, limit = 12) => get<any>(`/fe/standards/search${qs({ q, limit })}`),
  evidence: (documentId: string) => get<any>(`/evidence/${encodeURIComponent(documentId)}`),
}

/* ---- products ---- */
export const productsApi = {
  search: (q: string, limit = 12) => get<any>(`/fe/products/search${qs({ q, limit })}`),
  detail: (productId: string) => get<any>(`/fe/products/${encodeURIComponent(productId)}`),
}

/* ---- labs & offices ---- */
export const labsApi = {
  browse: (filters: { state?: string; city?: string; q?: string; limit?: number }) =>
    get<any>(`/fe/labs${qs(filters)}`),
  detail: (labId: string) => get<any>(`/fe/labs/${encodeURIComponent(labId)}`),
}

/* ---- hallmarking ---- */
export const hallmarkApi = {
  centres: (filters: { state?: string; city?: string; q?: string; status?: string; limit?: number }) =>
    get<any>(`/fe/hallmarking/centres${qs(filters)}`),
}

/* ---- browse (QCO / schemes / manuals) ---- */
export const browseApi = {
  qcos: (q = '') => get<any>(`/fe/qcos${qs({ q })}`),
  schemes: () => get<any>('/fe/schemes'),
  manuals: (q = '') => get<any>(`/fe/manuals${qs({ q })}`),
}

/* ---- evidence search ---- */
export const searchApi = {
  evidence: (query: string, topK = 10) =>
    post<any>('/search', { query, top_k: topK }, 300000),
}

/* ---- compliance (Phase 6) ---- */
export const complianceApi = {
  createAudit: async (productText: string) => {
    const res = await post<any>('/compliance/audit', { product_text: productText }, 120000)
    if (res?.audit_id && res?.access_token) {
      saveAuditToken(res.audit_id, res.access_token)
    }
    return res
  },
  upload: (auditId: string, file: File) => {
    const form = new FormData()
    form.append('file', file)
    return postForm<any>(`/compliance/audit/${auditId}/upload`, form, 120000)
  },
  process: (auditId: string) =>
    post<any>(`/compliance/audit/${auditId}/process`, { document_ids: [] }, 300000),
  analyze: (auditId: string) =>
    post<any>(`/compliance/audit/${auditId}/analyze`, undefined, 300000),
  result: (auditId: string) => get<any>(`/compliance/audit/${auditId}/result`),
  report: (auditId: string, fmt: 'json' | 'markdown' = 'json') =>
    get<any>(`/compliance/audit/${auditId}/report${qs({ fmt })}`),
  reportMarkdown: async (auditId: string) => {
    const token = getAuditToken(auditId)
    const headers: Record<string, string> = {
      'X-Session-ID': getSessionId(),
    }
    if (token) {
      headers['X-Audit-Token'] = token
      headers['Authorization'] = `Bearer ${token}`
    }
    const tokenQuery = token ? `&token=${encodeURIComponent(token)}` : ''
    const res = await fetch(`${API_BASE}/compliance/audit/${auditId}/report?fmt=markdown${tokenQuery}`, { headers })
    if (!res.ok) throw new Error('report not available or unauthorized')
    return res.text()
  },
  recheck: (auditId: string) =>
    post<any>(`/compliance/audit/${auditId}/recheck`, undefined, 300000),
  audit: (auditId: string) => get<any>(`/compliance/audit/${auditId}`),
  audits: () => {
    const saved = getSavedAuditIds()
    const q = saved.length ? qs({ audit_ids: saved.join(',') }) : ''
    return get<any>(`/compliance/audits${q}`)
  },
}
