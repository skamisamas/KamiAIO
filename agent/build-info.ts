// Giá trị gắn lúc build (tools/build.ts có thể thay bằng --define).
// Host mặc định khi config.txt để trống host_url. Chưa có máy chủ thật → "embedded" (host thử chạy trong app).
export const DEFAULT_HOST_URL: string = process.env.KAMI_DEFAULT_HOST ?? 'embedded';
/** Danh sách sha256 các bản (HTTPS, trong repo của chủ): bắt buộc khi máy chủ chỉ có http — bộ cài tải qua http chỉ được cài
 *  khi sha256 khớp danh sách này (không ai tráo được file trên đường truyền). */
export const UPDATE_MANIFEST_URL: string = process.env.KAMI_UPDATE_MANIFEST ?? '';
export const TEST_BUILD: boolean = process.env.KAMI_TEST_BUILD === '1' || DEFAULT_HOST_URL === 'embedded';
