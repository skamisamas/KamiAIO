# Trang một bài hát: xem trước ở trên, thanh phát, các thẻ Lời | Canh giờ | Nhạc & BandLab | Hiển thị.
# Trạng thái giữ trong biến của node (lambda GDScript chụp biến cục bộ theo giá trị → tránh lỗi).
extends VBoxContainer

const L := preload("lyrics.gd")
const Song := preload("song.gd")
const Tap := preload("tap.gd")
const Display := preload("display.gd")
const Player := preload("player.gd")
const Popout := preload("popout.gd")
const Library := preload("library.gd")
const Dock := preload("dock.gd")
const History := preload("history.gd")

## Lịch sử hoàn tác theo bài (giữ qua lần vẽ lại trang; mất khi tắt app) + lúc sao lưu gần nhất.
static var histories := {}
static var last_backup := {}

const TABS := [["lyrics", "karaoke.tab.lyrics", "lyrics"], ["sync", "karaoke.tab.sync", "keyboard"], ["media", "karaoke.tab.media", "note"], ["display", "karaoke.tab.display", "video"]]

var sdk
var ui
var folder := ""
var song: Dictionary = {}
var tab := "lyrics"
var player: PanelContainer
var preview: Control
var body := VBoxContainer.new()
var tabs_row := HFlowContainer.new()
var save_state: Label
var save_timer := Timer.new()
var on_frame: Array = []
var tap_key := Callable()
# canh giờ
var st: Variant = null
var tap_mode := "line"
# KamiAIO Dock
var _dock_line := -2
var _dock_wav := ""
var hist: History
var undo_btn: Button
var redo_btn: Button

func setup(s, params: Dictionary) -> VBoxContainer:
	sdk = s
	ui = s.ui
	folder = str(params.get("song", ""))
	add_theme_constant_override("separation", 12)
	size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var loaded: Variant = Song.load_song(sdk.files, folder)
	if not (loaded is Dictionary):
		add_child(ui.empty("karaoke.err.notFound", "cross"))
		set_process(false)
		set_process_input(false)
		return self
	song = loaded
	if TABS.any(func(x): return x[0] == params.get("tab", "")):
		tab = params.tab
	save_timer.one_shot = true
	save_timer.wait_time = 0.7
	save_timer.timeout.connect(_save_now)
	add_child(save_timer)
	save_state = ui.text("karaoke.song.saved", {}, "SmallMuted")
	if not histories.has(folder):
		histories[folder] = History.new(_snap())
	hist = histories[folder]
	if History.due(float(last_backup.get(folder, 0.0)), Time.get_unix_time_from_system()):
		_backup()
	add_child(ui.page_head([
		ui.button({icon = "arrow", variant = "white", size = "sm", title = "common.back", flip = true, name = "karaoke_back", on_click = func() -> void: sdk.nav.go("home")}),
		ui.text("karaoke.song.heading", {}, "H1"),
		save_state,
	]))
	undo_btn = ui.button({icon = "undo", variant = "white", size = "sm", title = "karaoke.history.undo", name = "karaoke_undo", on_click = undo})
	redo_btn = ui.button({icon = "undo", flip = true, variant = "white", size = "sm", title = "karaoke.history.redo", name = "karaoke_redo", on_click = redo})
	add_child(ui.flow([
		ui.button({label = "common.save", icon = "tick", size = "sm", on_click = _save_now}),
		undo_btn, redo_btn,
		ui.button({label = "karaoke.history.backups", icon = "restart", variant = "white", size = "sm", name = "karaoke_backups", on_click = _backups}),
	], 8))
	_history_buttons()
	var title_in = ui.field({label = "karaoke.song.title", value = song.title, on_input = func(v: String) -> void:
		song.title = v
		changed()})
	var artist_in = ui.field({label = "karaoke.song.artist", value = song.artist, on_input = func(v: String) -> void:
		song.artist = v
		changed()})
	var names := BoxContainer.new()
	names.add_theme_constant_override("separation", 14)
	names.add_child(title_in)
	names.add_child(artist_in)
	names.set_meta("flex", true)
	add_child(names)
	var frame := PanelContainer.new()
	frame.theme_type_variation = "Slot"
	preview = Display.new()
	preview.custom_minimum_size.y = 250
	preview.name = "karaoke_preview"
	frame.add_child(preview)
	add_child(frame)
	player = Player.new().setup(sdk)
	add_child(player)
	tabs_row.add_theme_constant_override("h_separation", 8)
	tabs_row.add_theme_constant_override("v_separation", 8)
	add_child(tabs_row)
	body.add_theme_constant_override("separation", 12)
	body.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	add_child(body)
	player.set_media(_abs(Song.audio_file(song)))
	_refresh_preview()
	_draw_tabs()
	_draw_body()
	tree_exiting.connect(_on_exit)
	tree_entered.connect(func() -> void:
		get_viewport().size_changed.connect(_on_resize)
		_on_resize())
	_dock_files()
	return self

