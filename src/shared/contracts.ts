// HỢP ĐỒNG CHUNG — xem PLAN-0.1.0.md mục 3. Không tự đổi.

/** Trạng thái phát nhạc mà mọi nguồn (phát cục bộ, BandLab, web khác) đều phát ra. */
export interface TransportState {
  source: string;
  playing: boolean;
  /** vị trí đầu phát, giây */
  timeSec: number;
  bpm?: number;
  /** thời điểm gửi (ms, đồng hồ của bên nhận dùng để nội suy) */
  sentAt: number;
}

export type MenuSection = 'main' | 'tools' | 'settings';

export interface ModuleMenuEntry {
  section: MenuSection;
  order: number;
  /** khoá i18n */
  label: string;
  /** route trong module, mặc định 'home' */
  route?: string;
}

export interface ModuleManifest {
  id: string;
  version: string;
  /** khoá i18n */
  name: string;
  /** khoá i18n mô tả ngắn */
  description: string;
  /** tên icon trong bộ asset */
  icon: string;
  /** file GDScript (main.gd) trong thư mục module: func activate(sdk) -> {route: Callable} */
  entry: string;
  minApp: string;
  menu: ModuleMenuEntry[];
  needs?: { connectors?: string[]; tools?: 'ffmpeg'[] };
  paid?: boolean;
  /** khoá i18n của hướng dẫn */
  guide?: string;
  /** module đưa gì lên KamiAIO Dock trong trang BandLab (sdk.dock) */
  dock?: { lines?: boolean; files?: boolean };
  /** false = chỉ có trên kho (không cài sẵn trong bản cài) */
  builtin?: boolean;
  /** 0.6.0: đuôi file module mở được (thả file vào app / "Open with"), cần route "@open" */
  opens?: string[];
}

/** Mục trong kho module của host. */
export interface CatalogEntry {
  id: string;
  version: string;
  name: string;
  description: string;
  icon: string;
  paid: boolean;
  /** giá VND, 0 nếu miễn phí */
  price: number;
  /** người dùng hiện tại đã có quyền dùng */
  owned: boolean;
  sha256: string;
  size: number;
}

export interface PublicUser {
  id: number;
  email: string;
  username: string;
  createdAt: number;
}

/** Cấu hình app do host gửi xuống (chủ chỉnh trong server/config.txt). */
export interface AppConfig {
  brandName: string;
  publicUrl: string;
  supportUrl: string;
  /** thứ tự / ẩn module trên menu: id -> order, order < 0 = ẩn */
  menuOrder: Record<string, number>;
  /** module bật sẵn cho người dùng mới */
  defaultModules: string[];
  announcement: string;
  heartbeatSec: number;
  offlineGraceSec: number;
}

/** Thông điệp WebSocket giữa agent ↔ UI ↔ connector. */
export type WsMessage =
  | { type: 'hello'; role: 'ui' | 'connector'; name: string; version?: string }
  | { type: 'transport'; state: TransportState }
  | { type: 'connectors'; list: { name: string; since: number }[] }
  | { type: 'status'; online: boolean }
  | { type: 'job'; job: JobInfo }
  | { type: 'command'; target: string; command: string; args?: unknown; id?: string }
  /** kết quả một lệnh (connector → agent → đúng UI đã gửi) */
  | { type: 'result'; id: string; ok: boolean; error?: string; data?: unknown }
  /** app → agent: dữ liệu KamiAIO Dock trong trang BandLab (agent làm sạch) */
  | { type: 'dock'; state: unknown }
  /** agent → app: tên dịch vụ BandLab không thấy ([] = ổn) */
  | { type: 'bandlab'; broken: string[] }
  | { type: 'project'; project: { id: string; name: string } | null }
  /** agent → app: người dùng bấm "Mở KamiAIO" trong Dock */
  | { type: 'focus' }
  /** agent → app: kết quả Send từ Dock */
  | { type: 'dockSent'; ok: boolean; error?: string; name?: string }
  /** giữ kết nối */
  | { type: 'ping' };

/** Kết quả lệnh gửi tới connector. error: khoá i18n hoặc chữ lỗi của connector. */
export interface CommandResult {
  ok: boolean;
  error?: string;
  data?: unknown;
}

export interface JobInfo {
  id: string;
  kind: string;
  state: 'queued' | 'running' | 'done' | 'error';
  progress: number;
  /** khoá i18n hoặc chi tiết lỗi */
  message?: string;
  result?: unknown;
}

export interface AgentStatus {
  version: string;
  online: boolean;
  hostUrl: string;
  loggedIn: boolean;
  unlocked: boolean;
  user: PublicUser | null;
  lang: string;
  dataDir: string;
  ffmpeg: boolean;
  lastOnlineAt: number;
  appConfig: AppConfig | null;
  /** khoá i18n khi host_url không dùng được (vd. err.hostInsecure: không phải https) */
  hostError?: string | null;
}

export interface ApiError {
  error: string;
  /** khoá i18n */
  message: string;
  retryAfterSec?: number;
}
