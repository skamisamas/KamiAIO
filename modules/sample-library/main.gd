# Module Sample Library — thư viện sample trên máy: thêm file, gắn thẻ, tìm, nghe thử, đo BPM / tông,
# Send vào BandLab ở vị trí playhead; các sample đang lọc lên KamiAIO Dock.
extends RefCounted

const Lib := preload("lib.gd")

const FILTERS := ["*.wav, *.mp3, *.ogg, *.flac, *.aif, *.aiff, *.m4a, *.aac ; Audio"]

var sdk
var query := ""
var incoming: Array = []  ## file thả vào app (0.6.0 "@open")
var tag := ""

func activate(s) -> Dictionary:
	sdk = s
	_push_dock(_entries())
	var routes := {
		home = func(page: Control, _p: Dictionary) -> Variant: return _home(page),
		guide = func(page: Control, _p: Dictionary) -> Variant:
			page.add_child(sdk.ui.page_head([
				sdk.ui.button({icon = "arrow", variant = "white", size = "sm", title = "common.back", flip = true, on_click = func() -> void: sdk.nav.go("home")}),
				sdk.ui.icon("book", 3),
				sdk.ui.text("samples.guide.title", {}, "H1"),
			]))
			page.add_child(sdk.ui.panel([sdk.ui.guide("samples.guide.body")], "note"))
			return null,
	}
	routes["@open"] = func(paths: Array) -> Variant:
		incoming = paths.duplicate()
		sdk.nav.go("home")
		_add.call_deferred()
		return null
	return routes

# ---------------- dữ liệu ----------------
func _files() -> Array:
	var out: Array = []
	for e in sdk.files.list(Lib.DIR):
		if not e.dir and Lib.playable(str(e.name)):
			out.append(str(e.name))
	return out

func _index() -> Dictionary:
	return Lib.sync(sdk.files.read_text(Lib.DIR + "/index.json"), _files(), Time.get_unix_time_from_system())

func _save(idx: Dictionary) -> void:
	sdk.files.write_text(Lib.DIR + "/index.json", JSON.stringify(idx, "  "))

func _entries() -> Array:
	return Lib.entries(_index())

func _push_dock(list: Array) -> void:
	var files: Array = []
	for e in list.slice(0, 6):
		files.append({path = Lib.DIR + "/" + str(e.file), name = str(e.file).get_basename()})
	sdk.dock.set_files(files)

# ---------------- trang ----------------
func _home(page: Control) -> Variant:
	var ui = sdk.ui
	var player := AudioStreamPlayer.new()
	page.add_child(player)
	var ref := {playing = ""}
	page.add_child(ui.page_head([ui.icon("crate", 3), ui.text("samples.title", {}, "H1"),
		ui.button({label = "samples.guideBtn", icon = "book", variant = "white", size = "sm", on_click = func() -> void: sdk.nav.go("guide")}),
		ui.button({label = "samples.openFolder", icon = "folder", variant = "white", size = "sm", on_click = func() -> void: sdk.files.open_folder(Lib.DIR)}),
	]))
	var search = ui.field({placeholder = "samples.searchPh", name = "sample_search", value = query})
	page.add_child(ui.row([ui.button({label = "samples.add", icon = "big-plus", name = "samples_add", on_click = func() -> void: await _add()}), search], 12))
	var tags_row: HFlowContainer = ui.flow([], 6)
	page.add_child(tags_row)
	var count: Label = ui.raw("", "SmallMuted")
	page.add_child(count)
	var grid: Container = ui.grid(300)
	page.add_child(grid)

	ref.draw = func() -> void:
		var all := _entries()
		var list := Lib.search(all, query, tag)
		_push_dock(list)
		ui.clear(tags_row)
		for t in Lib.all_tags(all).slice(0, 24):
			var b: Button = ui.button({raw = t, size = "sm", variant = "red" if t == tag else "white", name = "tag_" + str(t).validate_node_name()})
			var tt: String = t
			b.pressed.connect(func() -> void:
				tag = "" if tag == tt else tt
				ref.draw.call())
			tags_row.add_child(b)
		count.text = sdk.t("samples.count", {n = list.size(), total = all.size()})
		ui.clear(grid)
		if all.is_empty():
			grid.add_child(ui.empty("samples.empty", "crate"))
		elif list.is_empty():
			grid.add_child(ui.empty("samples.noMatch", "crate"))
		for e in list.slice(0, 120):
			grid.add_child(_card(e, player, ref))
	search.input.text_changed.connect(func(v: String) -> void:
		query = v
		ref.draw.call())
	player.finished.connect(func() -> void:
		ref.playing = ""
		ref.draw.call())
	ref.draw.call()
	return func() -> void: player.stop()

