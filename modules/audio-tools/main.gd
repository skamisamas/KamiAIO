# Module Audio Tools — đổi định dạng, cắt đầu / đuôi, chuẩn hoá độ to (−14 LUFS), đo LUFS / True Peak kèm lời khuyên.
# File đưa vào nằm ở Input/, file làm ra ở Output/ (thư mục của module). File làm ra gần đây lên KamiAIO Dock.
extends RefCounted

const T := preload("tools.gd")

const FILTERS := ["*.wav, *.mp3, *.flac, *.ogg, *.aif, *.aiff, *.m4a, *.aac, *.mp4, *.mov, *.webm ; Audio"]

var sdk
var selected := ""
var incoming: Array = []  ## file thả vào app (0.6.0 "@open") chờ trang chính thêm
var op := "measure"

func activate(s) -> Dictionary:
	sdk = s
	_push_dock()
	var routes := {
		home = func(page: Control, _p: Dictionary) -> Variant: return _home(page),
		guide = func(page: Control, _p: Dictionary) -> Variant:
			page.add_child(sdk.ui.page_head([
				sdk.ui.button({icon = "arrow", variant = "white", size = "sm", title = "common.back", flip = true, on_click = func() -> void: sdk.nav.go("home")}),
				sdk.ui.icon("book", 3),
				sdk.ui.text("audioTools.guide.title", {}, "H1"),
			]))
			page.add_child(sdk.ui.panel([sdk.ui.guide("audioTools.guide.body")], "note"))
			return null,
	}
	routes["@open"] = func(paths: Array) -> Variant:
		incoming = paths.duplicate()
		sdk.nav.go("home")
		return null
	return routes

func _push_dock() -> void:
	var files: Array = []
	for r in sdk.storage.get_value("recent", []):
		if r is String and sdk.files.exists(r) and files.size() < 6:
			files.append({path = r, name = str(r).get_file().get_basename()})
	sdk.dock.set_files(files)

func _remember(rel: String) -> void:
	var list: Array = sdk.storage.get_value("recent", [])
	list.erase(rel)
	list.push_front(rel)
	sdk.storage.set_value("recent", list.slice(0, 10))
	_push_dock()

func _all_files() -> Array:
	var out: Array = []
	for dir in ["Input", "Output"]:
		var list: Array = sdk.files.list(dir).filter(func(e): return not e.dir and T.importable(str(e.name)))
		list.sort_custom(func(a, b): return a.mtime > b.mtime)
		for e in list:
			out.append({path = str(e.path), name = str(e.name), dir = dir, size = int(e.size)})
	return out

func _unique_out(name: String) -> String:
	var base := name.get_basename()
	var ext := name.get_extension()
	var rel := "Output/" + name
	var i := 2
	while sdk.files.exists(rel):
		rel = "Output/%s (%d).%s" % [base, i, ext]
		i += 1
	return rel

