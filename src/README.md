# src/ — TypeScript dùng chung

Từ 0.3.0 giao diện là app Godot (`app/`); ở đây chỉ còn `shared/` — logic thuần (không DOM, không node:*) dùng chung cho
`agent/` và `server/`:

- `contracts.ts` (TransportState, ModuleManifest, WsMessage, AgentStatus…), `configtxt.ts` (đọc / sửa config.txt),
  `i18n-core.ts` (làm phẳng / gộp từ điển), `validate.ts`, `version.ts`, `app-version.ts` (do `tools/bump.ts` sửa),
  `clock.ts`, `lyrics/` (bản TypeScript của LRC / SRT, giữ cho test và công cụ).

Bản GDScript tương ứng cho app nằm ở `app/shared/` (validate, version) và `modules/karaoke/lyrics.gd`.
