# Menu "Bố cục" (nút trên thanh trên → hộp chọn có hình minh hoạ từng bố cục).
extends RefCounted

const Layout := preload("res://shared/layout.gd")
const Diagram := preload("res://features/studio/diagram.gd")

## Nút cho thanh trên của khung app.
static func menu_button(compact := false) -> Button:
	return Ui.button({label = "" if compact else "studio.layout", icon = "layout", variant = "white", size = "sm",
		title = "studio.layoutHint", name = "layout_menu", on_click = func() -> void: open_menu()})

## phím tắt của một bố cục
static func hotkey(kind: String) -> String:
	var i := Layout.KINDS.find(kind)
	return "Ctrl+Alt+%d" % (i + 1 if i >= 0 else 0)

static func open_menu() -> void:
	var ref := {}
	var body: Array = [Ui.para("studio.layoutIntro", {}, "Small")]
	if not Studio.connected():
		body.append(Ui.panel([Ui.row([Ui.dot(false), Ui.wrapl(Ui.text("studio.notOpen", {}, "Small")),
			Ui.button({label = "shell.bandlab", icon = "plug", variant = "white", size = "sm", name = "layout_open_bandlab", on_click = func() -> void:
				var r := await Studio.open_bandlab()
				if not r.ok:
					Ui.toast(r.key, "error")})], 8)], "note"))
	var grid := Ui.grid(200, 12)
	for k in Layout.KINDS + [Layout.FREE]:
		grid.add_child(_option(k, func() -> void:
			ref.m.close()
			var r := await Studio.apply(k)
			if not r.ok:
				Ui.toast(r.key, "error")
			elif k != Layout.FREE and not bool(r.bandlab.get("ok", true)) and r.bandlab.get("pending", false):
				Ui.toast("studio.pending", "info")))
	# cửa sổ hẹp / thấp (bố cục 1/3): danh sách cuộn trong hộp
	var view := Ui.get_tree().root.get_visible_rect().size
	if view.x < 1000 or view.y < 760:
		var sc := ScrollContainer.new()
		sc.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
		sc.custom_minimum_size.y = maxf(180.0, view.y - 300.0)
		grid.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		sc.add_child(grid)
		body.append(sc)
	else:
		body.append(grid)
	body.append(Ui.checkbox({label = "studio.auto", checked = Studio.auto_layout(), on_change = func(v: bool) -> void: Studio.set_option("layout_auto", v)}))
	ref.m = Ui.modal({title = "studio.layoutTitle", body = body, wide = true})

static func _option(kind: String, on_pick: Callable) -> Button:
	var b := Button.new()
	b.theme_type_variation = "BtnWood_md" if Studio.layout == kind else "BtnWhite_md"
	b.custom_minimum_size = Vector2(200, 168)
	b.name = "layout_" + kind
	b.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	b.tooltip_text = I18n.t("studio.desc." + kind)
	var m := MarginContainer.new()
	m.set_anchors_preset(Control.PRESET_FULL_RECT)
	m.mouse_filter = Control.MOUSE_FILTER_IGNORE
	for side in ["margin_left", "margin_right", "margin_top", "margin_bottom"]:
		m.add_theme_constant_override(side, 10)
	var v := Ui.col([], 6)
	v.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var d := Diagram.new(kind)
	d.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	v.add_child(d)
	var name := Ui.text("studio.kind." + kind, {}, "")
	name.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	name.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	v.add_child(name)
	var hint := Ui.raw(hotkey(kind), "Small")
	hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	v.add_child(hint)
	for c in [name, hint]:
		(c as Control).mouse_filter = Control.MOUSE_FILTER_IGNORE
	m.add_child(v)
	b.add_child(m)
	b.mouse_entered.connect(func() -> void: Sfx.play("highlight"))
	b.pressed.connect(func() -> void:
		Sfx.play("button-pressed")
		on_pick.call())
	return b
