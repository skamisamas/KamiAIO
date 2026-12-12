# Trang soạn lời: ô chữ bên trái, bản xem bên phải (đoạn, hợp âm trên chữ, số âm tiết mỗi dòng). Tự lưu.
extends VBoxContainer

const Pad := preload("pad.gd")

var sdk
var path := ""
var area
var preview := VBoxContainer.new()
var status: Label
var stats: Label
var _timer := Timer.new()
var _dirty := false

func setup(s, file: String) -> VBoxContainer:
	sdk = s
	path = file
	var ui = sdk.ui
	add_theme_constant_override("separation", 14)
	size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var text: Variant = sdk.files.read_text(path)
	status = ui.text("lyricsPad.saved", {}, "SmallMuted")
	add_child(ui.page_head([
		ui.button({icon = "arrow", variant = "white", size = "sm", title = "common.back", flip = true, on_click = func() -> void: sdk.nav.go("home")}),
		ui.icon("lyrics", 3),
		ui.raw(path.get_basename(), "H1"),
		status,
	]))
	var send_ok: bool = sdk.share.can_send("karaoke")
	add_child(ui.flow([
		ui.button({label = "lyricsPad.transposeDown", variant = "white", size = "sm", name = "pad_down", on_click = func() -> void: _transpose(-1)}),
		ui.button({label = "lyricsPad.transposeUp", variant = "white", size = "sm", name = "pad_up", on_click = func() -> void: _transpose(1)}),
		ui.button({label = "lyricsPad.sendKaraoke", icon = "mic", name = "pad_send", disabled = not send_ok, title = "lyricsPad.sendHint" if send_ok else "lyricsPad.noKaraoke", on_click = _send}),
		ui.button({label = "lyricsPad.saveAs", icon = "download", variant = "white", size = "sm", on_click = func() -> void:
			await sdk.files.save_as(path.get_file(), area.input.text, PackedStringArray(["*.txt ; Text"]))}),
	]))
	area = ui.textarea({value = str(text) if text != null else "", rows = 18, placeholder = "lyricsPad.placeholder", on_input = func(_v: String) -> void: _changed()})
	area.input.name = "pad_text"
	area.input.add_theme_font_size_override("font_size", 18)
	stats = ui.raw("", "Badge")
	var left: VBoxContainer = ui.col([area, ui.flow([stats, ui.text("lyricsPad.syntax", {}, "SmallMuted")])], 8)
	left.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	left.size_flags_stretch_ratio = 1.2
	preview.add_theme_constant_override("separation", 6)
	var right: PanelContainer = ui.panel([ui.text("lyricsPad.preview", {}, "H3"), preview], "note")
	right.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var cols := BoxContainer.new()
	cols.add_theme_constant_override("separation", 16)
	cols.add_child(left)
	cols.add_child(right)
	cols.resized.connect(func() -> void: cols.vertical = cols.size.x < 820)
	add_child(cols)
	_timer.one_shot = true
	_timer.wait_time = 0.8
	_timer.timeout.connect(_save)
	add_child(_timer)
	_draw()
	return self

func cleanup() -> void:
	if _dirty:
		_save()

func _changed() -> void:
	_dirty = true
	status.text = sdk.t("lyricsPad.saving")
	_timer.start()
	_draw()

func _save() -> void:
	if not _dirty:
		return
	_dirty = false
	var ok: bool = sdk.files.write_text(path, area.input.text)
	status.text = sdk.t("lyricsPad.saved" if ok else "lyricsPad.saveFailed")

func _transpose(n: int) -> void:
	var caret: int = area.input.get_caret_line()
	area.input.text = Pad.transpose_text(area.input.text, n)
	area.input.set_caret_line(caret)
	_changed()

func _send() -> void:
	var clean := Pad.to_karaoke(area.input.text)
	if clean == "":
		sdk.ui.toast("lyricsPad.nothing", "error")
		return
	_save()
	var r: Dictionary = await sdk.share.send("karaoke", "lyrics", {title = path.get_basename(), text = clean})
	if r.ok:
		sdk.ui.toast("lyricsPad.sent", "ok")
	else:
		sdk.ui.toast(r.error if str(r.error) != "" else "lyricsPad.noKaraoke", "error")

func _draw() -> void:
	var ui = sdk.ui
	var text: String = area.input.text
	stats.text = sdk.t("lyricsPad.stats", Pad.stats(text))
	ui.clear(preview)
	var secs: Array = Pad.parse(text)
	if secs.is_empty():
		preview.add_child(ui.para("lyricsPad.previewEmpty", {}, "SmallMuted"))
		return
	for sec in secs:
		if str(sec.name) != "":
			preview.add_child(ui.raw(str(sec.name), "H3"))
		for l in sec.lines:
			preview.add_child(_line(l))

## Một dòng: ô số âm tiết + các khúc chữ, hợp âm nằm trên khúc bắt đầu tại nó.
func _line(l: Dictionary) -> Control:
	var ui = sdk.ui
	var n: Label = ui.raw(str(l.syllables), "BadgeGold")
	n.custom_minimum_size.x = 40
	n.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	n.tooltip_text = sdk.t("lyricsPad.syllables")
	n.mouse_filter = Control.MOUSE_FILTER_PASS
	var segs := HFlowContainer.new()
	segs.add_theme_constant_override("h_separation", 0)
	segs.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var text: String = l.text
	var names := {}
	for c in l.chords:
		var at: int = clampi(int(c.at), 0, text.length())
		names[at] = str(names.get(at, "") + " " + str(c.name)).strip_edges()
	# One segment per distinct cut point: a chord at 0 must not add an empty duplicate.
	var cuts: Array = names.keys()
	if not cuts.has(0):
		cuts.append(0)
	if not cuts.has(text.length()):
		cuts.append(text.length())
	cuts.sort()
	var has_chords: bool = l.chords.size() > 0
	for i in cuts.size():
		var a: int = cuts[i]
		var b: int = cuts[i + 1] if i + 1 < cuts.size() else a
		if b == a and not (names.has(a) and i == cuts.size() - 1):
			continue  # the end point only gets a segment when a chord sits there
		var seg := VBoxContainer.new()
		seg.add_theme_constant_override("separation", 0)
		if has_chords:
			var ch: Label = ui.raw(names.get(a, " ") + " ", "Small")
			ch.add_theme_color_override("font_color", Color("#b8431f"))
			seg.add_child(ch)
		var piece := text.substr(a, b - a)
		seg.add_child(ui.raw(piece if piece != "" else " "))
		segs.add_child(seg)
	return ui.row([n, segs], 10)