## WAV mới (nhập video / mở bài) → lên Dock
func _dock_files() -> void:
	var w := str(song.media.get("wav", ""))
	if w != _dock_wav:
		_dock_wav = w
		Dock.remember(sdk, folder, song)

func _abs(rel: String) -> String:
	return sdk.files.path_of(folder + "/" + rel) if rel != "" else ""

func _on_exit() -> void:
	if not song.is_empty():
		sdk.dock.set_line("", "")
	if not save_timer.is_stopped():
		save_timer.stop()
		Song.save_song(sdk.files, folder, song)

## Có thay đổi: lưu sau 0,7 giây, cập nhật xem trước và cửa sổ ghim.
func changed(now := false) -> void:
	save_state.text = sdk.t("karaoke.song.unsaved")
	_refresh_preview()
	_dock_files()
	_dock_line = -2
	if now:
		_save_now()
	else:
		save_timer.start()

func _save_now() -> void:
	save_timer.stop()
	var ok := Song.save_song(sdk.files, folder, song)
	save_state.text = sdk.t("karaoke.song.saved" if ok else "karaoke.err.save")
	if ok and hist:
		hist.commit(_snap())
		_history_buttons()
		if History.due(float(last_backup.get(folder, 0.0)), Time.get_unix_time_from_system()):
			_backup()

# ---------------- hoàn tác / sao lưu (0.6.0) ----------------

## Trạng thái bài để so / hoàn tác (bỏ giờ lưu).
func _snap() -> String:
	var d := song.duplicate(true)
	d.erase("updated_at")
	return Song.to_json(d)

func _history_buttons() -> void:
	if undo_btn:
		undo_btn.disabled = not hist.can_undo()
		redo_btn.disabled = not hist.can_redo()

func undo() -> void:
	if not save_timer.is_stopped():
		_save_now()
	_apply(hist.undo(), "karaoke.history.undone")

func redo() -> void:
	if not save_timer.is_stopped():
		_save_now()
	_apply(hist.redo(), "karaoke.history.redone")

## Nạp một trạng thái (từ hoàn tác hoặc bản sao lưu) rồi vẽ lại trang.
func _apply(state: String, toast_key: String) -> void:
	if state == "":
		ui.toast("karaoke.history.nothing", "info")
		return
	var s: Variant = Song.from_json(state)
	if not (s is Dictionary):
		ui.toast("karaoke.err.backup", "error")
		return
	song = s
	Song.save_song(sdk.files, folder, song)
	ui.toast(toast_key, "ok")
	sdk.nav.go("song", {song = folder, tab = tab})

func _backup() -> void:
	var dir := folder + "/" + History.BACKUP_DIR
	var now := Time.get_unix_time_from_system()
	if not sdk.files.write_text(dir + "/" + History.backup_name(now), Song.to_json(song)):
		return
	last_backup[folder] = now
	var names: Array = []
	for e in sdk.files.list(dir):
		if not e.dir:
			names.append(str(e.name))
	for n in History.to_prune(names):
		sdk.files.remove(dir + "/" + str(n))

func _backups() -> void:
	var dir := folder + "/" + History.BACKUP_DIR
	var names: Array = []
	for e in sdk.files.list(dir):
		if not e.dir and History.backup_time(str(e.name)) >= 0:
			names.append(str(e.name))
	names.sort()
	names.reverse()
	var ref := {}
	var rows: Array = [ui.para("karaoke.history.backupsIntro", {n = History.KEEP}, "Small")]
	if names.is_empty():
		rows.append(ui.text("karaoke.history.noBackups", {}, "SmallMuted"))
	for i in names.size():
		var n: String = names[i]
		var t := History.backup_time(n) + int(Time.get_time_zone_from_system().get("bias", 0)) * 60
		var when := Time.get_datetime_string_from_unix_time(t, true)
		rows.append(ui.row([ui.grow(ui.raw(when)), ui.button({label = "karaoke.history.restore", size = "sm", variant = "white", name = "backup_%d" % i, on_click = func() -> void:
			var txt: Variant = sdk.files.read_text(dir + "/" + n)
			ref.m.close()
			if not save_timer.is_stopped():
				_save_now()
			if txt is String and Song.from_json(txt) is Dictionary:
				hist.commit(_snap())
				var s: Dictionary = Song.from_json(txt)
				s.erase("updated_at")
				hist.commit(Song.to_json(s))
			_apply(txt if txt is String else "", "karaoke.history.restored")})], 8))
	ref.m = ui.modal({title = "karaoke.history.backups", body = rows, actions = [{label = "common.close", variant = "white"}]})

