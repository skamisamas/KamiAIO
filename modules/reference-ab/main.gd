# Module Reference A/B — so bản mix của mình (A) với bài tham chiếu (B): đo LUFS, bù độ to, chuyển A/B tức thì.
extends RefCounted

const AB := preload("ab.gd")
const Deck := preload("deck.gd")

const FILTERS := ["*.wav, *.mp3, *.ogg, *.flac, *.aif, *.aiff, *.m4a, *.aac ; Audio"]
const PLAYABLE := ["mp3", "wav", "ogg"]

var sdk
var incoming: Array = []  ## file thả vào app (0.6.0 "@open"): file 1 → A, file 2 → B

func activate(s) -> Dictionary:
	sdk = s
	var routes := {
		home = func(page: Control, _p: Dictionary) -> Variant: return _home(page),
		guide = func(page: Control, _p: Dictionary) -> Variant:
			page.add_child(sdk.ui.page_head([
				sdk.ui.button({icon = "arrow", variant = "white", size = "sm", title = "common.back", flip = true, on_click = func() -> void: sdk.nav.go("home")}),
				sdk.ui.icon("book", 3),
				sdk.ui.text("refAb.guide.title", {}, "H1"),
			]))
			page.add_child(sdk.ui.panel([sdk.ui.guide("refAb.guide.body")], "note"))
			return null,
	}
	routes["@open"] = func(paths: Array) -> Variant:
		incoming = paths.slice(0, 2)
		sdk.nav.go("home")
		return null
	return routes

static func _load_audio(path: String) -> AudioStream:
	if path == "" or not FileAccess.file_exists(path):
		return null
	match path.get_extension().to_lower():
		"mp3":
			return AudioStreamMP3.load_from_file(path)
		"wav":
			return AudioStreamWAV.load_from_file(path)
		"ogg":
			return AudioStreamOggVorbis.load_from_file(path)
	return null

func _slot(which: String) -> Dictionary:
	var v: Variant = sdk.storage.get_value("slot_" + which, {})
	return v if v is Dictionary else {}