func _home(page: Control) -> Variant:
	var ui = sdk.ui
	var player := AudioStreamPlayer.new()
	page.add_child(player)
	var ref := {}
	page.add_child(ui.page_head([ui.icon("wave", 3), ui.text("audioTools.title", {}, "H1"),
		ui.button({label = "audioTools.guideBtn", icon = "book", variant = "white", size = "sm", on_click = func() -> void: sdk.nav.go("guide")}),
		ui.button({label = "audioTools.openFolder", icon = "folder", variant = "white", size = "sm", on_click = func() -> void: sdk.files.open_folder("")}),
	]))
	if not sdk.tools.has_ffmpeg():
		page.add_child(ui.panel([ui.wrapl(ui.para("audioTools.err.noFfmpeg"))], "red"))

	var list := VBoxContainer.new()
	list.add_theme_constant_override("separation", 4)
	var files_card: Control = ui.card([ui.icon("folder"), ui.text("audioTools.files", {}, "H3")], [
		ui.flow([ui.button({label = "audioTools.add", icon = "big-plus", size = "sm", name = "tools_add", on_click = func() -> void: await ref.add.call()})]),
		list,
	])
	var opts := VBoxContainer.new()
	opts.add_theme_constant_override("separation", 8)
	var bar = ui.progress(0.0)
	bar.visible = false
	var result := VBoxContainer.new()
	result.add_theme_constant_override("separation", 8)
	var sel_label: Label = ui.raw("", "Small")
	sel_label.clip_text = true
	sel_label.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	var run_btn: Button = ui.button({label = "audioTools.run", icon = "play", name = "tools_run", on_click = func() -> void: await ref.run.call()})
	var tool_card: Control = ui.card([ui.icon("energy"), ui.text("audioTools.tool", {}, "H3")], [
		sel_label,
		ui.select({label = "audioTools.op", value = op, options = [
			{value = "measure", label = "audioTools.ops.measure"},
			{value = "loudnorm", label = "audioTools.ops.loudnorm"},
			{value = "convert", label = "audioTools.ops.convert"},
			{value = "trim", label = "audioTools.ops.trim"},
		], on_change = func(v: String) -> void:
			op = v
			ref.draw_opts.call()}),
		opts, ui.flow([run_btn]), bar, result,
	])
	files_card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	tool_card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var cols := BoxContainer.new()
	cols.add_theme_constant_override("separation", 16)
	cols.add_child(files_card)
	cols.add_child(tool_card)
	cols.resized.connect(func() -> void: cols.vertical = cols.size.x < 820)
	page.add_child(cols)

	# ---- danh sách file ----
	ref.draw_list = func() -> void:
		ui.clear(list)
		var all := _all_files()
		if all.is_empty():
			list.add_child(ui.wrapl(ui.para("audioTools.empty", {}, "SmallMuted")))
		if selected != "" and not all.any(func(f): return f.path == selected):
			selected = ""
		if selected == "" and all.size():
			selected = all[0].path
		var dir := ""
		for f in all:
			if f.dir != dir:
				dir = f.dir
				list.add_child(ui.text("audioTools.inputs" if dir == "Input" else "audioTools.outputs", {}, "Small"))
			var b: Button = ui.button({raw = f.name, variant = "red" if f.path == selected else "ghost", size = "sm", name = "file_" + str(f.name).validate_node_name()})
			b.alignment = HORIZONTAL_ALIGNMENT_LEFT
			b.clip_text = true
			b.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
			b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			b.custom_minimum_size.x = 120
			var path: String = f.path
			b.pressed.connect(func() -> void:
				selected = path
				ref.draw_list.call())
			list.add_child(ui.row([b, ui.button({icon = "trash", variant = "ghost", size = "sm", title = "audioTools.delete", on_click = func() -> void:
				if await ui.confirm("audioTools.deleteTitle", "audioTools.deleteBody", {name = path.get_file()}):
					player.stop()
					sdk.files.remove(path)
					ref.draw_list.call()})], 4))
		sel_label.text = sdk.t("audioTools.selected", {name = selected.get_file()}) if selected != "" else sdk.t("audioTools.noneSelected")
		run_btn.disabled = selected == "" or not sdk.tools.has_ffmpeg()

	# ---- tuỳ chọn theo việc ----
	var form := {}
	ref.draw_opts = func() -> void:
		ui.clear(opts)
		form.clear()
		match op:
			"measure":
				opts.add_child(ui.wrapl(ui.para("audioTools.measure.intro", {}, "SmallMuted")))
			"loudnorm":
				form.target = str(sdk.storage.get_value("target", -14))
				opts.add_child(ui.select({label = "audioTools.norm.target", value = form.target, options = T.TARGETS.map(func(t): return {value = str(t[0]), label = t[1]}), on_change = func(v: String) -> void:
					form.target = v
					sdk.storage.set_value("target", int(v))}))
				opts.add_child(ui.wrapl(ui.para("audioTools.norm.intro", {}, "SmallMuted")))
			"convert":
				form.fmt = str(sdk.storage.get_value("fmt", "mp3"))
				opts.add_child(ui.select({label = "audioTools.convert.format", value = form.fmt, options = T.FORMATS.map(func(f): return {value = f, label = "audioTools.convert." + f}), on_change = func(v: String) -> void:
					form.fmt = v
					sdk.storage.set_value("fmt", v)}))
			"trim":
				form.silence = true
				var start = ui.field({label = "audioTools.trim.start", placeholder = "audioTools.trim.timePh", name = "trim_start"})
				var end = ui.field({label = "audioTools.trim.end", placeholder = "audioTools.trim.endPh", name = "trim_end"})
				form.start = start
				form.end = end
				var times: Control = ui.row([start, end], 10)
				times.visible = false
				opts.add_child(ui.checkbox({label = "audioTools.trim.silence", checked = true, on_change = func(v: bool) -> void:
					form.silence = v
					times.visible = not v}))
				opts.add_child(times)
	ref.draw_opts.call()

	# ---- chạy ----
	ref.run = func() -> void:
		if selected == "":
			return
		var input := selected
		var o := {input = input}
		match op:
			"loudnorm":
				o.output = _unique_out(T.out_name(input, "norm", T.same_format(input)))
				o.opts = {target = int(form.target), truePeak = -1}
			"convert":
				if form.fmt == input.get_extension().to_lower():
					ui.toast("audioTools.err.sameFormat", "error")
					return
				o.output = _unique_out("%s.%s" % [input.get_file().get_basename(), form.fmt])
			"trim":
				o.output = _unique_out(T.out_name(input, "trim", T.same_format(input)))
				if form.silence:
					o.opts = {silence = true}
				else:
					var c := T.check_trim(form.start.value(), form.end.value())
					if not c.ok:
						ui.toast(c.error, "error")
						return
					o.opts = {start = c.start, end = c.end}
		run_btn.disabled = true
		bar.visible = true
		bar.set_value(0.0)
		ui.clear(result)
		var r: Dictionary = await sdk.tools.audio(op, o, func(f: float) -> void: bar.set_value(f))
		bar.visible = false
		run_btn.disabled = false
		if not r.ok:
			result.add_child(ui.wrapl(ui.raw(sdk.t(r.error), "Err")))
			return
		if op == "measure":
			_show_measure(result, r.result)
			return
		var out := str(r.result.output)
		_remember(out)
		selected = out
		ref.draw_list.call()
		result.add_child(ui.flow([ui.text("audioTools.done", {name = out.get_file()}, "BadgeOk")]))
		if op == "loudnorm" and r.result.get("before") != null:
			result.add_child(ui.text("audioTools.norm.result", {before = "%.1f" % float(r.result.before), after = "%d" % int(r.result.target)}, "Small"))
		result.add_child(ui.flow([
			ui.button({label = "audioTools.listen", icon = "play", variant = "white", size = "sm", name = "tools_listen", on_click = func() -> void:
				if player.playing:
					player.stop()
					return
				var path: String = sdk.files.path_of(out)
				var st: AudioStream = null
				match out.get_extension().to_lower():
					"mp3": st = AudioStreamMP3.load_from_file(path)
					"wav": st = AudioStreamWAV.load_from_file(path)
					"ogg": st = AudioStreamOggVorbis.load_from_file(path)
				if st == null:
					ui.toast("audioTools.err.play", "error")
					return
				player.stream = st
				player.play()}),
			ui.button({label = "audioTools.send", icon = "upload", size = "sm", name = "tools_send", on_click = func() -> void: await _send(out)}),
			ui.button({label = "audioTools.showFolder", icon = "folder", variant = "white", size = "sm", on_click = func() -> void: sdk.files.open_folder("Output")}),
		], 8))

	# ---- thêm file ----
	ref.add = func() -> void:
		var picked := PackedStringArray(incoming)
		incoming = []
		if picked.is_empty():
			picked = await ui.pick_files(PackedStringArray(FILTERS))
		if picked.is_empty():
			return
		var n := 0
		for src in picked:
			if not T.importable(src):
				continue
			var name := src.get_file().validate_filename()
			var rel := "Input/" + name
			var i := 2
			while sdk.files.exists(rel):
				rel = "Input/%s (%d).%s" % [name.get_basename(), i, name.get_extension()]
				i += 1
			if await sdk.files.import_file(src, rel):
				n += 1
				selected = rel
		ui.toast("audioTools.added", "ok", {n = n})
		ref.draw_list.call()

	ref.draw_list.call()
	if incoming.size():
		ref.add.call()
	return func() -> void: player.stop()

