# Ui (autoload): bộ giao diện dựng từ FullAsset (nút gỗ, khung, thẻ, icon pixel). Mọi chữ đi qua I18n.
# Module dùng qua sdk.ui (cùng các hàm này). Trả về Control thường của Godot.
extends Node

const Look := preload("res://core/look.gd")
const AutoGrid := preload("res://core/auto_grid.gd")

var cream: Theme
var ink: Theme
var _toasts: VBoxContainer
var _icon_cache := {}
## e2e: hàng đợi đường dẫn trả cho pick_file thay cho hộp chọn file
var e2e_pick: Array[String] = []
## main.gd gán: thông báo lỗi có nút "Mở thư mục log" (core không gọi được agent).
var on_open_logs := Callable()

func _ready() -> void:
	cream = Look.build(Look.CREAM)
	ink = Look.build(Look.INK)
	var layer := CanvasLayer.new()
	layer.layer = 50
	add_child(layer)
	var anchor := Control.new()
	anchor.set_anchors_preset(Control.PRESET_FULL_RECT)
	anchor.mouse_filter = Control.MOUSE_FILTER_IGNORE
	anchor.theme = ink
	layer.add_child(anchor)
	_toasts = VBoxContainer.new()
	_toasts.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	_toasts.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	_toasts.grow_vertical = Control.GROW_DIRECTION_BEGIN
	_toasts.offset_right = -16
	_toasts.offset_bottom = -16
	_toasts.alignment = BoxContainer.ALIGNMENT_END
	_toasts.mouse_filter = Control.MOUSE_FILTER_IGNORE
	anchor.add_child(_toasts)

func t(key: String, params: Dictionary = {}) -> String:
	return I18n.t(key, params)

# ---------------- chữ ----------------

## Nhãn theo khoá i18n. style: H1 H2 H3 Small Muted SmallMuted Err Accent Big Badge…
func text(key: String, params: Dictionary = {}, style := "") -> Label:
	return raw(I18n.t(key, params), style)

func raw(s: String, style := "") -> Label:
	var l := Label.new()
	l.text = s
	if style != "":
		l.theme_type_variation = style
	l.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	return l

## Đoạn văn tự xuống dòng.
func para(key: String, params: Dictionary = {}, style := "") -> Label:
	return wrapl(raw(I18n.t(key, params), style))

func wrapl(l: Label) -> Label:
	l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	l.custom_minimum_size.x = 60
	return l

## Chữ chọn / chép được (đường dẫn, mã chuyển khoản…).
func selectable(s: String) -> LineEdit:
	var e := LineEdit.new()
	e.text = s
	e.editable = false
	e.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	return e

# ---------------- hình ----------------

func icon_texture(name: String) -> Texture2D:
	if _icon_cache.has(name):
		return _icon_cache[name]
	var p := "res://assets/ui/icons/%s.png" % name
	var tex: Texture2D = load(p) if ResourceLoader.exists(p) else load("res://assets/ui/icons/star.png")
	_icon_cache[name] = tex
	return tex

## Icon pixel phóng nguyên lần (scale); icon "big-*" là ảnh lớn → cạnh = scale*12 px.
func icon(name: String, scale := 2, flip := false) -> TextureRect:
	var tr := TextureRect.new()
	tr.texture = icon_texture(name)
	tr.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST if not name.begins_with("big-") else CanvasItem.TEXTURE_FILTER_LINEAR
	tr.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	tr.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	var sz := tr.texture.get_size() * scale if not name.begins_with("big-") else Vector2(scale * 12, scale * 12)
	tr.custom_minimum_size = sz
	tr.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	tr.flip_h = flip
	tr.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return tr

func image(path: String, scale := 1.0) -> TextureRect:
	var tr := TextureRect.new()
	tr.texture = load(path)
	tr.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	tr.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	tr.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	tr.custom_minimum_size = tr.texture.get_size() * scale
	tr.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return tr

