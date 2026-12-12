# Look dựng từ FullAsset: thu nhỏ ảnh 9-slice về đúng cỡ hiển thị rồi làm StyleBoxTexture, font BoldPixels, màu.
# Hai theme: CREAM (chữ sáng, nền tối / panel xanh / nút đỏ) và INK (chữ nâu, trong panel gỗ / thẻ).
extends RefCounted

const BG := Color("#2b1f24")
const BG2 := Color("#3a2a2e")
const INK := Color("#4a2c27")
const INK_SOFT := Color("#7a5248")
const CREAM := Color("#fff8e4")
const CREAM2 := Color("#f3e3c6")
const WOOD := Color("#db9877")
const WOOD_DARK := Color("#a4523f")
const RED := Color("#f35f63")
const BLUE := Color("#0f96bb")
const GOLD := Color("#e1c432")
const OK := Color("#6cc644")
const ERR := Color("#b3262b")

const UI := "res://assets/ui/"

static var _cache := {}
static var font: FontFile

static func get_font() -> FontFile:
	if font == null:
		font = load(UI + "font/boldpixels.ttf")
		# Font gốc 16 px/em. Cỡ 12–14 (không chia hết) mà tắt khử răng cưa thì mất cột điểm ảnh:
		# "c" thành "o", dấu tiếng Việt dính nhau. Khử răng cưa xám giữ nét ở 16/32 và rõ chữ ở cỡ nhỏ.
		font.antialiasing = TextServer.FONT_ANTIALIASING_GRAY
		font.hinting = TextServer.HINTING_NONE
		font.subpixel_positioning = TextServer.SUBPIXEL_POSITIONING_DISABLED
		var sys := SystemFont.new()
		sys.font_names = PackedStringArray(["Segoe UI", "Noto Sans", "DejaVu Sans", "Arial"])
		font.fallbacks = [sys]
	return font

## Ảnh thu nhỏ theo tỉ lệ s (giữ cache).
static func scaled(file: String, s: float) -> ImageTexture:
	var key := "%s@%s" % [file, s]
	if _cache.has(key):
		return _cache[key]
	var tex: Texture2D = load(UI + file)
	var img := tex.get_image()
	if img.is_compressed():
		img.decompress()
	img.convert(Image.FORMAT_RGBA8)
	img.resize(maxi(1, roundi(img.get_width() * s)), maxi(1, roundi(img.get_height() * s)), Image.INTERPOLATE_LANCZOS)
	var out := ImageTexture.create_from_image(img)
	_cache[key] = out
	return out

## 9-slice: slice = [trái, trên, phải, dưới] (px ảnh gốc), s = tỉ lệ thu nhỏ, pad = lề chữ thêm [t, tr, p, d].
static func nine(file: String, slice: Array, s: float, pad: Array = [0, 0, 0, 0], crop_x := 0.0) -> StyleBoxTexture:
	var sb := StyleBoxTexture.new()
	var tex := scaled(file, s)
	sb.texture = tex
	var m := [roundi(slice[0] * s), roundi(slice[1] * s), roundi(slice[2] * s), roundi(slice[3] * s)]
	sb.texture_margin_left = m[0]
	sb.texture_margin_top = m[1]
	sb.texture_margin_right = m[2]
	sb.texture_margin_bottom = m[3]
	if crop_x > 0:
		var cx := roundi(crop_x * s)
		sb.region_rect = Rect2(cx, 0, tex.get_width() - cx * 2, tex.get_height())
	sb.content_margin_left = m[0] + pad[0]
	sb.content_margin_top = m[1] + pad[1]
	sb.content_margin_right = m[2] + pad[2]
	sb.content_margin_bottom = m[3] + pad[3]
	return sb

static func flat(c: Color, radius := 0, pad := 0) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = c
	sb.set_corner_radius_all(radius)
	sb.set_content_margin_all(pad)
	return sb

static func _tint(sb: StyleBox, mod: Color) -> StyleBox:
	var c: StyleBox = sb.duplicate()
	if c is StyleBoxTexture:
		(c as StyleBoxTexture).modulate_color = mod
	return c