func _home(page: Control) -> Variant:
	var ui = sdk.ui
	var deck = Deck.new()
	page.add_child(deck)
	var ref := {}
	page.add_child(ui.page_head([ui.icon("ab", 3), ui.text("refAb.title", {}, "H1"),
		ui.button({label = "refAb.guideBtn", icon = "book", variant = "white", size = "sm", on_click = func() -> void: sdk.nav.go("guide")}),
	]))
	var matched := [bool(sdk.storage.get_value("match", true))]
	var diff_label: Label = ui.raw("", "Small")
	diff_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	ref.apply_gains = func() -> void:
		var g := AB.match_gains(_slot("a").get("lufs"), _slot("b").get("lufs"))
		if matched[0] and g.ok:
			deck.set_gains(g.a_db, g.b_db)
		else:
			deck.set_gains(0.0, 0.0)
		if not g.ok:
			diff_label.text = sdk.t("refAb.diff.unknown")
		else:
			var t: String = sdk.t(AB.diff_key(g.diff), {lu = "%.1f" % absf(g.diff)})
			if matched[0] and absf(g.diff) >= 0.5:
				t += " " + sdk.t("refAb.diff.matched", {db = "%.1f" % absf(minf(g.a_db, g.b_db))})
			diff_label.text = t

	# hai ô chọn bài
	var slots := BoxContainer.new()
	slots.add_theme_constant_override("separation", 16)
	slots.resized.connect(func() -> void: slots.vertical = slots.size.x < 760)
	page.add_child(slots)
	ref.draw_slot = func(which: String, box: VBoxContainer) -> void:
		ui.clear(box)
		var sl := _slot(which)
		var file := str(sl.get("file", ""))
		if file == "":
			box.add_child(ui.wrapl(ui.para("refAb.slot.emptyA" if which == "a" else "refAb.slot.emptyB", {}, "SmallMuted")))
		else:
			var name: Label = ui.raw(str(sl.get("name", file.get_file())))
			name.clip_text = true
			name.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
			box.add_child(name)
			box.add_child(ui.flow([
				ui.raw("%.1f LUFS" % float(sl.lufs), "BadgeGold") if sl.get("lufs") != null else ui.text("refAb.slot.notMeasured", {}, "Badge"),
				ui.raw("%.1f dBTP" % float(sl.tp), "Badge") if sl.get("tp") != null else ui.raw("", "Small"),
			]))
		box.add_child(ui.flow([ui.button({label = "refAb.slot.pick", icon = "folder", size = "sm", variant = "white", name = "pick_" + which, on_click = func() -> void: await ref.pick.call(which, box)})]))
	var boxes := {}
	for which in ["a", "b"]:
		var box := VBoxContainer.new()
		boxes[which] = box
		box.add_theme_constant_override("separation", 8)
		var card: Control = ui.card([ui.raw(which.to_upper(), "H2"), ui.text("refAb.slot.titleA" if which == "a" else "refAb.slot.titleB", {}, "H3")], [box], "wood")
		card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		slots.add_child(card)
		ref.draw_slot.call(which, box)
		var stream := _load_audio(sdk.files.path_of(str(_slot(which).get("file", ""))))
		if stream:
			deck.set_stream(which, stream)

	ref.pick = func(which: String, box: VBoxContainer) -> void:
		var src := str(incoming.pop_front()) if incoming.size() else ""
		if src == "":
			src = await ui.pick_file(PackedStringArray(FILTERS))
		if src == "":
			return
		var ext := src.get_extension().to_lower()
		var rel := "Tracks/%s.%s" % [which, ext if PLAYABLE.has(ext) else "wav"]
		ui.clear(box)
		box.add_child(ui.text("refAb.slot.loading", {}, "Small"))
		var bar = ui.progress(0.0)
		box.add_child(bar)
		deck.pause()
		var ok := false
		for old in sdk.files.list("Tracks"):
			if str(old.name).get_basename() == which:
				sdk.files.remove(str(old.path))
		if PLAYABLE.has(ext):
			ok = await sdk.files.import_file(src, rel, func(f: float) -> void: bar.set_value(f * 0.5))
		elif sdk.tools.has_ffmpeg():
			var tmp := "Tracks/in-%s.%s" % [which, ext]
			if await sdk.files.import_file(src, tmp, func(f: float) -> void: bar.set_value(f * 0.3)):
				var r: Dictionary = await sdk.tools.audio("convert", {input = tmp, output = rel}, func(f: float) -> void: bar.set_value(0.3 + f * 0.2))
				ok = r.ok
			sdk.files.remove(tmp)
		if not ok:
			ui.toast("refAb.err.load", "error")
			ref.draw_slot.call(which, box)
			return
		var sl := {file = rel, name = src.get_file(), lufs = null, tp = null}
		if sdk.tools.has_ffmpeg():
			var m: Dictionary = await sdk.tools.measure(rel, func(f: float) -> void: bar.set_value(0.5 + f * 0.5))
			if m.ok:
				sl.lufs = float(m.result.lufs)
				sl.tp = float(m.result.truePeak)
		sdk.storage.set_value("slot_" + which, sl)
		deck.set_stream(which, _load_audio(sdk.files.path_of(rel)))
		ref.draw_slot.call(which, box)
		ref.apply_gains.call()
		ref.draw_player.call()

	# trình phát
	var play_btn: Button = ui.button({label = "refAb.play", icon = "play", size = "lg", name = "ab_play", on_click = func() -> void: deck.toggle()})
	var play_tex := play_btn.icon
	var tmp: Button = ui.button({icon = "pause", size = "lg"})
	var pause_tex := tmp.icon
	tmp.free()
	var a_btn: Button = ui.button({raw = "A", size = "lg", name = "ab_a", on_click = func() -> void: deck.select("a")})
	var b_btn: Button = ui.button({raw = "B", size = "lg", name = "ab_b", on_click = func() -> void: deck.select("b")})
	for b: Button in [a_btn, b_btn]:
		b.custom_minimum_size.x = 96
	var listening: Label = ui.raw("", "H3")
	var seek: VBoxContainer = ui.slider({min = 0, max = 1, step = 0.01, value = 0, format = func(v: float) -> String: return AB.clock(v)})
	var hs: HSlider = seek.get_meta("slider")
	hs.name = "ab_seek"
	var dragging := [false]
	hs.drag_started.connect(func() -> void: dragging[0] = true)
	hs.drag_ended.connect(func(_c: bool) -> void:
		dragging[0] = false
		deck.seek(hs.value))
	var length_label: Label = ui.raw("0:00", "SmallMuted")
	ref.draw_player = func() -> void:
		play_btn.text = sdk.t("refAb.pause" if deck.playing else "refAb.play")
		play_btn.icon = pause_tex if deck.playing else play_tex
		a_btn.theme_type_variation = "BtnRed_lg" if deck.active == "a" else "BtnWhite_lg"
		b_btn.theme_type_variation = "BtnRed_lg" if deck.active == "b" else "BtnWhite_lg"
		listening.text = sdk.t("refAb.listeningA" if deck.active == "a" else "refAb.listeningB")
		hs.max_value = maxf(1.0, deck.length())
		length_label.text = AB.clock(deck.length())
	deck.changed.connect(ref.draw_player)
	var ticker := Timer.new()
	ticker.wait_time = 0.2
	ticker.autostart = true
	ticker.timeout.connect(func() -> void:
		if deck.playing and not dragging[0]:
			hs.set_value_no_signal(deck.position())
			(seek.get_child(0).get_child(1) as Label).text = AB.clock(deck.position()))
	page.add_child(ticker)
	page.add_child(ui.panel([
		ui.flow([play_btn, a_btn, b_btn, listening], 12),
		ui.row([seek, length_label], 8),
		diff_label,
		ui.checkbox({label = "refAb.match", checked = matched[0], on_change = func(v: bool) -> void:
			matched[0] = v
			sdk.storage.set_value("match", v)
			ref.apply_gains.call()}),
		ui.text("refAb.keys", {}, "SmallMuted"),
	]))
	ref.apply_gains.call()
	ref.draw_player.call()
	if incoming.size():
		var load_dropped := func() -> void:
			await ref.pick.call("a", boxes.a)
			if incoming.size():
				await ref.pick.call("b", boxes.b)
		load_dropped.call()
	return func() -> void: deck.pause()
