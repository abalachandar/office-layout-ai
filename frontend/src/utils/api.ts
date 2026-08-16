import axios from 'axios';
import type { LayoutPreferences, LayoutResponse } from '../types';

const api = axios.create({ baseURL: '/api' });

/**
 * Is the FastAPI backend up?
 *
 * The dev server proxies /api to localhost:8000. When nothing is listening
 * there, Vite answers with an opaque 500 — which looks identical to a real
 * server error and makes every button in the app appear broken. Checking
 * explicitly lets the UI say "start the backend" instead.
 */
export async function checkBackend(): Promise<boolean> {
  try {
    const res = await api.get('/health', { timeout: 4000 });
    return res.data?.status === 'ok';
  } catch {
    return false;
  }
}

export const BACKEND_DOWN_MESSAGE =
  'Cannot reach the backend API. Start it in a second terminal:  ' +
  'cd backend && source venv/bin/activate && uvicorn app.main:app --port 8000';

/** Turn an axios failure into something a human can act on. */
export function describeApiError(err: unknown): string {
  const e = err as {
    code?: string;
    message?: string;
    response?: { status?: number; data?: { detail?: unknown } };
  };

  // No response at all — connection refused, DNS, CORS.
  if (!e?.response) return BACKEND_DOWN_MESSAGE;

  const { status, data } = e.response;
  const detail = data?.detail;

  // FastAPI's own errors always carry a `detail`, so prefer it.
  if (Array.isArray(detail)) {
    const msgs = detail
      .map((item: { msg?: string }) => item.msg)
      .filter(Boolean)
      .join('; ');
    if (msgs) return msgs;
  } else if (typeof detail === 'string') {
    return detail;
  }

  // A 5xx with no `detail` body is almost always the dev proxy failing to
  // reach uvicorn rather than a real application error — Vite answers a dead
  // upstream with a bare 500, which is exactly what "all the buttons are
  // broken" looks like from the browser.
  if (status && status >= 500) return BACKEND_DOWN_MESSAGE;

  return e.message || `Request failed with status ${status}`;
}

export async function uploadDXF(
  file: File,
  prefs: LayoutPreferences,
): Promise<LayoutResponse> {
  const form = new FormData();
  form.append('file', file);

  const params = new URLSearchParams();
  params.set('headcount', String(prefs.headcount));
  params.set('meeting_rooms', String(prefs.meeting_rooms));
  params.set('has_pantry', String(prefs.has_pantry));
  params.set('has_reception', String(prefs.has_reception));
  params.set('has_phone_booths', String(prefs.has_phone_booths));
  params.set('phone_booth_count', String(prefs.phone_booth_count));
  params.set('has_wellness_room', String(prefs.has_wellness_room));
  params.set('has_server_room', String(prefs.has_server_room));
  params.set('has_collaboration_zones', String(prefs.has_collaboration_zones));
  params.set('executive_cabins', String(prefs.executive_cabins));
  params.set('open_desk_ratio', String(prefs.open_desk_ratio));
  params.set('design_style', prefs.design_style);
  params.set('density', prefs.density);
  params.set('layout_count', String(prefs.layout_count));

  const { data } = await api.post<LayoutResponse>(
    `/upload-dxf?${params.toString()}`,
    form,
  );
  return data;
}

export async function generateDemo(
  width: number,
  height: number,
  prefs: LayoutPreferences,
): Promise<LayoutResponse> {
  const params = new URLSearchParams();
  params.set('width', String(width));
  params.set('height', String(height));
  params.set('headcount', String(prefs.headcount));
  params.set('meeting_rooms', String(prefs.meeting_rooms));
  params.set('has_pantry', String(prefs.has_pantry));
  params.set('has_reception', String(prefs.has_reception));
  params.set('has_phone_booths', String(prefs.has_phone_booths));
  params.set('phone_booth_count', String(prefs.phone_booth_count));
  params.set('has_wellness_room', String(prefs.has_wellness_room));
  params.set('has_server_room', String(prefs.has_server_room));
  params.set('has_collaboration_zones', String(prefs.has_collaboration_zones));
  params.set('executive_cabins', String(prefs.executive_cabins));
  params.set('open_desk_ratio', String(prefs.open_desk_ratio));
  params.set('design_style', prefs.design_style);
  params.set('density', prefs.density);
  params.set('layout_count', String(prefs.layout_count));

  const { data } = await api.post<LayoutResponse>(
    `/generate-demo?${params.toString()}`,
  );
  return data;
}

export async function getMepReport(projectId: string) {
  const { data } = await api.get(`/projects/${projectId}/mep-report`);
  return data;
}
