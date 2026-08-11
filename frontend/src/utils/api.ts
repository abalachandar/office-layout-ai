import axios from 'axios';
import type { LayoutPreferences, LayoutResponse } from '../types';

const api = axios.create({ baseURL: '/api' });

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
