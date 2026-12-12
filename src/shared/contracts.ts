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
  /** 0.8.0: gói thuê bao mở module này (vd "bandlab"); không có = chỉ mua lẻ / miễn phí */
  plan?: string;
  /** 0.8.0: "kamiapp" = ứng dụng ngoài nối vào KamiAIO (docs/kamiapp.md), không nạp như module */
  kind?: 'module' | 'kamiapp';
}

/** 0.8.0: gói thuê bao đang có của người dùng (license "plan:<id>"). */
export interface PlanGrant {
  /** phạm vi gói: "bandlab", hoặc tier "pro" / "ultra" */
  id: string;
  expiresAt: number;
  /** "trial" | "order:<mã>" | "admin" */
  source: string;
}

/** 0.8.0: một lựa chọn gia hạn (giá do máy chủ quyết). */
export interface PlanOptionInfo {
  id: string;
  months: number;
  /** VND */
  price: number;
  perMonth: number;
  /** % tiết kiệm so với lựa chọn ngắn nhất */
  saving: number;
}

/** 0.8.0: GET /api/plans (công khai). */
export interface PlansInfo {
  scope: string;
  trialDays: number;
  options: PlanOptionInfo[];
  tiers: { id: 'pro' | 'ultra'; available: boolean; price: number }[];
  kamiapp: { available: boolean };
}

/** 0.8.0: GET /api/plan/me. */
export interface MyPlanInfo extends PlansInfo {
  mine: PlanGrant[];
  trial: { eligible: boolean; needEmail: boolean; used: boolean };
  emailVerified: boolean;
  /** module mở bởi gói (để app vẽ danh sách) */
  planModules: string[];
  /** tên đã dịch của các module đó (theo ?lang=) */
  planModuleNames: Record<string, string>;
  /** còn ≤ 3 / ≤ 1 ngày thì 3 / 1, không thì 0 */
  warn: 0 | 1 | 3;
  /** giờ của máy chủ (ms) — app tính "còn N ngày" theo giờ này, không theo đồng hồ máy người dùng */
  now: number;
}

// ---- 0.8.0: KamiApp (nền, chưa chạy) — xem docs/kamiapp.md ----

/** Quyền một KamiApp xin khi ghép đôi. "files:<thư mục>" = chỉ thư mục đó trong vùng dữ liệu của KamiApp. */
export type KamiAppScope = 'transport' | 'bandlab.command' | `files:${string}`;

/** KamiApp → agent (WS 127.0.0.1, đường /kamiapp). */
export type KamiAppHello =
  | { type: 'pair'; appId: string; name: string; version: string; scopes: KamiAppScope[] }
  | { type: 'auth'; appId: string; token: string };

/** agent → KamiApp. */
export type KamiAppReply =
  /** mã ghép 6 ký tự hiện trong KamiAIO; người dùng bấm "Cho phép" thì gửi paired */
  | { type: 'pairing'; code: string; expiresAt: number }
  | { type: 'paired'; token: string; scopes: KamiAppScope[] }
  | { type: 'denied'; reason: 'user' | 'not_owned' | 'expired' | 'bad_token' }
  | { type: 'transport'; state: TransportState };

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
  /** người dùng hiện tại đã có quyền dùng (miễn phí, mua lẻ, hoặc nhờ gói) */
  owned: boolean;
  /** 0.8.0: đã mua lẻ (trọn đời) */
  bought?: boolean;
  /** 0.8.0: gói mở module này (vd "bandlab") */
  plan?: string | null;
  kind?: 'module' | 'kamiapp';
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
  /** 0.8.0: gói của tài khoản (kể cả đã hết hạn) */
  plans?: PlanGrant[];
  /** 0.8.0: module tài khoản dùng được lúc này (đổi khi gói hết hạn / gia hạn) */
  owned?: string[];
  /** 0.8.0: tài khoản bị khoá tạm đến lúc này (ms), 0 = không */
  suspendedUntil?: number;
}

export interface ApiError {
  error: string;
  /** khoá i18n */
  message: string;
  retryAfterSec?: number;
}
