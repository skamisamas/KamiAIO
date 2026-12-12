# app/runtime — nối app với agent
`agent.gd` chạy `KamiAIO-agent.exe` (hoặc `bun agent/index.ts` khi chạy từ mã nguồn) và đọc địa chỉ từ `user://agent-url.txt`.
`api.gd` HTTP → `{ok, status, data, error, key}`. `hub.gd` WebSocket `/ws`: connector (BandLab), nguồn thời gian (local /
bandlab, nội suy theo đồng hồ app), lệnh có chờ kết quả. `session.gd` trạng thái 5 s / lần + nạp ngôn ngữ. `router.gd` trang
hiện tại. `modules.gd` nạp `main.gd` của module (kiểm `minApp`), đăng ký route `<id>/<route>`. `sdk.gd` = KamiSDK.
`studio.gd` (autoload Studio, 0.4.0): mở BandLab (`{app}` theo Cài đặt), áp bố cục (app tự đặt, BandLab qua
`/api/bandlab/layout`), dữ liệu KamiAIO Dock (`sdk.dock` → `Hub.send_dock`, gửi lại khi nối lại), Send / "Mở KamiAIO" từ Dock,
báo "BandLab đã đổi giao diện" (`Hub.bandlab_broken`).

0.5.0: `sdk.tools.audio(op, opts, on_progress)` / `measure` / `analyze` (gọi `/api/tools/audio`, chờ job); `sdk.share`
(`can_send(id)`, `send(id, kind, data)` → route `@inbox` của module kia, qua `Modules.deliver`); `sdk.connectors.project()` /
`on_project(cb)` (`Hub.project_changed`); `sdk.transport.playhead(src)`; `Ui.pick_files(filters)` (e2e: `e2e_pick` tách bằng `|`).
0.6.0: `desk.gd` (autoload Desk, cuối cùng): một bản chạy (TCP 127.0.0.1 cổng ngẫu nhiên + token trong `user://instance.txt`
hoặc `KAMI_INSTANCE_FILE`; bản thứ hai gửi danh sách file rồi thoát), nhận file thả vào (`files_opened`), nhớ vị trí / cỡ
cửa sổ (Prefs `window`), cỡ hiển thị (`content_scale_factor`, Prefs `ui_scale`), biểu tượng khay (StatusIndicator +
NativeMenu, nếu hệ điều hành hỗ trợ), đóng cửa sổ → thu xuống khay, `--tray` khi chạy cùng Windows. `modules.gd`:
`openers(paths)`, `open_with(id, paths)` (route `@open`). `agent.gd` đặt `KAMI_LOG_DIR` = `user://logs`.
