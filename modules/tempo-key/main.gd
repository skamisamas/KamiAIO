# Module Tempo & Key — tap tempo, đo BPM + tông của file nhạc, máy đếm nhịp chạy theo BandLab.
extends RefCounted

const Beat := preload("beat.gd")
const Metronome := preload("metronome.gd")

const AUDIO_FILTERS := ["*.mp3, *.wav, *.flac, *.ogg, *.m4a, *.aac, *.mp4 ; Audio"]

var sdk
var taps: Array = []
var incoming: Array = []  ## file thả vào app (0.6.0 "@open"): phân tích file đầu

func activate(s) -> Dictionary:
	sdk = s
	var routes := {
		home = func(page: Control, _p: Dictionary) -> Variant: return _home(page),
		guide = func(page: Control, _p: Dictionary) -> Variant:
			page.add_child(sdk.ui.page_head([
				sdk.ui.button({icon = "arrow", variant = "white", size = "sm", title = "common.back", flip = true, on_click = func() -> void: sdk.nav.go("home")}),
				sdk.ui.icon("book", 3),
				sdk.ui.text("tempoKey.guide.title", {}, "H1"),
			]))
			page.add_child(sdk.ui.panel([sdk.ui.guide("tempoKey.guide.body")], "note"))
			return null,
	}
	routes["@open"] = func(paths: Array) -> Variant:
		incoming = paths.duplicate()
		sdk.nav.go("home")
		return null
	return routes