## Chấm trạng thái xanh / đỏ.
func dot(on: bool) -> Control:
	var d := Panel.new()
	d.custom_minimum_size = Vector2(12, 12)
	d.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	set_dot(d, on)
	return d

func set_dot(d: Control, on: bool) -> void:
	var sb := Look.flat(Look.OK if on else Look.RED, 6)
	sb.shadow_color = Color(Look.OK if on else Look.RED, 0.6)
	sb.shadow_size = 4
	d.add_theme_stylebox_override("panel", sb)

# ---------------- nút ----------------

## o: label, params, icon, variant (wood|white|red|ghost), size (sm|md|lg), title (khoá tooltip), disabled, on_click, flip.
func button(o: Dictionary) -> Button:
	var b := Button.new()
	var variant: String = o.get("variant", "wood")
	var size: String = o.get("size", "md")
	b.theme_type_variation = "Btn%s_%s" % [variant.capitalize(), size]
	var label: String = o.get("label", "")
	if label != "":
		b.text = I18n.t(label, o.get("params", {}))
	elif o.has("raw"):
		b.text = str(o.raw)
	if o.has("icon"):
		var scale := 3 if size == "lg" else 2
		var tex := icon_texture(o.icon)
		var img := tex.get_image()
		if img.is_compressed():
			img.decompress()
		if not String(o.icon).begins_with("big-"):
			img.resize(img.get_width() * scale, img.get_height() * scale, Image.INTERPOLATE_NEAREST)
		else:
			img.resize(scale * 12, scale * 12, Image.INTERPOLATE_BILINEAR)
		if o.get("flip", false):
			img.flip_x()
		b.icon = ImageTexture.create_from_image(img)
		if b.text == "":
			b.icon_alignment = HORIZONTAL_ALIGNMENT_CENTER
	if o.has("title"):
		b.tooltip_text = I18n.t(o.title)
	b.custom_minimum_size = Vector2(44 if label == "" else 0, {"sm": 36, "md": 44, "lg": 56}[size])
	b.disabled = o.get("disabled", false)
	b.focus_mode = Control.FOCUS_ALL
	b.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	b.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	if o.has("name"):
		b.name = o.name
	elif label != "":
		b.name = label.replace(".", "_")
	var cb: Callable = o.get("on_click", Callable())
	b.pressed.connect(func() -> void:
		Sfx.play("confirm" if variant == "red" else "button-pressed")
		if cb.is_valid():
			cb.call())
	return b

func link(key: String, cb: Callable) -> Button:
	var b := Button.new()
	b.theme_type_variation = "LinkBtn"
	b.text = I18n.t(key)
	b.name = key.replace(".", "_")
	b.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	b.custom_minimum_size.y = 36
	b.pressed.connect(func() -> void:
		Sfx.play("clicked-in")
		cb.call())
	return b

# ---------------- bố cục ----------------

func row(children: Array = [], sep := 10) -> HBoxContainer:
	var r := HBoxContainer.new()
	r.add_theme_constant_override("separation", sep)
	_add(r, children)
	return r

## Hàng tự xuống dòng khi hẹp (nút phụ trong thẻ).
func flow(children: Array = [], sep := 8) -> HFlowContainer:
	var f := HFlowContainer.new()
	f.add_theme_constant_override("h_separation", sep)
	f.add_theme_constant_override("v_separation", sep)
	_add(f, children)
	return f

func col(children: Array = [], sep := 10) -> VBoxContainer:
	var c := VBoxContainer.new()
	c.add_theme_constant_override("separation", sep)
	_add(c, children)
	return c

func spacer() -> Control:
	var s := Control.new()
	s.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	s.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return s

func grow(c: Control) -> Control:
	c.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	return c

## Lưới tự chia cột (mỗi cột rộng ít nhất min_w).
func grid(min_w := 230, sep := 18) -> Container:
	var g := AutoGrid.new()
	g.min_col = min_w
	g.sep = sep
	g.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	return g

func _add(parent: Node, children: Array) -> void:
	for c in children:
		if c is Node:
			parent.add_child(c)
		elif c is Array:
			_add(parent, c)

