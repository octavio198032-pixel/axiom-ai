export interface ApiErrorPayload {
  error?: string;
  message?: string;
  code?: string;
}

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  orgId: string;
  orgRole: 'owner' | 'admin' | 'developer' | 'reviewer' | 'viewer';
  preferredLang?: 'es' | 'en';
}

export interface AuthSession {
  token: string;
  user: AuthUser;
}

export interface WorkspaceAnalysis {
  projectId?: string;
  astGraph: { nodeCount: number; edgeCount: number; nodes: unknown[]; edges: unknown[] };
  sast: { passed: boolean; score: number; findings: Array<{ severity: string; rule: string; file?: string | null; plainSummary: string }> };
  proposal?: { id: string; riskLevel: string; status?: string };
  [key: string]: unknown;
}

export class ApiRequestError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

export async function requestJson<T>(baseUrl: string, path: string, init: RequestInit = {}): Promise<T> {
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const response = await fetch(new URL(path.replace(/^\//, ''), base), init);
  const payload = await response.json().catch(() => ({})) as T & ApiErrorPayload;
  if (!response.ok) {
    throw new ApiRequestError(payload.error || payload.message || `HTTP ${response.status}`, response.status, payload.code);
  }
  return payload;
}
