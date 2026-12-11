# app/runtime — nối app với agent
`agent.gd` chạy `KamiAIO-agent.exe` (hoặc `bun agent/index.ts` khi chạy từ mã nguồn) và đọc địa chỉ từ `user://agent-url.txt`.
`api.gd` HTTP → `{ok, status, data, error, key}`. `hub.gd` WebSocket `/ws`: connector (BandLab), nguồn thời gian (local /
bandlab, nội suy theo đồng hồ app), lệnh có chờ kết quả. `session.gd` trạng thái 5 s / lần + nạp ngôn ngữ. `router.gd` trang
hiện tại. `modules.gd` nạp `main.gd` của module (kiểm `minApp`), đăng ký route `<id>/<route>`. `sdk.gd` = KamiSDK.
