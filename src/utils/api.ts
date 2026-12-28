import type {
  CaseProject,
  ClosureConfig,
  CutoutSpec,
  ElectronicComponentDef,
  EnclosureConfig,
  PlacedComponent,
  PresetTemplate,
} from '../types';

export interface WorkspaceSnapshot {
  name: string;
  placements: PlacedComponent[];
  enclosure: EnclosureConfig;
  closure: ClosureConfig;
  customCutouts: CutoutSpec[];
  disabledAutoCutoutIds: string[];
}

export interface BootstrapResponse {
  components: ElectronicComponentDef[];
  projects: CaseProject[];
  presets: PresetTemplate[];
  workspace: WorkspaceSnapshot | null;
}

async function jsonRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const err = (await res.json()) as { error?: string };
      if (err?.error) msg = err.error;
    } catch {
      // Ignore parse error
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

export function fetchBootstrap(): Promise<BootstrapResponse> {
  return jsonRequest<BootstrapResponse>('/api/bootstrap');
}

export function createComponentApi(def: ElectronicComponentDef): Promise<ElectronicComponentDef> {
  return jsonRequest<ElectronicComponentDef>('/api/components', {
    method: 'POST',
    body: JSON.stringify(def),
  });
}

export function updateComponentApi(def: ElectronicComponentDef): Promise<ElectronicComponentDef> {
  return jsonRequest<ElectronicComponentDef>(`/api/components/${encodeURIComponent(def.id)}`, {
    method: 'PUT',
    body: JSON.stringify(def),
  });
}

export function resetComponentApi(id: string): Promise<ElectronicComponentDef> {
  return jsonRequest<ElectronicComponentDef>(`/api/components/${encodeURIComponent(id)}/reset`, {
    method: 'POST',
  });
}

export function deleteComponentApi(id: string): Promise<{ deleted: boolean; id: string }> {
  return jsonRequest(`/api/components/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function saveProjectApi(project: CaseProject): Promise<CaseProject> {
  return jsonRequest<CaseProject>('/api/projects', {
    method: 'POST',
    body: JSON.stringify(project),
  });
}

export function deleteProjectApi(id: string): Promise<{ deleted: boolean; id: string }> {
  return jsonRequest(`/api/projects/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function saveWorkspaceApi(snapshot: WorkspaceSnapshot): Promise<{ ok: boolean }> {
  return jsonRequest('/api/workspace', {
    method: 'PUT',
    body: JSON.stringify(snapshot),
  });
}
