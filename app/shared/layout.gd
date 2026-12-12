# Tính bố cục cửa sổ KamiAIO + BandLab (thuần: không autoload, không DisplayServer) — unit test ở tests/godot/unit.gd.
# Vào: danh sách màn hình [{rect: Rect2i (vùng làm việc = trừ thanh tác vụ, px thật), scale: float (DPI / 96)}].
# Ra: chỗ của app (px thật), của BandLab (DIP — đơn vị CDP setWindowBounds dùng), thanh nổi (px thật).
extends RefCounted

const FREE := "free"
const BANDLAB_LEFT := "bandlab_left"
const BANDLAB_RIGHT := "bandlab_right"
const BANDLAB_TOP := "bandlab_top"
const FLOAT := "float"
const TWO_SCREENS := "two_screens"
## thứ tự trong menu (phím tắt Ctrl+Alt+1..5, Ctrl+Alt+0 = tự do)
const KINDS := [BANDLAB_LEFT, BANDLAB_RIGHT, BANDLAB_TOP, FLOAT, TWO_SCREENS]

## phần của BandLab khi chia dọc / chia ngang
const SIDE := 2.0 / 3.0
const TOP := 0.62
## app không nhỏ hơn (px logic, nhân scale)
const APP_MIN := Vector2i(420, 420)
## thanh nổi (px logic)
const BAR := Vector2i(680, 64)
const BAR_MARGIN := 16

static func is_kind(k: String) -> bool:
	return k == FREE or KINDS.has(k)

## kind: một trong KINDS hoặc FREE. app_screen: màn hình app đang ở.
## opts.frame: viền vô hình của cửa sổ trình duyệt (DIP, Windows 10/11 ≈ 7) — nới cửa sổ BandLab để phần nhìn thấy khít.
## Trả {ok, kind, fallback, app: Rect2i, app_mode, app_screen, bandlab: Rect2i (DIP), bandlab_state, bandlab_screen, bar: Rect2i}
## app_mode: "normal" | "maximized" | "minimized" | "keep";  bandlab_state: "normal" | "maximized" | "keep"
static func compute(kind: String, screens: Array, app_screen := 0, opts := {}) -> Dictionary:
	var out := {ok = false, kind = kind, fallback = "", app = Rect2i(), app_mode = "keep", app_screen = app_screen,
		bandlab = Rect2i(), bandlab_state = "keep", bandlab_screen = app_screen, bar = Rect2i()}
	if screens.is_empty() or not is_kind(kind):
		return out
	app_screen = clampi(app_screen, 0, screens.size() - 1)
	out.app_screen = app_screen
	out.bandlab_screen = app_screen
	var sc: Dictionary = screens[app_screen]
	var work: Rect2i = sc.rect
	var scale := maxf(0.5, float(sc.get("scale", 1.0)))
	var frame := int(opts.get("frame", 0))
	var min_w := roundi(APP_MIN.x * scale)
	var min_h := roundi(APP_MIN.y * scale)
	out.ok = true
	match kind:
		FREE:
			pass
		BANDLAB_LEFT, BANDLAB_RIGHT:
			var bl_w := mini(roundi(work.size.x * SIDE), work.size.x - min_w)
			bl_w = maxi(bl_w, work.size.x / 2)
			var app_w := work.size.x - bl_w
			var bl_x := work.position.x if kind == BANDLAB_LEFT else work.position.x + app_w
			var app_x := work.position.x + bl_w if kind == BANDLAB_LEFT else work.position.x
			out.app = Rect2i(app_x, work.position.y, app_w, work.size.y)
			out.app_mode = "normal"
			out.bandlab = to_dip(Rect2i(bl_x, work.position.y, bl_w, work.size.y), scale, frame)
			out.bandlab_state = "normal"
		BANDLAB_TOP:
			var bl_h := mini(roundi(work.size.y * TOP), work.size.y - min_h)
			bl_h = maxi(bl_h, work.size.y / 2)
			out.app = Rect2i(work.position.x, work.position.y + bl_h, work.size.x, work.size.y - bl_h)
			out.app_mode = "normal"
			out.bandlab = to_dip(Rect2i(work.position.x, work.position.y, work.size.x, bl_h), scale, frame)
			out.bandlab_state = "normal"
		FLOAT:
			out.app_mode = "minimized"
			out.bandlab = to_dip(work, scale, frame)
			out.bandlab_state = "maximized"
			var bw := mini(roundi(BAR.x * scale), work.size.x - 2 * roundi(BAR_MARGIN * scale))
			var bh := roundi(BAR.y * scale)
			out.bar = Rect2i(work.position.x + (work.size.x - bw) / 2, work.end.y - bh - roundi(BAR_MARGIN * scale), bw, bh)
		TWO_SCREENS:
			if screens.size() < 2:
				var r := compute(BANDLAB_LEFT, screens, app_screen, opts)
				r.kind = kind
				r.fallback = BANDLAB_LEFT
				return r
			# BandLab sang màn chính (0) nếu app không ở đó, không thì màn kế tiếp
			var other := 0 if app_screen != 0 else 1
			var os: Dictionary = screens[other]
			out.bandlab_screen = other
			out.bandlab = to_dip(os.rect, maxf(0.5, float(os.get("scale", 1.0))), frame)
			out.bandlab_state = "maximized"
			out.app = work
			out.app_mode = "maximized"
	return out

## px thật → DIP (đơn vị của trình duyệt), nới viền vô hình trái / phải / dưới.
static func to_dip(r: Rect2i, scale: float, frame := 0) -> Rect2i:
	var s := maxf(0.5, scale)
	var x := roundi(r.position.x / s)
	var y := roundi(r.position.y / s)
	var w := roundi(r.size.x / s)
	var h := roundi(r.size.y / s)
	return Rect2i(x - frame, y, w + 2 * frame, h + frame)

## Vùng khách (client) cho cửa sổ app để cả khung (thanh tiêu đề + viền) nằm gọn trong rect.
## offset = vị trí client − vị trí khung; deco = cỡ khung − cỡ client.
static func client_rect(r: Rect2i, offset: Vector2i, deco: Vector2i) -> Rect2i:
	return Rect2i(r.position + offset, Vector2i(maxi(1, r.size.x - deco.x), maxi(1, r.size.y - deco.y)))

## Màn hình chứa điểm p (−1 nếu không có).
static func screen_at(screens: Array, p: Vector2i) -> int:
	for i in screens.size():
		if (screens[i].rect as Rect2i).has_point(p):
			return i
	return -1

# ---------------- 0.6.0: nhớ cửa sổ + phóng to ----------------

## Khung cửa sổ đã lưu còn thấy đủ (≥ 120×80 px) trên một màn hình nào đó? (màn hình rút ra → không khôi phục)
static func visible_on_screen(rect: Rect2i, screens: Array) -> bool:
	for s in screens:
		var inter := (s as Rect2i).intersection(rect)
		if inter.size.x >= 120 and inter.size.y >= 80:
			return true
	return false

## Mức phóng to giao diện: 100–200 %, bước 10 %.
static func clamp_scale(f: float) -> float:
	return clampf(snappedf(f, 0.1), 1.0, 2.0)
