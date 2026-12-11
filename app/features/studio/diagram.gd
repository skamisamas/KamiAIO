# Hình nhỏ minh hoạ một bố cục (dùng chính shared/layout.gd trên màn hình giả): BandLab màu cam, KamiAIO màu xanh.
extends Control

const Layout := preload("res://shared/layout.gd")
const Look := preload("res://core/look.gd")

var kind := Layout.BANDLAB_LEFT

func _init(k := Layout.BANDLAB_LEFT) -> void:
	kind = k
	custom_minimum_size = Vector2(112, 64)
	mouse_filter = Control.MOUSE_FILTER_IGNORE

func _draw() -> void:
	var two := kind == Layout.TWO_SCREENS
	var w := (size.x - 6) / 2 if two else size.x
	var screens := [{rect = Rect2i(0, 0, int(w), int(size.y)), scale = 1.0}]
	if two:
		screens.append({rect = Rect2i(int(w) + 6, 0, int(w), int(size.y)), scale = 1.0})
	for s in screens:
		var r: Rect2i = s.rect
		draw_rect(Rect2(r), Look.INK)
	var res := Layout.compute(kind, screens, 0)
	var bl := Color("#e8873a")
	var app := Look.BLUE
	match kind:
		Layout.FREE:
			draw_rect(Rect2(8, 8, size.x * 0.55, size.y * 0.6), bl)
			draw_rect(Rect2(size.x * 0.42, size.y * 0.3, size.x * 0.5, size.y * 0.58), app)
		Layout.FLOAT:
			draw_rect(Rect2(res.bandlab).grow(-2), bl)
			# thanh nổi trên màn hình nhỏ: vẽ cân đối thay vì theo cỡ thật
			draw_rect(Rect2(size.x * 0.2, size.y - 16, size.x * 0.6, 10), app)
		_:
			draw_rect(Rect2(res.bandlab).grow(-2), bl)
			draw_rect(Rect2(res.app).grow(-2), app)
