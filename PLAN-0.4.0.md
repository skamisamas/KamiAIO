# PLAN 0.4.0 — "Studio Link"

Mục tiêu: KamiAIO và BandLab làm việc như một bộ — BandLab mở thành cửa sổ dạng app, hai cửa sổ tự xếp cạnh nhau,
và một "KamiAIO Dock" nhỏ nằm ngay trong trang BandLab.

## Yêu cầu gốc (tóm tắt)
- A. Agent mở BandLab bằng `--app=<Studio URL>` (cùng profile riêng, CDP chỉ 127.0.0.1). Cài đặt tắt được chế độ app.
- B. Bố cục: (1) BandLab trái 2/3 + KamiAIO phải 1/3, (2) ngược lại, (3) BandLab trên + KamiAIO dưới,
  (4) BandLab toàn màn + thanh nổi KamiAIO luôn trên cùng, (5) hai màn hình. App tự đặt mình qua DisplayServer;
  BandLab đặt qua CDP `Browser.getWindowForTarget` + `Browser.setWindowBounds` (`POST /api/bandlab/layout`).
  Tính bố cục là hàm thuần (vùng làm việc, DPI, thanh tác vụ) có unit test. Menu "Bố cục" trên thanh trên, phím tắt,
  nhớ bố cục cuối, tự áp khi BandLab mở. Thanh nổi: cửa sổ Godot nhỏ luôn trên cùng (play/pause, câu karaoke, Send).
- C. KamiAIO Dock trong trang BandLab: Shadow DOM, thu gọn / kéo được, nhớ vị trí (localStorage). Hiện: chấm kết nối,
  câu karaoke hiện tại + câu sau, file gần đây của module (Send), nút "Mở KamiAIO". Chỉ dùng `__kamiSend` / `__kamiRun`,
  không gọi mạng, chỉ `textContent`. Chỉ đọc playhead + số track. Mọi tên dịch vụ / selector ở một chỗ
  (`agent/bandlab/selectors.ts`); thiếu → Dock ẩn và app báo "BandLab đã đổi giao diện". Bật/tắt trong Cài đặt.
  Manifest module khai báo `dock`; SDK `sdk.dock.set_line(text, next)`, `sdk.dock.set_files([...])`.
- D. Unit test (bố cục, tin Dock); e2e trên giả lập (chế độ app, đặt cửa sổ, Dock hiện lời, Send từ Dock thêm track);
  ảnh mọi bố cục.

## Hợp đồng
### Agent
- `POST /api/bandlab/open` body `{app?: boolean}` (mặc định true) → `{ok, browser, app}`.
- `GET /api/bandlab` → `{running, connected, browser, broken: string[]}` (`broken` = tên dịch vụ BandLab không thấy).
- `POST /api/bandlab/layout` body `{left, top, width, height}` hoặc `{state: 'maximized'|'fullscreen'|'minimized'|'normal'}`
  (+ bounds khi normal) → `{ok, bounds}`. `GET /api/bandlab/layout` → `{ok, bounds: {left, top, width, height, windowState}}`.
- WS từ app: `{type:'dock', state:{enabled, owner, line, next, files:[{module, path, name}]}}` (agent làm sạch, giới hạn độ dài).
- WS tới app: `{type:'bandlab', broken:[...]}` khi đổi; `{type:'focus'}` khi bấm "Mở KamiAIO" trong Dock;
  `{type:'dockSent', ok, error, name}` sau khi Dock gửi file.
- Trang → agent (binding): `{type:'ready', studio, broken?}`, `{type:'dock', action:'send', index}` | `{action:'open'}`.
- Agent → trang: `window.__kamiDock(state)` (chỉ dữ liệu đã làm sạch; trang dựng bằng `textContent`).
- Send từ Dock: agent tự đọc file trong thư mục module (`FileSpace.resolve`, như `importFile`) rồi đưa vào ở playhead.

### App (Godot)
- `app/shared/layout.gd` (thuần): `compute(kind, screens, app_screen, opts) -> {ok, app, bandlab, bandlab_state, bar, fallback}`.
  `screens`: `[{rect: Rect2i (vùng làm việc, px thật), scale: float}]`. BandLab trả theo DIP (chia scale).
- Autoload `Studio` (`app/runtime/studio.gd`): `open_bandlab()`, `apply(kind)`, `layout`, dock state
  (`set_dock_line`, `set_dock_files`, `dock_enabled`), tín hiệu `layout_changed`, `dock_changed`, `broken_changed`.
- `sdk.dock.set_line(text, next := "")`, `sdk.dock.set_files([{path, name}])` — chỉ khi manifest có `"dock"`.
- `app/features/studio/`: menu Bố cục (thanh trên), thanh nổi (Window luôn trên cùng), phím tắt Ctrl+Alt+1..5 / 0.
- Cài đặt: "Mở BandLab dạng app", "KamiAIO Dock trong BandLab", "Tự xếp cửa sổ khi BandLab mở".
- Khung app gọn khi hẹp (< 1000 px): menu bên chỉ còn icon, thanh trên rút gọn; cỡ tối thiểu 420×420.

## Thứ tự làm
1. Agent: selectors.ts, logic (dock / layout thuần + test), page.ts (Dock + kiểm sức khoẻ), bridge (app mode, cửa sổ, dock),
   index (endpoint + WS).
2. Godot: layout.gd + unit, Studio autoload, sdk.dock, feature studio (menu, thanh nổi, phím tắt), Cài đặt, khung gọn.
3. Karaoke: manifest `dock`, đẩy câu hiện tại / câu sau và file bài đang mở.
4. i18n, e2e (`tests/e2e/bandlab.ts` thêm app mode / layout / Dock; `tests/e2e/studio.ts` app Godot + giả lập + chụp
   cả màn hình mọi bố cục), docs, bump.