func _refresh_preview() -> void:
	var v := str(song.media.get("video", ""))
	preview.set_song(song, _abs(v) if v.ends_with(".ogv") else "")
	Popout.refresh(folder, song)

## giây theo lời (trừ độ lệch khi nguồn là BandLab)
func lyric_time() -> float:
	return Song.lyric_clock(song, player.time(), player.is_local())

func _process(_d: float) -> void:
	if song.is_empty():
		return
	var t := lyric_time()
	preview.update(t, player.playing())
	var dl: Array = Dock.line_at(song.lyrics.lines, t)
	if dl[0] != _dock_line:
		_dock_line = dl[0]
		sdk.dock.set_line(dl[1], dl[2])
	for f: Callable in on_frame:
		f.call(t)

func _input(e: InputEvent) -> void:
	if not (e is InputEventKey) or not e.pressed or e.echo or not is_visible_in_tree():
		return
	var focus := get_viewport().gui_get_focus_owner()
	if focus is LineEdit or focus is TextEdit or focus is SpinBox:
		return
	var k := e as InputEventKey
	if (k.ctrl_pressed or k.meta_pressed) and (k.keycode == KEY_Z or k.keycode == KEY_Y):
		get_viewport().set_input_as_handled()
		if k.keycode == KEY_Y or k.shift_pressed:
			redo()
		else:
			undo()
	elif tap_key.is_valid() and tap_key.call(e):
		get_viewport().set_input_as_handled()
	elif (e as InputEventKey).keycode == KEY_SPACE:
		get_viewport().set_input_as_handled()
		player.toggle()

func _draw_tabs() -> void:
	ui.clear(tabs_row)
	for x in TABS:
		var id: String = x[0]
		tabs_row.add_child(ui.button({label = x[1], icon = x[2], variant = "wood" if id == tab else "white", size = "sm", name = "ktab_" + id, on_click = func() -> void:
			tab = id
			_draw_tabs()
			_draw_body()}))

func _draw_body() -> void:
	tap_key = Callable()
	on_frame.clear()
	st = null
	ui.clear(body)
	match tab:
		"lyrics": _draw_lyrics()
		"sync": _draw_sync()
		"media": _draw_media()
		_: _draw_display()

## Hai cột; cửa sổ hẹp (bố cục KamiAIO 1/3 màn hình) thì xếp chồng.
func _cols(left: Array, right: Array) -> BoxContainer:
	var a: VBoxContainer = ui.col(left, 10)
	var b: VBoxContainer = ui.col(right, 10)
	a.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var box := BoxContainer.new()
	box.add_theme_constant_override("separation", 22)
	box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	box.vertical = _narrow()
	box.set_meta("flex", true)
	box.add_child(a)
	box.add_child(b)
	return box

func _narrow() -> bool:
	return get_viewport_rect().size.x < 1000 if is_inside_tree() else false

func _on_resize() -> void:
	var n := _narrow()
	for c in get_children() + body.get_children():
		if c is BoxContainer and c.has_meta("flex"):
			(c as BoxContainer).vertical = n

# ================= Lời =================
var _table: VBoxContainer
var _text_area

