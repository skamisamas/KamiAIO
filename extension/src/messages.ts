// Thông điệp nội bộ plugin: page (world MAIN) ⇄ content ⇄ background.
import type { PlayState } from './logic.ts';

export const PAGE = 'kami-page';
export const CONTENT = 'kami-content';
export const PORT_NAME = 'kami-bandlab';

/** page → content (window.postMessage) → background (Port) */
export type FromPage =
  | { source: typeof PAGE; type: 'ready'; studio: boolean }
  | { source: typeof PAGE; type: 'transport'; state: PlayState }
  | { source: typeof PAGE; type: 'result'; id: string; ok: boolean; error?: string };

/** background → content (Port) */
export type FromBackground =
  | { type: 'file-begin'; id: string; size: number }
  | { type: 'file-chunk'; id: string; offset: number; data: string }
  | { type: 'command'; id: string; command: string; args?: Record<string, unknown> };

/** content → page (window.postMessage; file là ArrayBuffer đã ghép) */
export interface ToPage {
  source: typeof CONTENT;
  type: 'command';
  id: string;
  command: string;
  args?: Record<string, unknown>;
  file?: ArrayBuffer;
}

/** popup ⇄ background (chrome.runtime.sendMessage) */
export type PopupRequest = { type: 'status' } | { type: 'setPort'; port: number };
export interface PopupStatus {
  agent: 'off' | 'connecting' | 'on';
  port: number;
  studioTabs: number;
  lastError?: string;
}