## Khung: wood (chữ nâu) | gray | blue (chữ sáng) | note.
func panel(children: Array, variant := "wood") -> PanelContainer:
	var p := PanelContainer.new()
	p.theme_type_variation = "Panel" + variant.capitalize()
	p.theme = cream if variant == "blue" else ink
	var c := col(children)
	p.add_child(c)
	return p

## Thẻ có tiêu đề trên dải gỗ: head = các Control trên tiêu đề.
func card(head: Array, body: Array, variant := "wood") -> PanelContainer:
	var p := PanelContainer.new()
	p.theme_type_variation = "Card" + variant.capitalize()
	p.theme = ink
	var v := col([], 12)
	var h := row(head, 8)
	h.custom_minimum_size.y = 24
	h.clip_contents = true
	if variant == "red":
		h.theme = cream
	v.add_child(h)
	var b := col(body, 8)
	b.size_flags_vertical = Control.SIZE_EXPAND_FILL
	v.add_child(b)
	p.add_child(v)
	return p

## Phần đầu trang: phần đầu (nút quay lại, icon, tiêu đề H1 và chữ ngay sau nó) giãn ra; các nút sau tiêu đề
## nằm cuối dòng và tự xuống dòng khi cửa sổ hẹp (0.6.0: cửa sổ 1/3 màn hình không còn tràn ngang).
func page_head(children: Array) -> Container:
	var flat: Array = []
	_flatten(children, flat)
	var h1 := -1
	for i in flat.size():
		if flat[i] is Label and (flat[i] as Label).theme_type_variation == "H1":
			h1 = i
			break
	var f := HFlowContainer.new()
	f.add_theme_constant_override("h_separation", 12)
	f.add_theme_constant_override("v_separation", 8)
	f.alignment = FlowContainer.ALIGNMENT_END
	var lead := row([], 12)
	lead.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	f.add_child(lead)
	for i in flat.size():
		var c: Control = flat[i]
		if h1 < 0 or i <= h1 or (not (c is BaseButton) and lead.get_child_count() == i):
			lead.add_child(c)
			if i == h1:
				c.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		else:
			c.size_flags_vertical = Control.SIZE_SHRINK_CENTER
			f.add_child(c)
	return f

func _flatten(children: Array, out: Array) -> void:
	for c in children:
		if c is Control:
			out.append(c)
		elif c is Array:
			_flatten(c, out)

## Khung cuộn dọc cho trang: trả về [ScrollContainer, VBox nội dung].
func scroll_page(margin := Vector4(26, 22, 26, 40)) -> Array:
	var sc := ScrollContainer.new()
	# cửa sổ rất hẹp: cuộn ngang thay vì đè chữ
	sc.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_AUTO
	sc.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	sc.size_flags_vertical = Control.SIZE_EXPAND_FILL
	var m := MarginContainer.new()
	m.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	m.add_theme_constant_override("margin_left", int(margin.x))
	m.add_theme_constant_override("margin_top", int(margin.y))
	m.add_theme_constant_override("margin_right", int(margin.z))
	m.add_theme_constant_override("margin_bottom", int(margin.w))
	sc.add_child(m)
	var v := col([], 16)
	v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	m.add_child(v)
	return [sc, v]

func clear(node: Node) -> void:
	for c in node.get_children():
		node.remove_child(c)
		c.queue_free()

# ---------------- ô nhập ----------------

class Field extends VBoxContainer:
	var input: LineEdit
	var err: Label
	func set_error(key) -> void:
		var k: String = "" if key == null else str(key)
		err.text = I18n.t(k) if k != "" else ""
		err.visible = k != ""
	func value() -> String:
		return input.text