func _draw_lyrics() -> void:
	_text_area = ui.textarea({label = "karaoke.lyrics.text", value = Song.lyrics_text(song.lyrics.lines), rows = 12, placeholder = "karaoke.lyrics.textPh"})
	_text_area.input.name = "karaoke_lyrics_text"
	_table = ui.col([], 4)
	var scroll := ScrollContainer.new()
	scroll.custom_minimum_size.y = 420
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	scroll.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_table.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll.add_child(_table)
	_draw_table()
	var shift := SpinBox.new()
	shift.min_value = -600
	shift.max_value = 600
	shift.step = 0.1
	shift.custom_minimum_size = Vector2(120, 40)
	shift.get_line_edit().custom_minimum_size.y = 40
	body.add_child(_cols([
		_text_area,
		ui.flow([
			ui.button({label = "karaoke.lyrics.apply", icon = "tick", name = "karaoke_apply", on_click = func() -> void:
				song.lyrics.lines = Song.merge_text(song.lyrics.lines, _text_area.input.text)
				_draw_table()
				changed()
				ui.toast("karaoke.lyrics.applied", "ok")}),
			ui.button({label = "karaoke.lyrics.import", icon = "upload", variant = "white", on_click = _import_lyrics}),
		], 8),
		ui.flow([
			ui.button({label = "karaoke.lyrics.exportLrc", icon = "download", variant = "white", size = "sm", on_click = func() -> void:
				sdk.files.save_as(_file_base() + ".lrc", L.serialize_lrc(Song.lrc_view(song)), PackedStringArray(["*.lrc ; LRC"]))}),
			ui.button({label = "karaoke.lyrics.exportSrt", icon = "download", variant = "white", size = "sm", on_click = func() -> void:
				sdk.files.save_as(_file_base() + ".srt", L.serialize_srt(Song.lrc_view(song)), PackedStringArray(["*.srt ; SRT"]))}),
		], 8),
		ui.flow([ui.text("karaoke.lyrics.shiftAll", {}, "Small"), shift, ui.button({label = "karaoke.lyrics.shiftApply", variant = "white", size = "sm", on_click = func() -> void:
			if shift.value == 0:
				return
			song.lyrics = L.shift(song.lyrics, shift.value)
			_draw_table()
			changed()})], 8),
	], [ui.text("karaoke.lyrics.lines", {}, "H3"), scroll]))

func _file_base() -> String:
	return (str(song.title) if str(song.title) != "" else "lyrics").validate_filename()

func _import_lyrics() -> void:
	var path: String = await ui.pick_file(PackedStringArray(Library.LYRIC_FILTERS))
	if path == "":
		return
	var lyr := L.read_file(path)
	if lyr.lines.is_empty():
		ui.toast("karaoke.err.noLyrics", "error")
		return
	song.lyrics = {lines = lyr.lines, offset_ms = lyr.offset_ms}
	if str(song.title) == "" and str(lyr.title) != "":
		song.title = lyr.title
	if str(song.artist) == "" and str(lyr.artist) != "":
		song.artist = lyr.artist
	_text_area.input.text = Song.lyrics_text(song.lyrics.lines)
	_draw_table()
	changed()

func _draw_table() -> void:
	ui.clear(_table)
	var lines: Array = song.lyrics.lines
	for i in lines.size():
		_table.add_child(_line_row(i))

func _line_row(i: int) -> HBoxContainer:
	var line: Dictionary = song.lyrics.lines[i]
	var num: Label = ui.raw(str(i + 1), "SmallMuted")
	num.custom_minimum_size.x = 26
	num.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	var t_in := LineEdit.new()
	t_in.custom_minimum_size = Vector2(96, 40)
	t_in.placeholder_text = "--:--.--"
	t_in.tooltip_text = sdk.t("karaoke.lyrics.time")
	t_in.text = L.format_time(line.t) if L.timed(line.t) else ""
	t_in.name = "ktime_%d" % i
	var commit := func() -> void:
		var v := L.parse_time(t_in.text) if t_in.text.strip_edges() != "" else NAN
		if (is_nan(v) and not L.timed(line.t)) or (L.timed(line.t) and absf(v - line.t) < 0.0005):
			t_in.text = L.format_time(line.t) if L.timed(line.t) else ""
			return
		line.t = v
		line.words = null
		t_in.text = L.format_time(v) if L.timed(v) else ""
		changed()
	t_in.text_submitted.connect(func(_v: String) -> void: commit.call())
	t_in.focus_exited.connect(commit)
	var nudge := func(d: float) -> void:
		if not L.timed(line.t):
			return
		line.t = L.round3(maxf(0.0, line.t + d))
		if line.get("words") is Array:
			for w in line.words:
				w.t = L.round3(maxf(0.0, w.t + d))
		t_in.text = L.format_time(line.t)
		changed()
	var txt: Label = ui.raw(str(line.text))
	txt.clip_text = true
	txt.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	txt.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	txt.custom_minimum_size.x = 40
	return ui.row([num, t_in,
		ui.button({raw = "-0.1", variant = "white", size = "sm", title = "karaoke.lyrics.earlier", on_click = func() -> void: nudge.call(-0.1)}),
		ui.button({raw = "+0.1", variant = "white", size = "sm", title = "karaoke.lyrics.later", on_click = func() -> void: nudge.call(0.1)}),
		ui.button({icon = "play", variant = "white", size = "sm", title = "karaoke.lyrics.playFrom", on_click = func() -> void:
			if L.timed(line.t):
				player.seek(line.t - 1.0)
				if not player.playing():
					player.toggle()}),
		txt], 6)

