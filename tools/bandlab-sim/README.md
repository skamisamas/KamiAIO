# bandlab-sim — BandLab Studio giả lập để thử plugin

Chạy BandLab Studio **thật** (mã JS/wasm của BandLab) từ bản dump trang web chủ lưu lại, không cần mạng, không đăng nhập.
Bản dump chứa dữ liệu tài khoản của chủ → **không bao giờ đưa vào git / gói / artifact**. Để ở ngoài repo (mặc định `/opt/bandlab-dump`, đổi bằng `BANDLAB_DUMP`).

| File | Việc |
|---|---|
| `sim.ts` | máy chủ HTTPS (Bun) trả file từ dump theo tên miền; `startSim()` dùng trong e2e |
| `fixwat.py` | DevTools lưu `libaudioengine-*.wasm` dạng chữ WAT, nhãn khối sai sau lệnh `delegate` (lỗi của V8) → giả lập đúng lỗi đó để lấy lại độ sâu nhãn, rồi `wat2wasm` |
| `stubs/encoderWorker.js` | dump thiếu worker mã hoá WAV của BandLab → bản thay thế (float32 → WAV 16-bit, cùng giao thức) |
| `.cache/` | (không commit) wasm đã dịch, chứng chỉ tự ký |

Cần: `python3`, `wat2wasm` (`apt-get install wabt`), `openssl`.

Chạy tay: `bun tools/bandlab-sim/sim.ts` → in cờ Chromium. Mở `https://www.bandlab.com/studio` với các cờ đó và cookie `sessionKey` bất kỳ trên `.bandlab.com`.
E2E: `bun tests/e2e/bandlab.ts` (bỏ qua nếu không có dump).

Đã thử được trên bản giả lập: đọc `EditorState.crTime/isPlaying`, BPM; phát / dừng / tua; `EditorImporter.importFile` tạo track mới đúng thời điểm.
Không có: các chunk JS lười tải mà dump không lưu (một số widget phụ), API thật (trả `{}`).