## o: label, value, placeholder, secret, max_length, numeric, on_input(v), on_enter()
func field(o: Dictionary) -> Field:
	var f := Field.new()
	f.add_theme_constant_override("separation", 4)
	f.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	if o.get("label", "") != "":
		f.add_child(text(o.label, {}, "Small"))
	var e := LineEdit.new()
	e.text = o.get("value", "")
	e.secret = o.get("secret", false)
	e.custom_minimum_size.y = 44
	e.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	if o.has("placeholder"):
		e.placeholder_text = I18n.t(o.placeholder)
	if o.has("max_length"):
		e.max_length = o.max_length
	if o.has("name"):
		e.name = o.name
	elif o.get("label", "") != "":
		e.name = String(o.label).replace(".", "_")
	if o.get("numeric", false):
		e.virtual_keyboard_type = LineEdit.KEYBOARD_TYPE_NUMBER
		e.text_changed.connect(func(v: String) -> void:
			var d := ""
			for ch in v:
				if ch >= "0" and ch <= "9":
					d += ch
			if d != v:
				e.text = d
				e.caret_column = d.length())
	if o.has("on_input"):
		e.text_changed.connect(o.on_input)
	if o.has("on_enter"):
		var cb: Callable = o.on_enter
		e.text_submitted.connect(func(_v: String) -> void: cb.call())
	f.input = e
	f.add_child(e)
	f.err = raw("", "Err")
	f.err.visible = false
	f.err.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	f.add_child(f.err)
	return f

class Area extends VBoxContainer:
	var input: TextEdit

## Ô nhiều dòng. o: label, value, rows, placeholder, on_input(v)
func textarea(o: Dictionary) -> Area:
	var a := Area.new()
	a.add_theme_constant_override("separation", 4)
	a.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	if o.get("label", "") != "":
		a.add_child(text(o.label, {}, "Small"))
	var e := TextEdit.new()
	e.text = o.get("value", "")
	e.custom_minimum_size.y = 26 * int(o.get("rows", 8)) + 20
	e.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
	e.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	if o.has("placeholder"):
		e.placeholder_text = I18n.t(o.placeholder)
	if o.has("on_input"):
		var cb: Callable = o.on_input
		e.text_changed.connect(func() -> void: cb.call(e.text))
	a.input = e
	a.add_child(e)
	return a

## Hộp chọn. o: label, value, options [{value, label, raw?}], on_change(v)
func select(o: Dictionary) -> VBoxContainer:
	var box := col([], 4)
	box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	if o.get("label", "") != "":
		box.add_child(text(o.label, {}, "Small"))
	var ob := OptionButton.new()
	ob.custom_minimum_size.y = 44
	ob.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	ob.theme_type_variation = "Select"
	if o.get("label", "") != "":
		ob.name = String(o.label).replace(".", "_")
	var values: Array = []
	for op in o.options:
		ob.add_item(str(op.label) if op.get("raw", false) else I18n.t(op.label))
		values.append(str(op.value))
	ob.selected = maxi(0, values.find(str(o.get("value", ""))))
	ob.get_popup().theme = ink
	var cb: Callable = o.get("on_change", Callable())
	ob.item_selected.connect(func(i: int) -> void:
		Sfx.play("clicked-in")
		if cb.is_valid():
			cb.call(values[i]))
	box.add_child(ob)
	box.set_meta("option", ob)
	return box

## Ô tích. o: label, checked, on_change(v)
func checkbox(o: Dictionary) -> Button:
	var b := Button.new()
	b.theme_type_variation = "BtnGhost_md"
	b.toggle_mode = true
	b.button_pressed = o.get("checked", false)
	b.text = I18n.t(o.label)
	b.alignment = HORIZONTAL_ALIGNMENT_LEFT
	b.custom_minimum_size.y = 44
	# chữ dài xuống dòng (cửa sổ hẹp / tiếng Việt dài hơn) thay vì làm trang tràn ngang
	b.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	b.custom_minimum_size.x = 160
	b.name = String(o.label).replace(".", "_")
	var on := Look.scaled("check-on.png", 28.0 / 109.0)
	var off := Look.scaled("check-off.png", 28.0 / 109.0)
	b.icon = on if b.button_pressed else off
	var cb: Callable = o.get("on_change", Callable())
	b.toggled.connect(func(v: bool) -> void:
		b.icon = on if v else off
		Sfx.play("clicked-in" if v else "clicked-out")
		if cb.is_valid():
			cb.call(v))
	return b