# ================= Canh giờ (tap) =================
var _view: VBoxContainer
var _info: Label
var _from: SpinBox
var _start_btn: Button
var _tap_btns: Array = []

func _draw_sync() -> void:
	tap_mode = str(sdk.storage.get_value("tap_mode", "line"))
	var lines: Array = song.lyrics.lines
	var first_untimed := 0
	for i in lines.size():
		if not L.timed(lines[i].t):
			first_untimed = i
			break
	_from = SpinBox.new()
	_from.min_value = 1
	_from.max_value = maxi(1, lines.size())
	_from.value = first_untimed + 1
	_from.custom_minimum_size = Vector2(110, 40)
	_view = ui.col([], 6)
	var view_panel: PanelContainer = ui.panel([_view], "gray")
	view_panel.custom_minimum_size.y = 250
	_info = ui.para("karaoke.sync.ready", {}, "Small")
	_start_btn = ui.button({label = "karaoke.sync.start", icon = "play", name = "karaoke_tap_start", on_click = _tap_begin})
	var finish_btn: Button = ui.button({label = "karaoke.sync.finish", icon = "tick", variant = "white", name = "karaoke_tap_finish", on_click = _tap_finish})
	var tap_btn: Button = ui.button({label = "karaoke.sync.tap", size = "lg", variant = "red", name = "karaoke_tap", on_click = _tap})
	tap_btn.custom_minimum_size.x = 180
	var undo_btn: Button = ui.button({label = "karaoke.sync.undo", icon = "restart", variant = "white", on_click = func() -> void:
		if st != null:
			st = Tap.undo(st)
			_draw_view()})
	var end_btn: Button = ui.button({label = "karaoke.sync.lineEnd", variant = "white", on_click = _tap_line_end})
	_tap_btns = [tap_btn, undo_btn, end_btn, finish_btn]
	tap_key = func(e: InputEventKey) -> bool:
		if st == null:
			return false
		match e.keycode:
			KEY_SPACE:
				_tap()
			KEY_BACKSPACE:
				st = Tap.undo(st)
				_draw_view()
			KEY_ENTER, KEY_KP_ENTER:
				_tap_line_end()
			KEY_ESCAPE:
				_tap_finish()
			_:
				return false
		return true
	body.add_child(_cols([
		ui.guide("karaoke.sync.help"),
		ui.select({label = "karaoke.sync.mode", value = tap_mode, options = [{value = "line", label = "karaoke.sync.modeLine"}, {value = "word", label = "karaoke.sync.modeWord"}], on_change = func(v: String) -> void:
			tap_mode = v
			sdk.storage.set_value("tap_mode", v)}),
		ui.row([ui.text("karaoke.sync.fromLine", {}, "Small"), _from], 10),
		ui.flow([_start_btn, finish_btn], 8),
	], [_info, view_panel, ui.flow([tap_btn, undo_btn, end_btn], 8), ui.para("karaoke.sync.keys", {}, "SmallMuted")]))
	_draw_view()

func _tap_begin() -> void:
	var lines: Array = song.lyrics.lines
	if lines.is_empty():
		ui.toast("karaoke.err.noLyrics", "error")
		return
	var from := clampi(int(_from.value) - 1, 0, lines.size() - 1)
	st = Tap.start(song.lyrics, tap_mode, from)
	if player.is_local():
		if from > 0 and L.timed(lines[from - 1].t):
			player.seek(lines[from - 1].t)
		if not player.playing():
			player.toggle()
	_draw_view()

func _tap() -> void:
	if st == null:
		_tap_begin()
		return
	st = Tap.tap(st, lyric_time())
	ui.sfx("clicked-in")
	if Tap.done(st):
		_tap_finish()
	else:
		_draw_view()

func _tap_line_end() -> void:
	if st != null:
		st = Tap.tap_end(st, lyric_time())
		_draw_view()

func _tap_finish() -> void:
	if st == null:
		return
	song.lyrics = Tap.finish(st, song.lyrics)
	st = null
	changed(true)
	ui.toast("karaoke.sync.saved", "ok")
	_draw_view()