## Nút: biến thể (wood/white/red) × cỡ (sm/md/lg).
static func _button_type(t: Theme, name: String, file: String, size: String, text: Color) -> void:
	var s := 10.0 / 36.0
	var pad := [12, 1, 12, 4]
	var fs := 16
	if size == "sm":
		s = 9.0 / 36.0
		pad = [8, 0, 8, 2]
		fs = 14
	elif size == "lg":
		s = 11.0 / 36.0
		pad = [20, 2, 20, 5]
		fs = 20
	var normal := nine(file, [36, 36, 36, 46], s, pad)
	var pressed := normal.duplicate() as StyleBoxTexture
	pressed.content_margin_top += 2
	pressed.content_margin_bottom -= 2
	t.set_type_variation(name, "Button")
	t.set_stylebox("normal", name, normal)
	t.set_stylebox("hover", name, _tint(normal, Color(1.07, 1.07, 1.07)))
	t.set_stylebox("pressed", name, _tint(pressed, Color(0.94, 0.94, 0.94)))
	t.set_stylebox("hover_pressed", name, _tint(pressed, Color(0.94, 0.94, 0.94)))
	t.set_stylebox("disabled", name, _tint(normal, Color(0.62, 0.6, 0.6, 0.6)))
	t.set_stylebox("focus", name, _focus())
	t.set_color("font_color", name, text)
	t.set_color("font_hover_color", name, text)
	t.set_color("font_pressed_color", name, text)
	t.set_color("font_hover_pressed_color", name, text)
	t.set_color("font_focus_color", name, text)
	t.set_color("font_disabled_color", name, Color(text, 0.55))
	t.set_color("icon_normal_color", name, Color.WHITE)
	t.set_color("icon_disabled_color", name, Color(1, 1, 1, 0.5))
	t.set_font_size("font_size", name, fs)
	t.set_constant("h_separation", name, 8)

static func _focus() -> StyleBoxFlat:
	var f := StyleBoxFlat.new()
	f.draw_center = false
	f.border_color = GOLD
	f.set_border_width_all(2)
	f.set_corner_radius_all(4)
	f.set_expand_margin_all(2)
	return f

static func _panel_type(t: Theme, name: String, sb: StyleBox) -> void:
	t.set_type_variation(name, "PanelContainer")
	t.set_stylebox("panel", name, sb)

