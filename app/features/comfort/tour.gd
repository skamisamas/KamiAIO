# Tour lần đầu: làm tối màn hình, khoét sáng đúng chỗ đang giới thiệu (tìm node theo tên), bong bóng chữ + Tiếp / Bỏ qua.
# steps: [{target: tên node ("" = giữa màn hình), title: khoá i18n, body: khoá i18n}]
extends CanvasLayer

class Shade extends Control:
	var hole := Rect2()
	func _draw() -> void:
		var c := Color(0.08, 0.05, 0.06, 0.72)
		var r := Rect2(Vector2.ZERO, size)
		if hole.size == Vector2.ZERO:
			draw_rect(r, c)
			return
		var h := hole.grow(6)
		draw_rect(Rect2(0, 0, r.size.x, h.position.y), c)
		draw_rect(Rect2(0, h.end.y, r.size.x, r.size.y - h.end.y), c)
		draw_rect(Rect2(0, h.position.y, h.position.x, h.size.y), c)
		draw_rect(Rect2(h.end.x, h.position.y, r.size.x - h.end.x, h.size.y), c)
		draw_rect(h, Color("#e1c432"), false, 3.0)

var steps: Array = []
var i := 0
var on_done := Callable()
var shade: Shade
var bubble: PanelContainer
var holder: Control

static func start(list: Array, done: Callable = Callable()) -> CanvasLayer:
	var t := new()
	t.steps = list
	t.on_done = done
	Engine.get_main_loop().root.add_child(t)
	return t

func _ready() -> void:
	layer = 44
	name = "tour"
	shade = Shade.new()
	shade.set_anchors_preset(Control.PRESET_FULL_RECT)
	shade.mouse_filter = Control.MOUSE_FILTER_STOP # chặn bấm nhầm phía sau
	add_child(shade)
	holder = Control.new()
	holder.set_anchors_preset(Control.PRESET_FULL_RECT)
	holder.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(holder)
	get_viewport().size_changed.connect(_place)
	_show()

func _unhandled_input(e: InputEvent) -> void:
	if e.is_action_pressed("ui_cancel"):
		get_viewport().set_input_as_handled()
		finish()

func _target() -> Control:
	var n := str(steps[i].get("target", ""))
	if n == "":
		return null
	var c := get_tree().root.find_child(n, true, false)
	return c as Control if c is Control and (c as Control).is_visible_in_tree() else null

func _show() -> void:
	if bubble:
		bubble.queue_free()
	var st: Dictionary = steps[i]
	var last := i == steps.size() - 1
	var acts := Ui.row([
		Ui.button({label = "tour.skip", variant = "ghost", size = "sm", name = "tour_skip", on_click = finish}),
		Ui.spacer(),
	], 8)
	if i > 0:
		acts.add_child(Ui.button({label = "tour.back", variant = "white", size = "sm", name = "tour_back", on_click = func() -> void:
			i -= 1
			_show()}))
	acts.add_child(Ui.button({label = "tour.done" if last else "tour.next", size = "sm", name = "tour_next", on_click = func() -> void:
		if last:
			finish()
		else:
			i += 1
			_show()}))
	bubble = Ui.panel([
		Ui.text("tour.step", {n = i + 1, total = steps.size()}, "SmallMuted"),
		Ui.text(str(st.title), {}, "H2"),
		Ui.para(str(st.body)),
		acts,
	])
	bubble.name = "tour_bubble"
	holder.add_child(bubble)
	Sfx.play("dialogue-blip")
	_place.call_deferred()

func _place() -> void:
	if not is_instance_valid(bubble):
		return
	var vp := get_viewport().get_visible_rect().size
	var w := minf(420.0, vp.x - 24.0)
	bubble.custom_minimum_size.x = w
	bubble.size = Vector2(w, 0)
	await get_tree().process_frame
	if not is_instance_valid(bubble):
		return
	var t := _target()
	var bs := bubble.get_combined_minimum_size()
	bubble.size = bs
	if t == null:
		shade.hole = Rect2()
		bubble.position = ((vp - bs) / 2.0).floor()
	else:
		var r := t.get_global_rect()
		shade.hole = r
		var x := clampf(r.position.x, 12.0, vp.x - bs.x - 12.0)
		var below := r.end.y + 16.0
		var right := r.end.x + 16.0
		if r.size.y > vp.y * 0.5 and right + bs.x < vp.x:
			bubble.position = Vector2(right, clampf(r.position.y, 12.0, vp.y - bs.y - 12.0)) # cột cao (menu bên) → đặt bên phải
		elif below + bs.y < vp.y - 12.0:
			bubble.position = Vector2(x, below)
		elif r.position.y - bs.y - 16.0 >= 12.0:
			bubble.position = Vector2(x, r.position.y - bs.y - 16.0)
		elif right + bs.x < vp.x:
			bubble.position = Vector2(right, clampf(r.position.y, 12.0, vp.y - bs.y - 12.0))
		else:
			bubble.position = Vector2(x, clampf(below, 12.0, vp.y - bs.y - 12.0))
	shade.queue_redraw()

func finish() -> void:
	if is_queued_for_deletion():
		return
	if get_viewport().size_changed.is_connected(_place):
		get_viewport().size_changed.disconnect(_place)
	if on_done.is_valid():
		on_done.call()
	queue_free()
