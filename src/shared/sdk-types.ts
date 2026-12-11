// HỢP ĐỒNG CHUNG: những gì app đưa cho module (KamiSDK). Module CHỈ dùng các hàm này.
// Chỉ có kiểu, không có code chạy.
import type { AgentStatus, JobInfo, ModuleManifest, TransportState } from './contracts.ts';

export type Child = Node | string | number | null | undefined | false | Child[];

export interface ElProps {
  class?: string;
  style?: string | Partial<CSSStyleDeclaration>;
  /** chữ hiển thị qua khoá i18n */
  i18n?: string;
  i18nParams?: Record<string, string | number>;
  on?: Partial<{ [K in keyof HTMLElementEventMap]: (e: HTMLElementEventMap[K]) => void }>;
  attrs?: Record<string, string | number | boolean | null | undefined>;
  ref?: (el: HTMLElement) => void;
}

export interface ButtonOpts {
  /** khoá i18n */
  label?: string;
  labelParams?: Record<string, string | number>;
  icon?: string;
  variant?: 'wood' | 'white' | 'red' | 'pill' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  title?: string;
  disabled?: boolean;
  onClick?: (e: MouseEvent) => void;
}

export interface FieldOpts {
  label?: string;
  type?: 'text' | 'password' | 'email' | 'number' | 'search';
  value?: string;
  placeholder?: string;
  autocomplete?: string;
  maxLength?: number;
  inputMode?: string;
  onInput?: (v: string) => void;
  onEnter?: () => void;
}

export interface UiKit {
  h(tag: string, props?: ElProps | null, ...children: Child[]): HTMLElement;
  icon(name: string, scale?: number): HTMLElement;
  button(o: ButtonOpts): HTMLButtonElement;
  panel(children: Child[], variant?: 'wood' | 'gray' | 'blue' | 'note', cls?: string): HTMLElement;
  card(title: Child, body: Child[], variant?: 'wood' | 'red', cls?: string): HTMLElement;
  field(o: FieldOpts): { el: HTMLElement; input: HTMLInputElement; setError(key: string | null): void };
  textarea(o: { label?: string; value?: string; rows?: number; placeholder?: string; onInput?: (v: string) => void }): { el: HTMLElement; input: HTMLTextAreaElement };
  select(o: { label?: string; value: string; options: { value: string; label: string; raw?: boolean }[]; onChange: (v: string) => void }): HTMLElement;
  checkbox(o: { label: string; checked: boolean; onChange: (v: boolean) => void }): HTMLElement;
  slider(o: { label?: string; min: number; max: number; step?: number; value: number; format?: (v: number) => string; onInput: (v: number) => void }): HTMLElement;
  progress(value: number): { el: HTMLElement; set(v: number): void };
  toast(key: string, kind?: 'info' | 'ok' | 'error', params?: Record<string, string | number>): void;
  modal(o: { title: string; body: Child[]; actions?: ButtonOpts[]; onClose?: () => void; wide?: boolean }): { close(): void; el: HTMLElement };
  confirm(titleKey: string, bodyKey: string, params?: Record<string, string | number>): Promise<boolean>;
  /** đọc file người dùng chọn */
  pickFile(accept: string): Promise<File | null>;
  /** hướng dẫn: hiện khoá i18n dạng văn bản nhiều dòng (# tiêu đề, - gạch đầu dòng) */
  guide(key: string): HTMLElement;
  empty(key: string, icon?: string): HTMLElement;
  /** phát âm thanh giao diện (tên file trong assets/ui/sfx, vd 'success') */
  sfx(name: string): void;
}

export interface FilesApi {
  list(path: string): Promise<{ name: string; path: string; dir: boolean; size: number; mtime: number }[]>;
  url(path: string): string;
  readText(path: string): Promise<string | null>;
  writeText(path: string, text: string): Promise<void>;
  writeBlob(path: string, blob: Blob, onProgress?: (f: number) => void): Promise<void>;
  mkdir(path: string): Promise<void>;
  remove(path: string): Promise<boolean>;
  rename(from: string, to: string): Promise<boolean>;
  unique(parent: string, name: string): Promise<string>;
  openFolder(path: string): Promise<void>;
}

export interface TransportApi {
  /** gọi lại mỗi khi có trạng thái mới từ nguồn đang chọn */
  subscribe(cb: (s: TransportState | null) => void): () => void;
  /** các nguồn đang có: 'local' + tên plugin đang kết nối */
  sources(): string[];
  onSources(cb: (list: string[]) => void): () => void;
  selected(): string;
  select(source: string): void;
  /** nguồn "local": module tự phát nhạc trong app thì báo thời gian vào đây */
  publishLocal(state: Omit<TransportState, 'source' | 'sentAt'>): void;
  current(): TransportState | null;
}

export interface KamiSDK {
  appVersion: string;
  manifest: ModuleManifest;
  t(key: string, params?: Record<string, string | number>): string;
  onLang(cb: () => void): () => void;
  ui: UiKit;
  files: FilesApi;
  tools: {
    hasFfmpeg(): boolean;
    extractAudio(o: { input: string; outDir: string; baseName: string }, onProgress?: (f: number) => void): Promise<JobInfo>;
  };
  transport: TransportApi;
  connectors: {
    list(): string[];
    /** gửi lệnh tới plugin; kết quả về khi plugin làm xong (error: khoá i18n hoặc chữ lỗi) */
    send(target: string, command: string, args?: unknown): Promise<{ ok: boolean; error?: string }>;
  };
  nav: {
    go(route: string, params?: Record<string, string>): void;
    back(): void;
    /** URL tuyệt đối của một route (để mở cửa sổ riêng) */
    url(route: string, params?: Record<string, string>): string;
  };
  storage: {
    get<T>(key: string, def: T): T;
    set(key: string, value: unknown): void;
  };
  status(): AgentStatus;
  /** gọi agent trực tiếp (ít dùng) */
  api<T = unknown>(method: string, path: string, body?: unknown): Promise<T>;
}

export type RouteRender = (el: HTMLElement, params: Record<string, string>) => void | (() => void);

export interface ModuleInstance {
  routes: Record<string, RouteRender>;
}

export type ModuleActivate = (sdk: KamiSDK) => ModuleInstance;