func _show_measure(box: VBoxContainer, m: Dictionary) -> void:
	var ui = sdk.ui
	var lufs := float(m.lufs)
	box.add_child(ui.flow([
		ui.col([ui.raw("%.1f" % lufs if lufs > -60 else "—", "H1"), ui.text("audioTools.measure.lufs", {}, "SmallMuted")], 0),
		ui.col([ui.raw("%.1f" % float(m.truePeak) if float(m.truePeak) > -100 else "—", "H2"), ui.text("audioTools.measure.peak", {}, "SmallMuted")], 0),
		ui.col([ui.raw("%.1f" % float(m.lra), "H2"), ui.text("audioTools.measure.lra", {}, "SmallMuted")], 0),
	], 28))
	for k in m.get("advice", []):
		box.add_child(ui.wrapl(ui.raw("• " + sdk.t(str(k), {lufs = "%.1f" % lufs, peak = "%.1f" % float(m.truePeak)}))))

func _send(rel: String) -> void:
	var ui = sdk.ui
	if not sdk.connectors.list().has("bandlab"):
		ui.toast("audioTools.err.noBandlab", "error")
		return
	var r: Dictionary = await sdk.connectors.send("bandlab", "importFile", {module = sdk.id, path = rel, name = rel.get_file().get_basename(), time = sdk.transport.playhead("bandlab")})
	ui.toast("audioTools.sent" if r.ok else (r.error if str(r.error) != "" else "audioTools.err.send"), "ok" if r.ok else "error")
