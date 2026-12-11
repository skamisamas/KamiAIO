// Giá trị gắn lúc build (tools/build.ts có thể thay bằng --define).
// Host mặc định khi config.txt để trống host_url. Chưa có máy chủ thật → "embedded" (host thử chạy trong app).
export const DEFAULT_HOST_URL: string = process.env.KAMI_DEFAULT_HOST ?? 'embedded';
export const TEST_BUILD: boolean = process.env.KAMI_TEST_BUILD === '1' || DEFAULT_HOST_URL === 'embedded';
