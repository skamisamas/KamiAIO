# Lần chạy đầu: chọn ngôn ngữ + thư mục lưu file (mặc định Documents/KamiAIO).
extends RefCounted

const Common := preload("res://core/screen.gd")

static func render(root: Control, on_done: Callable) -> void:
	var info: Dictionary = await Api.get_json("/api/setup")
	var langs: Dictionary = await Api.get_json("/api/lang")
	var state := {lang = str(info.get("lang", "en")), folder = str(info.get("dataDir", ""))}
	# Lần đầu: mặc định theo ngôn ngữ của hệ điều hành nếu có bản dịch.
	var os_lang := OS.get_locale_language().to_lower()
	if info.get("firstRun", false) and os_lang != state.lang:
		for l in langs.get("list", []):
			if str(l.code) == os_lang:
				state.lang = os_lang
				await Session.load_lang(os_lang)
				break
	_draw(root, on_done, state, langs)

static func _draw(root: Control, on_done: Callable, state: Dictionary, langs: Dictionary) -> void:
	var options: Array = []
	for l in langs.get("list", []):
		options.append({value = l.code, label = l.name, raw = true})
	var folder := Ui.field({label = "setup.folder", value = state.folder, on_input = func(v: String) -> void: state.folder = v})
	var browse := Ui.button({icon = "folder", variant = "white", title = "setup.browse", on_click = func() -> void:
		var d := FileDialog.new()
		d.file_mode = FileDialog.FILE_MODE_OPEN_DIR
		d.access = FileDialog.ACCESS_FILESYSTEM
		d.use_native_dialog = true
		d.current_dir = folder.input.text
		d.dir_selected.connect(func(p: String) -> void:
			folder.input.text = p
			state.folder = p)
		root.add_child(d)
		d.popup_centered_ratio(0.6)})
	var folder_row := Ui.row([folder, browse], 8)
	browse.size_flags_vertical = Control.SIZE_SHRINK_END
	var start := Ui.button({label = "setup.start", size = "lg", icon = "play", on_click = func() -> void:
		var r := await Api.post("/api/setup", {lang = state.lang, dataDir = folder.input.text})
		if r.ok:
			on_done.call()
		else:
			folder.set_error("setup.err.folder")})
	Common.center_screen(root, [
		Common.title("setup.title", "star"),
		Ui.para("setup.intro"),
		Ui.select({label = "setup.language", value = state.lang, options = options, on_change = func(v: String) -> void:
			state.lang = v
			await Session.load_lang(v)
			_draw(root, on_done, state, langs)}),
		folder_row,
		Ui.para("setup.folderHint", {}, "SmallMuted"),
		start,
	])