func _home(page: Control) -> Variant:
	var ui = sdk.ui
	var st = sdk.storage
	var metro = Metronome.new().setup(sdk)
	metro.bpm = float(st.get_value("bpm", 120.0))
	metro.beats_per_bar = int(st.get_value("bpb", 4))
	metro.follow = bool(st.get_value("follow", true))
	metro.use_source_bpm = bool(st.get_value("source_bpm", true))
	metro.sound = bool(st.get_value("sound", true))
	page.add_child(metro)
	page.add_child(ui.page_head([ui.icon("metronome", 3), ui.text("tempoKey.title", {}, "H1"),
		ui.button({label = "tempoKey.guideBtn", icon = "book", variant = "white", size = "sm", on_click = func() -> void: sdk.nav.go("guide")}),
	]))
	var grid: Container = ui.grid(330)
	page.add_child(grid)
	var ref := {}

	# ---- tap tempo ----
	var bpm_label: Label = ui.raw("—", "H1")
	bpm_label.name = "tap_bpm"
	bpm_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	var tap_hint: Label = ui.text("tempoKey.tap.hint", {}, "SmallMuted")
	tap_hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	var show_taps := func() -> void:
		var b := Beat.bpm_from_taps(taps)
		bpm_label.text = ("%.1f" % b) if b > 0.0 else "—"
		tap_hint.text = sdk.t("tempoKey.tap.count", {n = taps.size()}) if taps.size() else sdk.t("tempoKey.tap.hint")
	var do_tap := func() -> void:
		taps = Beat.add_tap(taps, Time.get_ticks_usec() / 1000000.0)
		show_taps.call()
	metro.tapped.connect(do_tap)
	var tap_btn: Button = ui.button({label = "tempoKey.tap.tap", size = "lg", name = "tap_btn", on_click = do_tap})
	tap_btn.custom_minimum_size = Vector2(200, 96)
	tap_btn.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	tap_btn.focus_mode = Control.FOCUS_NONE
	var use_tap := func(f: float) -> void:
		var b := Beat.bpm_from_taps(taps)
		if b <= 0.0:
			return
		taps = []
		var nb := Beat.scale_bpm(b, f)
		ref.set_bpm.call(nb)
		bpm_label.text = "%.1f" % nb
	grid.add_child(ui.card([ui.icon("energy"), ui.text("tempoKey.tap.title", {}, "H3")], [
		bpm_label, ui.text("tempoKey.bpm", {}, "SmallMuted"), tap_btn, tap_hint,
		ui.flow([
			ui.button({label = "tempoKey.tap.use", size = "sm", name = "tap_use", on_click = func() -> void: use_tap.call(1.0)}),
			ui.button({label = "tempoKey.tap.half", variant = "white", size = "sm", on_click = func() -> void: use_tap.call(0.5)}),
			ui.button({label = "tempoKey.tap.double", variant = "white", size = "sm", on_click = func() -> void: use_tap.call(2.0)}),
			ui.button({label = "tempoKey.tap.reset", variant = "white", size = "sm", on_click = func() -> void:
				taps = []
				show_taps.call()}),
		]),
	]))

	# ---- máy đếm nhịp ----
	var lights := HBoxContainer.new()
	lights.add_theme_constant_override("separation", 10)
	lights.alignment = BoxContainer.ALIGNMENT_CENTER
	ref.draw_lights = func() -> void:
		ui.clear(lights)
		for i in metro.beats_per_bar:
			var c := ColorRect.new()
			c.custom_minimum_size = Vector2(34, 34)
			c.color = Color("#5b4236")
			lights.add_child(c)
	ref.draw_lights.call()
	metro.beat.connect(func(k: int) -> void:
		for i in lights.get_child_count():
			(lights.get_child(i) as ColorRect).color = (Color("#f3c13a") if k == 0 else Color("#7ec850")) if i == k else Color("#5b4236"))
	var state_label: Label = ui.raw("", "Small")
	state_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	metro.state_changed.connect(func(key: String, p: Dictionary) -> void: state_label.text = sdk.t(key, p))
	var slider: VBoxContainer = ui.slider({label = "tempoKey.metro.bpm", min = 30, max = 300, step = 0.5, value = metro.bpm, format = func(v: float) -> String: return "%.1f" % v, on_input = func(v: float) -> void:
		metro.bpm = v
		st.set_value("bpm", v)})
	var hs: HSlider = slider.get_meta("slider")
	hs.name = "metro_bpm"
	ref.set_bpm = func(v: float) -> void:
		hs.value = v
	var start_btn: Button = ui.button({label = "tempoKey.metro.start", icon = "play", name = "metro_start"})
	start_btn.pressed.connect(func() -> void:
		if metro.running:
			metro.stop()
			start_btn.text = sdk.t("tempoKey.metro.start")
		else:
			metro.start()
			start_btn.text = sdk.t("tempoKey.metro.stop"))
	grid.add_child(ui.card([ui.icon("metronome"), ui.text("tempoKey.metro.title", {}, "H3")], [
		lights, state_label, slider,
		ui.select({label = "tempoKey.metro.bar", value = str(metro.beats_per_bar), options = [
			{value = "2", label = "tempoKey.metro.bar2"}, {value = "3", label = "tempoKey.metro.bar3"},
			{value = "4", label = "tempoKey.metro.bar4"}, {value = "6", label = "tempoKey.metro.bar6"},
		], on_change = func(v: String) -> void:
			metro.beats_per_bar = int(v)
			st.set_value("bpb", int(v))
			ref.draw_lights.call()}),
		ui.checkbox({label = "tempoKey.metro.follow", checked = metro.follow, on_change = func(v: bool) -> void:
			metro.follow = v
			st.set_value("follow", v)}),
		ui.checkbox({label = "tempoKey.metro.sourceBpm", checked = metro.use_source_bpm, on_change = func(v: bool) -> void:
			metro.use_source_bpm = v
			st.set_value("source_bpm", v)}),
		ui.checkbox({label = "tempoKey.metro.sound", checked = metro.sound, on_change = func(v: bool) -> void:
			metro.sound = v
			st.set_value("sound", v)}),
		ui.flow([start_btn]),
	]))

	# ---- phân tích file ----
	var result := VBoxContainer.new()
	result.add_theme_constant_override("separation", 6)
	var bar = ui.progress(0.0)
	bar.visible = false
	var recent := VBoxContainer.new()
	ref.draw_recent = func() -> void:
		ui.clear(recent)
		var list: Array = st.get_value("recent", [])
		if list.is_empty():
			return
		recent.add_child(ui.text("tempoKey.analyze.recent", {}, "Small"))
		for r in list:
			if not (r is Dictionary):
				continue
			var name: Label = ui.raw(str(r.get("name", "")), "Small")
			name.clip_text = true
			name.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
			name.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			name.custom_minimum_size.x = 80
			recent.add_child(ui.row([name, ui.raw("%.1f" % float(r.get("bpm", 0)), "Badge"), ui.raw(str(r.get("key", "")), "BadgeGold")], 6))
	ref.draw_recent.call()
	var analyze := func() -> void:
		if not sdk.tools.has_ffmpeg():
			ui.toast("tempoKey.err.noFfmpeg", "error")
			return
		var src := str(incoming[0]) if incoming.size() else ""
		incoming = []
		if src == "":
			src = await ui.pick_file(PackedStringArray(AUDIO_FILTERS))
		if src == "":
			return
		var rel := "Files/" + src.get_file().validate_filename()
		ui.clear(result)
		result.add_child(ui.text("tempoKey.analyze.working", {name = src.get_file()}, "Small"))
		bar.visible = true
		bar.set_value(0.0)
		if not await sdk.files.import_file(src, rel, func(f: float) -> void: bar.set_value(f * 0.3)):
			bar.visible = false
			ui.toast("tempoKey.err.copy", "error")
			return
		var r: Dictionary = await sdk.tools.analyze(rel, func(f: float) -> void: bar.set_value(0.3 + f * 0.7))
		sdk.files.remove(rel)
		bar.visible = false
		ui.clear(result)
		if not r.ok:
			result.add_child(ui.wrapl(ui.raw(sdk.t(r.error), "Err")))
			return
		var a: Dictionary = r.result
		ref.analyzed = a
		var sure_bpm: bool = float(a.bpmConfidence) >= 0.3
		var sure_key: bool = float(a.keyConfidence) >= 0.6
		var rel_key := Beat.relative_key(str(a.key))
		result.add_child(ui.raw(src.get_file(), "Small"))
		result.add_child(ui.row([ui.raw("%.1f" % float(a.bpm), "H1"), ui.text("tempoKey.bpm", {}, "Small"), ui.text("tempoKey.analyze.sure" if sure_bpm else "tempoKey.analyze.guess", {}, "BadgeOk" if sure_bpm else "Badge")], 8))
		result.add_child(ui.row([ui.raw(str(a.key), "H2"), ui.text("tempoKey.analyze.sure" if sure_key else "tempoKey.analyze.guess", {}, "BadgeOk" if sure_key else "Badge")], 8))
		if rel_key != "":
			result.add_child(ui.text("tempoKey.analyze.relative", {key = rel_key}, "SmallMuted"))
		result.add_child(ui.flow([ui.button({label = "tempoKey.analyze.useBpm", size = "sm", name = "use_file_bpm", on_click = func() -> void: ref.set_bpm.call(float(a.bpm))})]))
		var list: Array = st.get_value("recent", [])
		list.push_front({name = src.get_file(), bpm = float(a.bpm), key = str(a.key)})
		st.set_value("recent", list.slice(0, 6))
		ref.draw_recent.call()
	grid.add_child(ui.card([ui.icon("note"), ui.text("tempoKey.analyze.title", {}, "H3")], [
		ui.wrapl(ui.para("tempoKey.analyze.intro", {}, "SmallMuted")),
		ui.flow([ui.button({label = "tempoKey.analyze.pick", icon = "folder", name = "analyze_pick", on_click = analyze})]),
		bar, result, recent,
	]))
	if incoming.size():
		analyze.call()
	return null
