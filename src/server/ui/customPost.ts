import type { JsonValue } from '@devvit/shared-types/json.js';

export type LighthousePostKind = 'panel' | 'dashboard';
export type LighthouseTargetKind = 'post' | 'comment';

export interface PanelPostData extends Record<string, JsonValue> {
  kind: 'panel';
  targetId: string;
  targetKind: LighthouseTargetKind;
}

export interface DashboardPostData extends Record<string, JsonValue> {
  kind: 'dashboard';
}

export type LighthousePostData = PanelPostData | DashboardPostData;

export function dashboardPostData(): DashboardPostData {
  return { kind: 'dashboard' };
}

export function panelPostData(targetId: string, targetKind: LighthouseTargetKind): PanelPostData {
  return { kind: 'panel', targetId, targetKind };
}

export function deriveRouteFromPostData(input: unknown): LighthousePostData {
  if (!isRecord(input)) {
    return dashboardPostData();
  }

  if (input.kind === 'panel' && typeof input.targetId === 'string') {
    return panelPostData(input.targetId, input.targetKind === 'comment' ? 'comment' : 'post');
  }

  if (input.kind === 'dashboard') {
    return dashboardPostData();
  }

  return dashboardPostData();
}

export function targetKindFromId(contentId: string): LighthouseTargetKind {
  return contentId.startsWith('t1_') ? 'comment' : 'post';
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === 'object' && input !== null;
}