## Thanh trượt. o: label, min, max, step, value, format(v)->String, on_input(v)
func slider(o: Dictionary) -> VBoxContainer:
	var box := col([], 4)
	box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	if o.get("label", "") != "":
		box.add_child(text(o.label, {}, "Small"))
	var s := HSlider.new()
	s.min_value = o.get("min", 0)
	s.max_value = o.get("max", 100)
	s.step = o.get("step", 1)
	s.value = o.get("value", 0)
	s.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	s.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	s.custom_minimum_size.y = 24
	var fmt: Callable = o.get("format", func(v: float) -> String: return str(v))
	var out := raw(fmt.call(s.value))
	out.custom_minimum_size.x = 72
	out.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	var cb: Callable = o.get("on_input", Callable())
	s.value_changed.connect(func(v: float) -> void:
		out.text = fmt.call(v)
		if cb.is_valid():
			cb.call(v))
	box.add_child(row([s, out], 8))
	box.set_meta("slider", s)
	return box

class Bar extends PanelContainer:
	var fill: ColorRect
	var value := 0.0
	func set_value(v: float) -> void:
		value = clampf(v, 0.0, 1.0)
		queue_sort()
	func _notification(what: int) -> void:
		if what == NOTIFICATION_SORT_CHILDREN and fill:
			var r := Rect2(Vector2(5, 5), size - Vector2(10, 10))
			fill.position = r.position
			fill.size = Vector2(r.size.x * value, r.size.y)

func progress(v := 0.0) -> Bar:
	var b := Bar.new()
	b.theme_type_variation = "Progress"
	b.custom_minimum_size = Vector2(80, 20)
	b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var holder := Control.new()
	holder.mouse_filter = Control.MOUSE_FILTER_IGNORE
	b.add_child(holder)
	b.fill = ColorRect.new()
	b.fill.color = Look.OK
	b.fill.mouse_filter = Control.MOUSE_FILTER_IGNORE
	holder.add_child(b.fill)
	b.set_value(v)
	b.resized.connect(func() -> void: b.set_value(b.value))
	return b

# ---------------- thông báo / hộp thoại ----------------

## kind: info | ok | error
## action: {label, on_click} — nút phụ trong thông báo (vd. "Xem" khi có bản cập nhật).
func toast(key: String, kind := "info", params: Dictionary = {}, action: Dictionary = {}) -> void:
	Sfx.play("warning" if kind == "error" else ("success" if kind == "ok" else "dialogue-blip"))
	# cùng thông báo (vd. "Size: 120%" khi bấm Ctrl+= liên tục) hoặc cùng nhóm (action.group, vd. "sắp hết hạn" rồi
	# "đã hết hạn") → thay cái cũ; tối đa 4 cái cùng lúc
	var group: String = str(action.get("group", key))
	for old in _toasts.get_children():
		if old.get_meta("key", "") == group:
			old.queue_free()
			_toasts.remove_child(old)
	while _toasts.get_child_count() >= 4:
		var first := _toasts.get_child(0)
		_toasts.remove_child(first)
		first.queue_free()
	var p := PanelContainer.new()
	p.theme_type_variation = "ToastError" if kind == "error" else "Toast"
	p.theme = cream if kind == "error" else ink
	p.custom_minimum_size.x = 260
	p.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var l := raw(I18n.t(key, params))
	l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	l.custom_minimum_size.x = 300
	var line := row([icon("cross" if kind == "error" else ("tick" if kind == "ok" else "star")), l], 8)
	# lỗi của hệ thống (err.*) có nút mở log; lỗi do dữ liệu người dùng nhập thì không cần
	if not action.is_empty():
		p.mouse_filter = Control.MOUSE_FILTER_PASS
		var act := link(str(action.label), func() -> void:
			p.queue_free()
			(action.on_click as Callable).call())
		act.name = "toast_action"
		act.custom_minimum_size.y = 44
		p.add_child(col([line, act], 2))
	elif kind == "error" and on_open_logs.is_valid() and key.begins_with("err."):
		p.mouse_filter = Control.MOUSE_FILTER_PASS
		var logs := link("err.openLogs", on_open_logs)
		logs.name = "toast_logs"
		logs.custom_minimum_size.y = 44
		p.add_child(col([line, logs], 2))
	else:
		p.add_child(line)
	p.name = "toast"
	p.set_meta("key", group)
	_toasts.add_child(p)
	var tw := p.create_tween()
	tw.tween_interval(6.0 if kind == "error" else (12.0 if not action.is_empty() else 3.6))
	tw.tween_property(p, "modulate:a", 0.0, 0.4)
	tw.tween_callback(p.queue_free)