func _draw_view() -> void:
	var running := st != null
	_start_btn.visible = not running
	for b: Button in _tap_btns:
		b.disabled = not running
	ui.clear(_view)
	var lines: Array = st.lines if running else song.lyrics.lines
	var cur: int = st.line if running else -1
	var start := maxi(0, maxi(cur, 0) - 2)
	for i in range(start, mini(lines.size(), start + 7)):
		var l: Dictionary = lines[i]
		var time: Label = ui.raw(L.format_time(l.t) if L.timed(l.t) else "--:--.--", "Small")
		time.custom_minimum_size.x = 92
		var txt := str(l.text)
		if running and i == cur and tap_mode == "word" and l.get("words") is Array:
			txt = ""
			for wi in l.words.size():
				var w := str(l.words[wi].text)
				txt += ("[" + w.strip_edges() + "] " if wi == st.word else w)
		var lab: Label = ui.raw(txt, "Big" if i == cur else "")
		lab.clip_text = true
		lab.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		lab.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		if i == cur:
			lab.add_theme_color_override("font_color", Color("#8a3b2b"))
		var r: HBoxContainer = ui.row([time, lab], 10)
		r.modulate.a = 1.0 if i == cur else (0.8 if i < cur else 0.55)
		_view.add_child(r)
	_info.text = sdk.t("karaoke.sync.progress", {n = mini(st.line + 1, st.lines.size()), total = st.lines.size()}) if running else sdk.t("karaoke.sync.ready")

# ================= Nhạc & BandLab =================
var _files_box: VBoxContainer
var _prog_box: VBoxContainer
var _prog
var _prog_label: Label
var _send_btn: Button
var _no_plugin: Label
var _instr_box: VBoxContainer

func _draw_media() -> void:
	_files_box = ui.col([], 6)
	_instr_box = ui.col([], 6)
	_draw_instr()
	_draw_files()
	_prog = ui.progress(0.0)
	_prog_label = ui.para("karaoke.import.uploading", {}, "Small")
	_prog_box = ui.col([_prog_label, _prog], 6)
	_prog_box.visible = false
	_send_btn = ui.button({label = "karaoke.media.sendBandlab", icon = "plug", variant = "white", name = "karaoke_send", on_click = _send_bandlab})
	_no_plugin = ui.para("karaoke.media.noPlugin", {}, "SmallMuted")
	var off: Callable = sdk.transport.on_sources(func(_l: Array) -> void:
		if is_instance_valid(_send_btn):
			_sync_plugin())
	_send_btn.tree_exiting.connect(off)
	_sync_plugin()
	body.add_child(_cols([
		ui.text("karaoke.media.files", {}, "H3"),
		_files_box,
		ui.flow([
			ui.button({label = "karaoke.media.importVideo", icon = "video", name = "karaoke_import_video", on_click = _import_video}),
			ui.button({label = "karaoke.media.importAudio", icon = "upload", variant = "white", on_click = _import_audio}),
		], 8),
		_prog_box,
		ui.text("karaoke.media.make", {}, "H3"),
		ui.flow([
			ui.button({label = "karaoke.media.vocalRemove", icon = "mic", variant = "white", size = "sm", name = "karaoke_vocal", on_click = _vocal_remove}),
			ui.button({label = "karaoke.media.exportMp4", icon = "video", variant = "white", size = "sm", name = "karaoke_mp4", on_click = _export_mp4}),
		], 8),
		ui.wrapl(ui.para("karaoke.media.vocalNote", {}, "SmallMuted")),
		_instr_box,
	], [
		ui.text("karaoke.media.toBandlab", {}, "H3"),
		ui.guide("karaoke.media.bandlabHelp"),
		ui.flow([
			ui.button({label = "karaoke.media.openFolder", icon = "folder", on_click = func() -> void: sdk.files.open_folder(folder)}),
			_send_btn,
			ui.button({label = "karaoke.media.openBandlab", icon = "globe", variant = "white", size = "sm", on_click = func() -> void:
				var r: Dictionary = await sdk.connectors.open("bandlab")
				if not r.ok:
					ui.toast(r.error, "error")}),
		], 8),
		_no_plugin,
		ui.slider({label = "karaoke.media.offset", min = -30000, max = 30000, step = 10, value = song.offset_ms, format = func(v: float) -> String: return "%.2f s" % (v / 1000.0), on_input = func(v: float) -> void:
			song.offset_ms = v
			changed()}),
		ui.para("karaoke.media.offsetHelp", {}, "SmallMuted"),
	]))

func _draw_files() -> void:
	ui.clear(_files_box)
	for x in [["karaoke.media.video", "source", "video"], ["karaoke.media.wavFile", "wav", "note"], ["karaoke.media.mp3File", "audio", "note"], ["karaoke.media.instrumental", "instrumental", "volume"]]:
		if x[1] == "instrumental" and str(song.media.get("instrumental", "")) == "":
			continue
		var v := str(song.media.get(x[1], ""))
		var name_l: Label = ui.raw(v if v != "" else "—")
		name_l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		name_l.clip_text = true
		_files_box.add_child(ui.row([ui.icon(x[2]), ui.text(x[0], {}, "Small"), name_l], 8))

