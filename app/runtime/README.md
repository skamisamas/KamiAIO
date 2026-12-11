# app/runtime — nối app với agent
`agent.gd` chạy `KamiAIO-agent.exe` (hoặc `bun agent/index.ts` khi chạy từ mã nguồn) và đọc địa chỉ từ `user://agent-url.txt`.
`api.gd` HTTP → `{ok, status, data, error, key}`. `hub.gd` WebSocket `/ws`: connector (BandLab), nguồn thời gian (local /
bandlab, nội suy theo đồng hồ app), lệnh có chờ kết quả. `session.gd` trạng thái 5 s / lần + nạp ngôn ngữ. `router.gd` trang
hiện tại. `modules.gd` nạp `main.gd` của module (kiểm `minApp`), đăng ký route `<id>/<route>`. `sdk.gd` = KamiSDK.
`studio.gd` (autoload Studio, 0.4.0): mở BandLab (`{app}` theo Cài đặt), áp bố cục (app tự đặt, BandLab qua
`/api/bandlab/layout`), dữ liệu KamiAIO Dock (`sdk.dock` → `Hub.send_dock`, gửi lại khi nối lại), Send / "Mở KamiAIO" từ Dock,
báo "BandLab đã đổi giao diện" (`Hub.bandlab_broken`).