class Modal extends CanvasLayer:
	signal closed
	var box: PanelContainer
	var body: VBoxContainer
	var _done := false
	func close() -> void:
		if _done:
			return
		_done = true
		Sfx.play("menu-close")
		closed.emit()
		queue_free()
	func _unhandled_input(e: InputEvent) -> void:
		if e.is_action_pressed("ui_cancel"):
			get_viewport().set_input_as_handled()
			close()

## o: title, body [Control], actions [{label, variant, on_click}] (không on_click = đóng), on_close, wide
func modal(o: Dictionary) -> Modal:
	var m := Modal.new()
	m.layer = 40
	var dim := ColorRect.new()
	dim.color = Color(0.08, 0.05, 0.06, 0.72)
	dim.set_anchors_preset(Control.PRESET_FULL_RECT)
	m.add_child(dim)
	var center := CenterContainer.new()
	center.set_anchors_preset(Control.PRESET_FULL_RECT)
	center.mouse_filter = Control.MOUSE_FILTER_PASS
	m.add_child(center)
	dim.gui_input.connect(func(e: InputEvent) -> void:
		if e is InputEventMouseButton and e.pressed and e.button_index == MOUSE_BUTTON_LEFT:
			m.close())
	var body := col([], 10)
	body.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_add(body, o.get("body", []))
	var head := row([text(o.title, {}, "H2"), spacer(), button({icon = "cross", variant = "ghost", size = "sm", title = "common.close", on_click = m.close, name = "close"})])
	var acts := row([], 8)
	acts.alignment = BoxContainer.ALIGNMENT_END
	for a in o.get("actions", []):
		var a2: Dictionary = a.duplicate()
		if not a2.has("on_click"):
			a2.on_click = m.close
		acts.add_child(button(a2))
	var box := panel([head, body, acts] if acts.get_child_count() else [head, body])
	box.custom_minimum_size.x = mini(760 if o.get("wide", false) else 460, int(get_tree().root.get_visible_rect().size.x) - 24)
	box.name = "modal"
	center.add_child(box)
	m.box = box
	m.body = body
	if o.has("on_close"):
		m.closed.connect(o.on_close)
	get_tree().root.add_child(m)
	Sfx.play("menu-open")
	# đưa con trỏ vào ô nhập đầu tiên
	var first := _first_input(body)
	if first:
		first.call_deferred("grab_focus")
	return m

func _first_input(n: Node) -> Control:
	for c in n.get_children():
		if c is LineEdit or c is TextEdit:
			return c
		var x := _first_input(c)
		if x:
			return x
	return null

## Hỏi xác nhận; trả true nếu bấm OK.
func confirm(title_key: String, body_key: String, params: Dictionary = {}) -> bool:
	var res := [false]
	var ref := {}
	var m := modal({title = title_key, body = [para(body_key, params)], actions = [
		{label = "common.cancel", variant = "white"},
		{label = "common.ok", variant = "red", on_click = func() -> void:
			res[0] = true
			ref.m.close()},
	]})
	ref.m = m
	await m.closed
	return res[0]