func _bandlab_on() -> bool:
	return sdk.connectors.list().has("bandlab")

func _sync_plugin() -> void:
	_send_btn.disabled = not _bandlab_on() or str(song.media.get("wav", "")) == ""
	_no_plugin.visible = not _bandlab_on()

func _send_bandlab() -> void:
	if not _bandlab_on() or str(song.media.get("wav", "")) == "":
		return
	_send_btn.disabled = true
	ui.toast("karaoke.media.sending", "info")
	# tên file = tên bài → thành tên track trong BandLab
	var name := ((str(song.title) if str(song.title) != "" else folder) + ".wav").validate_filename()
	var r: Dictionary = await sdk.connectors.send("bandlab", "importFile", {module = sdk.id, path = folder + "/" + str(song.media.wav), name = name, time = maxf(0.0, float(song.offset_ms) / 1000.0)})
	if is_instance_valid(_send_btn):
		_sync_plugin()
	var e := str(r.get("error", ""))
	if r.ok:
		ui.toast("karaoke.media.sent", "ok")
	elif e.begins_with("err.") or e.begins_with("karaoke."):
		ui.toast(e, "error")
	else:
		ui.toast("karaoke.media.sendFailed", "error", {reason = e})

func _report(key: String, f: float) -> void:
	if is_instance_valid(_prog_box):
		_prog_box.visible = true
		_prog_label.text = sdk.t(key)
		_prog.set_value(f)

func _import_video() -> void:
	var path: String = await ui.pick_file(PackedStringArray(Library.VIDEO_FILTERS))
	if path == "":
		return
	var e: String = await Library.import_video_into(sdk, folder, song, path, _report)
	ui.toast("karaoke.import.done" if e == "" else e, "ok" if e == "" else "error")
	if is_instance_valid(_files_box):
		_draw_files()
		_sync_plugin()
	player.set_media(_abs(Song.audio_file(song)))
	_refresh_preview()

func _import_audio() -> void:
	var path: String = await ui.pick_file(PackedStringArray(["*.mp3, *.wav, *.ogg ; Audio"]))
	if path == "":
		return
	var name := "audio." + path.get_extension().to_lower()
	_report("karaoke.import.uploading", 0.0)
	if not await sdk.files.import_file(path, folder + "/" + name, func(f: float) -> void: _report("karaoke.import.uploading", f)):
		ui.toast("karaoke.err.save", "error")
		return
	if name.ends_with(".wav"):
		song.media.wav = name
		song.media.erase("audio")
	else:
		song.media.audio = name
	changed(true)
	if is_instance_valid(_files_box):
		_draw_files()
		_sync_plugin()
	player.set_media(_abs(Song.audio_file(song)))

## Chọn phát bản đã bỏ giọng (khi có).
func _draw_instr() -> void:
	ui.clear(_instr_box)
	if str(song.media.get("instrumental", "")) == "":
		return
	_instr_box.add_child(ui.checkbox({label = "karaoke.media.useInstrumental", checked = bool(song.media.get("use_instrumental", false)), on_change = func(v: bool) -> void:
		song.media.use_instrumental = v
		changed(true)
		player.set_media(_abs(Song.audio_file(song)))}))

## Nguồn nhạc cho công cụ ffmpeg: WAV (tốt nhất) → MP3.
func _source_audio() -> String:
	var m: Dictionary = song.media
	for k in ["wav", "audio"]:
		if str(m.get(k, "")) != "":
			return folder + "/" + str(m[k])
	return ""

func _vocal_remove() -> void:
	var src := _source_audio()
	if src == "":
		ui.toast("karaoke.media.needAudio", "error")
		return
	if not sdk.tools.has_ffmpeg():
		ui.toast("karaoke.err.noFfmpeg", "error")
		return
	_report("karaoke.media.removing", 0.0)
	var r: Dictionary = await sdk.tools.audio("vocal-remove", {input = src, output = folder + "/instrumental.wav"}, func(f: float) -> void: _report("karaoke.media.removing", f))
	if is_instance_valid(_prog_box):
		_prog_box.visible = false
	if not r.ok:
		ui.toast(r.error, "error")
		return
	song.media.instrumental = "instrumental.wav"
	song.media.use_instrumental = true
	changed(true)
	player.set_media(_abs(Song.audio_file(song)))
	ui.toast("karaoke.media.removed", "ok")
	if is_instance_valid(_files_box):
		_draw_files()
		_draw_instr()

