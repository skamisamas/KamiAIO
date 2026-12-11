# Dùng chung cho các màn chào (cài đặt / đăng nhập / PIN): nền + logo + khung gỗ ở giữa.
extends RefCounted

## Màn giữa: logo chữ phía trên, panel gỗ chứa nội dung (rộng w).
static func center_screen(root: Control, children: Array, w := 480.0) -> VBoxContainer:
	Ui.clear(root)
	var sc := ScrollContainer.new()
	sc.set_anchors_preset(Control.PRESET_FULL_RECT)
	sc.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	root.add_child(sc)
	var center := CenterContainer.new()
	center.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	center.size_flags_vertical = Control.SIZE_EXPAND_FILL
	sc.add_child(center)
	var stack := Ui.col([], 18)
	stack.custom_minimum_size.x = w
	var logo := Ui.image("res://assets/ui/brand/logo-wide.png", 3.0)
	logo.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	stack.add_child(logo)
	var box := Ui.col(children, 10)
	stack.add_child(Ui.panel([box]))
	var m := MarginContainer.new()
	for k in ["margin_top", "margin_bottom"]:
		m.add_theme_constant_override(k, 24)
	m.add_child(stack)
	center.add_child(m)
	return box

static func title(key: String, ic: String) -> HBoxContainer:
	var r := Ui.row([Ui.icon(ic, 3), Ui.text(key, {}, "H1")], 12)
	r.alignment = BoxContainer.ALIGNMENT_CENTER
	return r