## Chọn file (hộp chọn file của Windows). filters: ["*.lrc, *.srt ; Lyrics"]. Trả "" nếu huỷ.
func pick_file(filters: PackedStringArray) -> String:
	if not e2e_pick.is_empty():
		return e2e_pick.pop_front()
	var d := FileDialog.new()
	d.file_mode = FileDialog.FILE_MODE_OPEN_FILE
	d.access = FileDialog.ACCESS_FILESYSTEM
	d.use_native_dialog = true
	d.filters = filters
	d.current_dir = OS.get_system_dir(OS.SYSTEM_DIR_DOCUMENTS)
	get_tree().root.add_child(d)
	var res := [""]
	d.file_selected.connect(func(p: String) -> void: res[0] = p)
	d.popup_centered_ratio(0.6)
	await d.visibility_changed
	if d.visible:
		await d.visibility_changed
	await get_tree().process_frame
	d.queue_free()
	return res[0]

## Chọn nhiều file. Trả mảng rỗng nếu huỷ.
func pick_files(filters: PackedStringArray) -> PackedStringArray:
	if not e2e_pick.is_empty():
		var one: Variant = e2e_pick.pop_front()
		return PackedStringArray(one.split("|")) if str(one) != "" else PackedStringArray()
	var d := FileDialog.new()
	d.file_mode = FileDialog.FILE_MODE_OPEN_FILES
	d.access = FileDialog.ACCESS_FILESYSTEM
	d.use_native_dialog = true
	d.filters = filters
	d.current_dir = OS.get_system_dir(OS.SYSTEM_DIR_DOCUMENTS)
	get_tree().root.add_child(d)
	var res := [PackedStringArray()]
	d.files_selected.connect(func(p: PackedStringArray) -> void: res[0] = p)
	d.popup_centered_ratio(0.6)
	await d.visibility_changed
	if d.visible:
		await d.visibility_changed
	await get_tree().process_frame
	d.queue_free()
	return res[0]

## Lưu file (hộp lưu của Windows). Trả "" nếu huỷ.
func save_file(default_name: String, filters: PackedStringArray) -> String:
	if not e2e_pick.is_empty():
		return e2e_pick.pop_front()
	var d := FileDialog.new()
	d.file_mode = FileDialog.FILE_MODE_SAVE_FILE
	d.access = FileDialog.ACCESS_FILESYSTEM
	d.use_native_dialog = true
	d.filters = filters
	d.current_dir = OS.get_system_dir(OS.SYSTEM_DIR_DOCUMENTS)
	d.current_file = default_name
	get_tree().root.add_child(d)
	var res := [""]
	d.file_selected.connect(func(p: String) -> void: res[0] = p)
	d.popup_centered_ratio(0.6)
	await d.visibility_changed
	if d.visible:
		await d.visibility_changed
	await get_tree().process_frame
	d.queue_free()
	return res[0]

## Văn bản hướng dẫn: dòng "# " = tiêu đề, "- " = gạch đầu dòng, dòng trống = đoạn mới.
func guide(key: String) -> VBoxContainer:
	var box := col([], 6)
	box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	for line in I18n.t(key).split("\n"):
		if line.begins_with("# "):
			box.add_child(wrapl(raw(line.substr(2), "H3")))
			(box.get_child(-1) as Label).theme_type_variation = "Accent"
			(box.get_child(-1) as Label).add_theme_font_size_override("font_size", 20)
		elif line.begins_with("- "):
			var dot := raw("•")
			dot.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
			box.add_child(row([dot, wrapl(raw(line.substr(2)))], 8))
		elif line.strip_edges() != "":
			box.add_child(wrapl(raw(line)))
	return box

func empty(key: String, ic := "note") -> VBoxContainer:
	var v := col([icon(ic, 5), para(key)], 12)
	v.alignment = BoxContainer.ALIGNMENT_CENTER
	(v.get_child(1) as Label).horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	(v.get_child(0) as Control).size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	v.custom_minimum_size.y = 160
	v.modulate.a = 0.85
	return v

func sfx(name: String) -> void:
	Sfx.play(name)