func _export_mp4() -> void:
	var src := folder + "/" + Song.audio_file(song) if Song.audio_file(song) != "" else ""
	if src == "":
		ui.toast("karaoke.media.needAudio", "error")
		return
	var lyr := Song.timed_lyrics(song)
	if lyr.lines.is_empty():
		ui.toast("karaoke.media.needTiming", "error")
		return
	if not sdk.tools.has_ffmpeg():
		ui.toast("karaoke.err.noFfmpeg", "error")
		return
	var name := ((str(song.title) if str(song.title) != "" else folder).validate_filename())
	var out := folder + "/Exports/" + name + ".mp4"
	var opts := {lyrics = lyr, display = song.display, title = str(song.title), artist = str(song.artist)}
	if song.display.get("bg") == "video" and str(song.media.get("source", "")) != "":
		opts.background = folder + "/" + str(song.media.source)
	_report("karaoke.media.exporting", 0.0)
	var r: Dictionary = await sdk.tools.audio("karaoke-video", {input = src, output = out, opts = opts}, func(f: float) -> void: _report("karaoke.media.exporting", f))
	if is_instance_valid(_prog_box):
		_prog_box.visible = false
	if not r.ok:
		ui.toast(r.error, "error")
		return
	ui.toast("karaoke.media.exported", "ok", {name = name + ".mp4"})
	sdk.files.open_folder(folder + "/Exports")

# ================= Hiển thị =================
func _set_display(k: String, v: Variant) -> void:
	song.display[k] = v
	changed()

func _color(label_key: String, k: String) -> HBoxContainer:
	var b := ColorPickerButton.new()
	b.color = Color(str(song.display[k]))
	b.custom_minimum_size = Vector2(56, 40)
	b.edit_alpha = false
	b.color_changed.connect(func(c: Color) -> void: _set_display(k, "#" + c.to_html(false)))
	var r: HBoxContainer = ui.row([b, ui.text(label_key, {}, "Small")], 8)
	r.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	return r

func _draw_display() -> void:
	var d: Dictionary = song.display
	var popout_script: GDScript = Popout
	body.add_child(_cols([
		ui.text("karaoke.display.open", {}, "H3"),
		ui.flow([
			ui.button({label = "karaoke.display.pinned", icon = "pin", name = "karaoke_pin", on_click = func() -> void: Popout.open(sdk, folder, song, "pinned", popout_script)}),
			ui.button({label = "karaoke.display.window", icon = "video", variant = "white", on_click = func() -> void: Popout.open(sdk, folder, song, "window", popout_script)}),
			ui.button({label = "karaoke.display.stream", icon = "window", variant = "white", name = "karaoke_stream_btn", on_click = func() -> void: Popout.open(sdk, folder, song, "stream", popout_script)}),
			ui.button({icon = "cross", variant = "white", size = "sm", title = "karaoke.display.closePinned", on_click = func() -> void:
				for k in ["pinned", "window", "stream"]:
					Popout.shut(k)}),
		], 8),
		ui.wrapl(ui.para("karaoke.display.streamHelp", {}, "SmallMuted")),
		_color("karaoke.display.streamColor", "stream_color"),
		ui.guide("karaoke.display.help"),
	], [
		ui.text("karaoke.display.look", {}, "H3"),
		ui.slider({label = "karaoke.display.fontSize", min = 18, max = 120, value = d.font_size, format = func(v: float) -> String: return "%dpx" % v, on_input = func(v: float) -> void: _set_display("font_size", int(v))}),
		ui.slider({label = "karaoke.display.lines", min = 1, max = 4, value = d.lines, format = func(v: float) -> String: return str(int(v)), on_input = func(v: float) -> void: _set_display("lines", int(v))}),
		ui.flow([
			ui.select({label = "karaoke.display.bg", value = d.bg, options = [{value = "video", label = "karaoke.display.bgVideo"}, {value = "color", label = "karaoke.display.bgColor"}], on_change = func(v: String) -> void: _set_display("bg", v)}),
			ui.select({label = "karaoke.display.align", value = d.align, options = [{value = "center", label = "karaoke.display.center"}, {value = "left", label = "karaoke.display.left"}], on_change = func(v: String) -> void: _set_display("align", v)}),
		], 12),
		ui.flow([_color("karaoke.display.color", "color"), _color("karaoke.display.highlight", "highlight")], 12),
		ui.flow([_color("karaoke.display.outline", "outline"), _color("karaoke.display.background", "bg_color")], 12),
		ui.checkbox({label = "karaoke.display.showTitle", checked = d.show_title, on_change = func(v: bool) -> void: _set_display("show_title", v)}),
	]))
