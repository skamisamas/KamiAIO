# Module Lyrics Pad — viết lời: đoạn, hợp âm trên lời, đếm âm tiết từng dòng, dịch giọng, gửi lời sang Karaoke.
# Lưu ở Lyrics Pad/<tên>.txt (chữ thường, mở được bằng mọi trình soạn thảo).
extends RefCounted

const Pad := preload("pad.gd")
const Editor := preload("editor.gd")

var sdk

func activate(s) -> Dictionary:
	sdk = s
	var routes := {
		home = func(page: Control, _p: Dictionary) -> Variant: return _home(page),
		pad = func(page: Control, p: Dictionary) -> Variant:
			var e = Editor.new()
			page.add_child(e.setup(sdk, str(p.get("name", ""))))
			return e.cleanup,
		guide = func(page: Control, _p: Dictionary) -> Variant:
			page.add_child(sdk.ui.page_head([
				sdk.ui.button({icon = "arrow", variant = "white", size = "sm", title = "common.back", flip = true, on_click = func() -> void: sdk.nav.go("home")}),
				sdk.ui.icon("book", 3),
				sdk.ui.text("lyricsPad.guide.title", {}, "H1"),
			]))
			page.add_child(sdk.ui.panel([sdk.ui.guide("lyricsPad.guide.body")], "note"))
			return null,
	}
	# 0.6.0: file lời thả vào app → mỗi file thành một trang (bỏ mốc giờ LRC / SRT), mở trang đầu
	routes["@open"] = func(paths: Array) -> Variant:
		var first := ""
		for p in paths:
			var text := FileAccess.get_file_as_string(str(p))
			if text == "":
				continue
			var name := _free_name(str(p).get_file().get_basename().validate_filename())
			if sdk.files.write_text(name, Pad.from_timed(text, str(p).get_extension())):
				if first == "":
					first = name
		if first == "":
			return {ok = false, error = "lyricsPad.err.read"}
		sdk.nav.go("pad", {name = first})
		return null
	return routes

func _free_name(n: String) -> String:
	if n == "":
		n = sdk.t("lyricsPad.untitled")
	var base := n
	var i := 2
	while sdk.files.exists(base + ".txt"):
		base = "%s (%d)" % [n, i]
		i += 1
	return base + ".txt"

func _pads() -> Array:
	var out: Array = []
	for e in sdk.files.list(""):
		if not e.dir and str(e.name).to_lower().ends_with(".txt"):
			out.append(e)
	out.sort_custom(func(a, b): return a.mtime > b.mtime)
	return out

func _home(page: Control) -> Variant:
	var ui = sdk.ui
	page.add_child(ui.page_head([ui.icon("lyrics", 3), ui.text("lyricsPad.title", {}, "H1"),
		ui.button({label = "lyricsPad.guideBtn", icon = "book", variant = "white", size = "sm", on_click = func() -> void: sdk.nav.go("guide")}),
		ui.button({label = "lyricsPad.openFolder", icon = "folder", variant = "white", size = "sm", on_click = func() -> void: sdk.files.open_folder("")}),
	]))
	page.add_child(ui.flow([ui.button({label = "lyricsPad.new", icon = "edit", name = "pad_new", on_click = _new_pad})]))
	var grid: Container = ui.grid(260)
	page.add_child(grid)
	var pads := _pads()
	if pads.is_empty():
		grid.add_child(ui.empty("lyricsPad.empty", "lyrics"))
	for e in pads:
		var text: Variant = sdk.files.read_text(e.path)
		var st: Dictionary = Pad.stats(str(text) if text != null else "")
		var title: Label = ui.raw(str(e.name).get_basename())
		title.clip_text = true
		title.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var path: String = e.path
		grid.add_child(ui.card([ui.icon("lyrics"), title], [
			ui.flow([ui.text("lyricsPad.stats", st, "Badge")]),
			ui.row([
				ui.button({label = "lyricsPad.open", icon = "edit", name = "pad_" + path.get_basename().validate_node_name(), on_click = func() -> void: sdk.nav.go("pad", {name = path})}),
				ui.button({icon = "trash", variant = "white", size = "sm", title = "lyricsPad.delete", on_click = func() -> void:
					if await ui.confirm("lyricsPad.deleteTitle", "lyricsPad.deleteBody", {name = path.get_basename()}):
						sdk.files.remove(path)
						sdk.nav.go("home")}),
			], 8),
		]))
	return null

func _new_pad() -> void:
	var ui = sdk.ui
	var f = ui.field({label = "lyricsPad.padName", placeholder = "lyricsPad.untitled", name = "pad_new_name"})
	var ref := {}
	var go := func() -> void:
		var n: String = f.value().strip_edges().validate_filename()
		if n == "":
			n = sdk.t("lyricsPad.untitled")
		var base := n
		var i := 2
		while sdk.files.exists(base + ".txt"):
			base = "%s (%d)" % [n, i]
			i += 1
		var file := base + ".txt"
		sdk.files.write_text(file, sdk.t("lyricsPad.template"))
		ref.m.close()
		sdk.nav.go("pad", {name = file})
	f.input.text_submitted.connect(func(_v: String) -> void: go.call())
	ref.m = ui.modal({title = "lyricsPad.new", body = [f], actions = [
		{label = "common.cancel", variant = "white"},
		{label = "common.create", name = "pad_create", on_click = go},
	]})
