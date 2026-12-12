# Bảng lệnh Ctrl+K: gõ để tìm trang / lệnh, ↑ ↓ chọn, Enter chạy, Esc đóng.
# Mục: {label (đã dịch), extra (chữ tìm thêm), icon, hint (khoá i18n: Trang / Lệnh), keys (phím tắt, chữ thô), run: Callable}.
extends CanvasLayer

const Fuzzy := preload("res://shared/fuzzy.gd")

var items: Array = []
var shown: Array = []
var sel := 0
var input: LineEdit
var list: VBoxContainer
var empty: Label

static func open(all: Array) -> CanvasLayer:
	var p := new()
	p.items = all
	Engine.get_main_loop().root.add_child(p)
	return p

func _ready() -> void:
	layer = 45
	name = "palette"
	var dim := ColorRect.new()
	dim.color = Color(0.08, 0.05, 0.06, 0.6)
	dim.set_anchors_preset(Control.PRESET_FULL_RECT)
	dim.gui_input.connect(func(e: InputEvent) -> void:
		if e is InputEventMouseButton and e.pressed:
			close())
	add_child(dim)
	var holder := MarginContainer.new()
	holder.set_anchors_preset(Control.PRESET_FULL_RECT)
	holder.mouse_filter = Control.MOUSE_FILTER_IGNORE
	holder.add_theme_constant_override("margin_top", 70)
	add_child(holder)
	var center := HBoxContainer.new()
	center.alignment = BoxContainer.ALIGNMENT_CENTER
	center.mouse_filter = Control.MOUSE_FILTER_IGNORE
	center.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
	holder.add_child(center)
	input = LineEdit.new()
	input.name = "palette_input"
	input.placeholder_text = I18n.t("palette.placeholder")
	input.custom_minimum_size.y = 48
	input.clear_button_enabled = true
	input.text_changed.connect(func(_t: String) -> void:
		sel = 0
		_draw())
	input.gui_input.connect(_keys)
	list = Ui.col([], 4)
	empty = Ui.text("palette.empty", {}, "SmallMuted")
	var hint := Ui.text("palette.hint", {}, "SmallMuted")
	var box := Ui.panel([Ui.row([Ui.icon("search"), Ui.grow(input)], 8), list, empty, hint])
	box.name = "palette_box"
	var vw := int(get_viewport().get_visible_rect().size.x)
	box.custom_minimum_size.x = mini(640, vw - 24)
	center.add_child(box)
	_draw()
	input.call_deferred("grab_focus")
	Sfx.play("menu-open")

func _keys(e: InputEvent) -> void:
	if not (e is InputEventKey) or not e.pressed:
		return
	var k := e as InputEventKey
	match k.keycode:
		KEY_DOWN:
			sel = mini(sel + 1, shown.size() - 1)
			_mark()
		KEY_UP:
			sel = maxi(sel - 1, 0)
			_mark()
		KEY_ENTER, KEY_KP_ENTER:
			run(sel)
		KEY_ESCAPE:
			close()
		_:
			return
	input.accept_event()

func _draw() -> void:
	shown = Fuzzy.rank(input.text, items, 8)
	Ui.clear(list)
	for i in shown.size():
		var it: Dictionary = shown[i]
		var b := Button.new()
		b.name = "palette_item_%d" % i
		b.theme_type_variation = "SideItem"
		b.custom_minimum_size.y = 44
		b.alignment = HORIZONTAL_ALIGNMENT_LEFT
		b.text = str(it.label)
		b.icon = Ui.icon_texture(str(it.get("icon", "star")))
		b.expand_icon = false
		b.focus_mode = Control.FOCUS_NONE
		b.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
		var idx := i
		b.pressed.connect(func() -> void: run(idx))
		b.mouse_entered.connect(func() -> void:
			sel = idx
			_mark())
		var tail := Ui.row([], 8)
		tail.mouse_filter = Control.MOUSE_FILTER_IGNORE
		tail.alignment = BoxContainer.ALIGNMENT_END
		if str(it.get("keys", "")) != "":
			tail.add_child(Ui.raw(str(it.keys), "Badge"))
		if str(it.get("hint", "")) != "":
			tail.add_child(Ui.text(str(it.hint), {}, "SmallMuted"))
		for c in tail.get_children():
			(c as Control).size_flags_vertical = Control.SIZE_SHRINK_CENTER
			(c as Control).mouse_filter = Control.MOUSE_FILTER_IGNORE
		b.add_child(tail)
		tail.set_anchors_and_offsets_preset(Control.PRESET_RIGHT_WIDE, Control.PRESET_MODE_KEEP_SIZE, 12)
		tail.grow_horizontal = Control.GROW_DIRECTION_BEGIN
		list.add_child(b)
	empty.visible = shown.is_empty()
	_mark()

func _mark() -> void:
	for i in list.get_child_count():
		(list.get_child(i) as Button).theme_type_variation = "SideItemActive" if i == sel else "SideItem"

func run(i: int) -> void:
	if i < 0 or i >= shown.size():
		return
	var cb: Callable = shown[i].run
	close()
	Sfx.play("clicked-in")
	cb.call()

func close() -> void:
	if is_queued_for_deletion():
		return
	Sfx.play("menu-close")
	queue_free()