func _card(e: Dictionary, player: AudioStreamPlayer, ref: Dictionary) -> Control:
	var ui = sdk.ui
	var file: String = e.file
	var rel := Lib.DIR + "/" + file
	var title: Label = ui.raw(file.get_basename())
	title.clip_text = true
	title.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	title.tooltip_text = file
	title.mouse_filter = Control.MOUSE_FILTER_PASS
	var badges: HFlowContainer = ui.flow([], 6)
	if e.bpm != null:
		badges.add_child(ui.raw("%d BPM" % roundi(float(e.bpm)), "Badge"))
	if str(e.key) != "":
		badges.add_child(ui.raw(str(e.key), "BadgeGold"))
	for t in e.tags:
		badges.add_child(ui.raw(str(t), "BadgeOk"))
	if badges.get_child_count() == 0:
		badges.add_child(ui.text("samples.noTags", {}, "SmallMuted"))
	var is_playing: bool = ref.playing == file
	var safe := file.get_basename().validate_node_name()
	return ui.card([ui.icon("note"), title], [badges, ui.flow([
		ui.button({icon = "pause" if is_playing else "play", variant = "white", size = "sm", title = "samples.preview", name = "play_" + safe, on_click = func() -> void:
			if ref.playing == file:
				player.stop()
				ref.playing = ""
			else:
				var stream := _load_audio(sdk.files.path_of(rel))
				if stream == null:
					ui.toast("samples.err.play", "error")
					return
				player.stream = stream
				player.play()
				ref.playing = file
			ref.draw.call()}),
		ui.button({label = "samples.send", icon = "upload", size = "sm", name = "send_" + safe, title = "samples.sendHint", on_click = func() -> void: await _send(rel, file)}),
		ui.button({icon = "edit", variant = "white", size = "sm", title = "samples.editTags", name = "tags_" + safe, on_click = func() -> void: _edit_tags(file, ref)}),
		ui.button({icon = "energy", variant = "white", size = "sm", title = "samples.analyze", name = "analyze_" + safe, on_click = func() -> void: await _analyze(file, ref)}),
		ui.button({icon = "trash", variant = "white", size = "sm", title = "samples.delete", on_click = func() -> void:
			if await ui.confirm("samples.deleteTitle", "samples.deleteBody", {name = file}):
				if ref.playing == file:
					player.stop()
					ref.playing = ""
				sdk.files.remove(rel)
				_save(_index())
				ref.draw.call()}),
	], 6)])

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

# ---------------- việc ----------------
func _add() -> void:
	var ui = sdk.ui
	var picked := PackedStringArray(incoming)
	incoming = []
	if picked.is_empty():
		picked = await ui.pick_files(PackedStringArray(FILTERS))
	if picked.is_empty():
		return
	var label: Label = ui.para("samples.adding", {n = 0, total = picked.size()})
	var bar = ui.progress(0.0)
	var m = ui.modal({title = "samples.add", body = [label, bar]})
	var idx := _index()
	var added := 0
	var failed := 0
	for i in picked.size():
		var src := picked[i]
		label.text = sdk.t("samples.adding", {n = i + 1, total = picked.size()})
		bar.set_value(float(i) / picked.size())
		if not Lib.importable(src):
			failed += 1
			continue
		var base := src.get_file().get_basename().validate_filename()
		var ext := src.get_extension().to_lower()
		var out_ext := ext if Lib.playable(src) else "wav"
		var name: String = base + "." + out_ext
		var n := 2
		while sdk.files.exists(Lib.DIR + "/" + name):
			name = "%s (%d).%s" % [base, n, out_ext]
			n += 1
		var ok := false
		if Lib.playable(src):
			ok = await sdk.files.import_file(src, Lib.DIR + "/" + name)
		elif sdk.tools.has_ffmpeg():
			# flac / aif / m4a → wav (app chỉ phát được wav / mp3 / ogg)
			var tmp := "tmp/" + str(Time.get_ticks_msec()) + "." + ext
			if await sdk.files.import_file(src, tmp):
				var r: Dictionary = await sdk.tools.audio("convert", {input = tmp, output = Lib.DIR + "/" + name})
				ok = r.ok
			sdk.files.remove("tmp")
		if ok:
			added += 1
			idx.items[name] = {tags = [], bpm = null, key = "", added = Time.get_unix_time_from_system() + i * 0.001}
		else:
			failed += 1
	_save(Lib.sync(JSON.stringify(idx), _files(), Time.get_unix_time_from_system()))
	m.close()
	ui.toast("samples.added", "ok" if failed == 0 else "error", {n = added, bad = failed})
	sdk.nav.go("home")

func _edit_tags(file: String, ref: Dictionary) -> void:
	var ui = sdk.ui
	var idx := _index()
	var it: Dictionary = idx.items.get(file, {})
	var f = ui.field({label = "samples.tagsLabel", value = ", ".join(it.get("tags", [])), placeholder = "samples.tagsPh", name = "tags_input"})
	var m := {}
	var save := func() -> void:
		var idx2 := _index()
		if idx2.items.has(file):
			idx2.items[file].tags = Lib.norm_tags(f.value())
			_save(idx2)
		m.m.close()
		ref.draw.call()
	f.input.text_submitted.connect(func(_v: String) -> void: save.call())
	m.m = ui.modal({title = "samples.editTags", body = [ui.raw(file, "Small"), f], actions = [
		{label = "common.cancel", variant = "white"},
		{label = "common.save", name = "tags_save", on_click = save},
	]})

func _analyze(file: String, ref: Dictionary) -> void:
	var ui = sdk.ui
	if not sdk.tools.has_ffmpeg():
		ui.toast("samples.err.noFfmpeg", "error")
		return
	ui.toast("samples.analyzing", "info", {name = file})
	var r: Dictionary = await sdk.tools.analyze(Lib.DIR + "/" + file)
	if not r.ok:
		ui.toast(r.error, "error")
		return
	var idx := _index()
	if idx.items.has(file):
		if float(r.result.bpm) > 0:
			idx.items[file].bpm = float(r.result.bpm)
		idx.items[file].key = str(r.result.key)
		_save(idx)
	ref.draw.call()

func _send(rel: String, file: String) -> void:
	var ui = sdk.ui
	if not sdk.connectors.list().has("bandlab"):
		ui.toast("samples.err.noBandlab", "error")
		return
	var r: Dictionary = await sdk.connectors.send("bandlab", "importFile", {module = sdk.id, path = rel, name = file.get_basename(), time = sdk.transport.playhead("bandlab")})
	if r.ok:
		ui.toast("samples.sent", "ok", {name = file.get_basename()})
	else:
		ui.toast(r.error if str(r.error) != "" else "samples.err.send", "error")