static func build(text: Color) -> Theme:
	var t := Theme.new()
	t.default_font = get_font()
	t.default_font_size = 16
	var dark := text.v < 0.5
	t.set_color("font_color", "Label", text)
	t.set_constant("line_spacing", "Label", 2)
	# chữ
	for v in [["H1", 32], ["H2", 24], ["H3", 20], ["Small", 13], ["Big", 22]]:
		t.set_type_variation(v[0], "Label")
		t.set_font_size("font_size", v[0], v[1])
	t.set_type_variation("Muted", "Label")
	t.set_color("font_color", "Muted", Color(text, 0.7))
	t.set_type_variation("SmallMuted", "Label")
	t.set_font_size("font_size", "SmallMuted", 13)
	t.set_color("font_color", "SmallMuted", Color(text, 0.7))
	t.set_type_variation("Err", "Label")
	t.set_font_size("font_size", "Err", 13)
	t.set_color("font_color", "Err", ERR if dark else Color("#ff9a9a"))
	t.set_type_variation("Accent", "Label")
	t.set_color("font_color", "Accent", WOOD_DARK if dark else GOLD)
	t.set_type_variation("Badge", "Label")
	t.set_font_size("font_size", "Badge", 12)
	t.set_color("font_color", "Badge", CREAM)
	t.set_stylebox("normal", "Badge", flat(INK, 6, 0))
	(t.get_stylebox("normal", "Badge") as StyleBoxFlat).content_margin_left = 6
	(t.get_stylebox("normal", "Badge") as StyleBoxFlat).content_margin_right = 6
	(t.get_stylebox("normal", "Badge") as StyleBoxFlat).content_margin_bottom = 2
	for b in [["BadgeGold", GOLD, INK], ["BadgeRed", RED, CREAM], ["BadgeOk", OK, INK]]:
		t.set_type_variation(b[0], "Label")
		t.set_font_size("font_size", b[0], 12)
		t.set_color("font_color", b[0], b[2])
		var sb := flat(b[1], 6, 0)
		sb.content_margin_left = 6
		sb.content_margin_right = 6
		sb.content_margin_bottom = 2
		t.set_stylebox("normal", b[0], sb)
	# nút
	for size in ["sm", "md", "lg"]:
		_button_type(t, "BtnWood_" + size, "btn-wood.png", size, INK)
		_button_type(t, "BtnWhite_" + size, "btn-white.png", size, INK)
		_button_type(t, "BtnRed_" + size, "btn-red.png", size, CREAM)
		t.set_type_variation("BtnGhost_" + size, "Button")
		var e := StyleBoxEmpty.new()
		e.set_content_margin_all(4)
		t.set_stylebox("normal", "BtnGhost_" + size, e)
		t.set_stylebox("pressed", "BtnGhost_" + size, e)
		t.set_stylebox("disabled", "BtnGhost_" + size, e)
		t.set_stylebox("hover", "BtnGhost_" + size, flat(Color(1, 1, 1, 0.08), 8, 4))
		t.set_stylebox("focus", "BtnGhost_" + size, _focus())
		for k in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color"]:
			t.set_color(k, "BtnGhost_" + size, text)
		t.set_font_size("font_size", "BtnGhost_" + size, 14 if size == "sm" else 16)
	# mục menu bên
	t.set_type_variation("SideItem", "Button")
	var side := flat(Color(0, 0, 0, 0), 10, 0)
	side.content_margin_left = 10
	side.content_margin_right = 10
	t.set_stylebox("normal", "SideItem", side)
	t.set_stylebox("pressed", "SideItem", side)
	t.set_stylebox("hover", "SideItem", flat(Color(1, 1, 1, 0.06), 10, 0))
	(t.get_stylebox("hover", "SideItem") as StyleBoxFlat).content_margin_left = 10
	t.set_stylebox("focus", "SideItem", _focus())
	for k in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color"]:
		t.set_color(k, "SideItem", CREAM)
	t.set_constant("h_separation", "SideItem", 10)
	t.set_type_variation("SideItemActive", "Button")
	var act := nine("btn-wood.png", [36, 36, 36, 46], 8.0 / 36.0, [4, -2, 4, -2])
	for k in ["normal", "pressed", "hover", "hover_pressed"]:
		t.set_stylebox(k, "SideItemActive", act)
	t.set_stylebox("focus", "SideItemActive", _focus())
	for k in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color", "font_hover_pressed_color"]:
		t.set_color(k, "SideItemActive", INK)
	t.set_constant("h_separation", "SideItemActive", 10)
	# link
	t.set_type_variation("LinkBtn", "Button")
	var none := StyleBoxEmpty.new()
	none.set_content_margin_all(6)
	for k in ["normal", "pressed", "hover", "disabled"]:
		t.set_stylebox(k, "LinkBtn", none)
	t.set_stylebox("focus", "LinkBtn", _focus())
	for k in ["font_color", "font_pressed_color", "font_focus_color"]:
		t.set_color(k, "LinkBtn", WOOD_DARK if dark else GOLD)
	t.set_color("font_hover_color", "LinkBtn", INK if dark else CREAM)
	# ô nhập (LineEdit / TextEdit / OptionButton) dùng nút trắng
	var input := nine("btn-white.png", [36, 36, 36, 46], 8.0 / 36.0, [8, 3, 8, 5])
	for ty in ["LineEdit", "TextEdit"]:
		t.set_stylebox("normal", ty, input)
		t.set_stylebox("focus", ty, _focus())
		t.set_stylebox("read_only", ty, _tint(input, Color(0.9, 0.9, 0.9)))
		t.set_color("font_color", ty, INK)
		t.set_color("font_uneditable_color", ty, Color(INK, 0.8))
		t.set_color("font_readonly_color", ty, Color(INK, 0.8))
		t.set_color("font_placeholder_color", ty, Color(INK, 0.45))
		t.set_color("caret_color", ty, INK)
		t.set_color("selection_color", ty, Color(WOOD, 0.7))
		t.set_color("font_selected_color", ty, INK)
	t.set_constant("minimum_character_width", "LineEdit", 4)
	t.set_type_variation("Select", "OptionButton")
	var sel := nine("btn-white.png", [36, 36, 36, 46], 8.0 / 36.0, [8, 3, 30, 5])
	for k in ["normal", "hover", "pressed", "hover_pressed", "focus"]:
		t.set_stylebox(k, "OptionButton", sel if k != "focus" else _focus())
	for k in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color", "font_hover_pressed_color"]:
		t.set_color(k, "OptionButton", INK)
	t.set_icon("arrow", "OptionButton", _icon_scaled("icons/arrow.png", 2))
	t.set_constant("arrow_margin", "OptionButton", 8)
	# menu bật ra (danh sách của OptionButton)
	var pop := nine("panel-wood.png", [60, 60, 60, 70], 0.2, [2, 2, 2, 2])
	t.set_stylebox("panel", "PopupMenu", pop)
	t.set_stylebox("hover", "PopupMenu", flat(Color(WOOD_DARK, 0.35), 6))
	t.set_color("font_color", "PopupMenu", INK)
	t.set_color("font_hover_color", "PopupMenu", INK)
	t.set_constant("v_separation", "PopupMenu", 8)
	t.set_stylebox("panel", "TooltipPanel", flat(INK, 6, 6))
	t.set_color("font_color", "TooltipLabel", CREAM)
	# thanh trượt
	var track := flat(Color(INK, 0.35) if dark else Color(CREAM, 0.25), 4)
	track.content_margin_top = 4
	track.content_margin_bottom = 4
	t.set_stylebox("slider", "HSlider", track)
	var fill := flat(WOOD_DARK if dark else WOOD, 4)
	fill.content_margin_top = 4
	fill.content_margin_bottom = 4
	t.set_stylebox("grabber_area", "HSlider", fill)
	t.set_stylebox("grabber_area_highlight", "HSlider", fill)
	t.set_icon("grabber", "HSlider", _icon_scaled("icons/note.png", 2) if false else _knob())
	t.set_icon("grabber_highlight", "HSlider", _knob())
	# khung
	_panel_type(t, "PanelWood", nine("panel-wood.png", [60, 60, 60, 70], 0.3, [6, 4, 6, 4]))
	_panel_type(t, "PanelGray", nine("panel-gray.png", [60, 60, 60, 70], 0.3, [6, 4, 6, 4]))
	_panel_type(t, "PanelBlue", nine("panel-blue.png", [60, 60, 60, 70], 0.3, [6, 4, 6, 4]))
	_panel_type(t, "PanelNote", nine("note.png", [70, 30, 30, 30], 0.32, [8, 4, 8, 4]))
	var cw := nine("card-wood.png", [52, 84, 52, 56], 0.36, [0, 0, 0, 0])
	cw.content_margin_top = 6
	cw.content_margin_left = 18
	cw.content_margin_right = 18
	_panel_type(t, "CardWood", cw)
	var cr := nine("card-red.png", [52, 84, 52, 56], 0.36, [0, 0, 0, 0])
	cr.content_margin_top = 6
	cr.content_margin_left = 18
	cr.content_margin_right = 18
	_panel_type(t, "CardRed", cr)
	_panel_type(t, "Slot", nine("slot.png", [30, 30, 30, 30], 8.0 / 30.0))
	_panel_type(t, "SlotOn", nine("slot-selected.png", [30, 30, 30, 30], 8.0 / 30.0))
	_panel_type(t, "Progress", nine("slot.png", [30, 30, 30, 30], 5.0 / 30.0))
	_panel_type(t, "Hotbar", nine("hotbar.png", [70, 60, 70, 60], 16.0 / 70.0, [8, 2, 8, 4]))
	var top := nine("bar-wood.png", [0, 0, 0, 60], 0.2, [14, 6, 14, 2], 60)
	_panel_type(t, "TopBar", top)
	_panel_type(t, "Toast", nine("btn-white.png", [36, 36, 36, 46], 10.0 / 36.0, [6, 0, 8, 2]))
	_panel_type(t, "ToastError", nine("btn-red.png", [36, 36, 36, 46], 10.0 / 36.0, [6, 0, 8, 2]))
	_panel_type(t, "Flat", StyleBoxEmpty.new())
	# cuộn
	t.set_stylebox("panel", "ScrollContainer", StyleBoxEmpty.new())
	var grab := flat(Color(CREAM, 0.25) if not dark else Color(INK, 0.35), 4)
	t.set_stylebox("grabber", "VScrollBar", grab)
	t.set_stylebox("grabber_highlight", "VScrollBar", flat(Color(GOLD, 0.6), 4))
	t.set_stylebox("grabber_pressed", "VScrollBar", flat(GOLD, 4))
	var sc := flat(Color(0, 0, 0, 0.12), 4)
	sc.content_margin_left = 6
	t.set_stylebox("scroll", "VScrollBar", sc)
	t.set_constant("separation", "VBoxContainer", 10)
	t.set_constant("separation", "HBoxContainer", 10)
	t.set_color("font_color", "CheckBox", text)
	return t

static func _knob() -> ImageTexture:
	var img := Image.create(14, 18, false, Image.FORMAT_RGBA8)
	img.fill(Color(0, 0, 0, 0))
	for y in 18:
		for x in 14:
			var edge := x == 0 or y == 0 or x == 13 or y == 17
			img.set_pixel(x, y, INK if edge else (CREAM if y < 12 else CREAM2))
	return ImageTexture.create_from_image(img)

static func _icon_scaled(file: String, s: int) -> ImageTexture:
	var tex: Texture2D = load(UI + file)
	var img := tex.get_image()
	if img.is_compressed():
		img.decompress()
	img.resize(img.get_width() * s, img.get_height() * s, Image.INTERPOLATE_NEAREST)
	return ImageTexture.create_from_image(img)
