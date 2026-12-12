# Thư viện bài karaoke + tạo bài mới (trống, từ LRC / SRT / TXT, từ video karaoke).
extends RefCounted

const L := preload("lyrics.gd")
const Song := preload("song.gd")

const LYRIC_FILTERS := ["*.lrc, *.srt, *.txt ; Lyrics"]
const VIDEO_FILTERS := ["*.mp4, *.mkv, *.webm, *.mov, *.avi ; Video"]

static func render(sdk, page: Control) -> Variant:
	var ui = sdk.ui
	var grid: Container = ui.grid(280)
	var ref := {}
	page.add_child(ui.page_head([ui.icon("mic", 3), ui.text("karaoke.library.title", {}, "H1"),
		ui.button({label = "karaoke.library.guide", icon = "book", variant = "white", size = "sm", on_click = func() -> void: sdk.nav.go("guide")}),
		ui.button({label = "karaoke.library.openFolder", icon = "folder", variant = "white", size = "sm", on_click = func() -> void: sdk.files.open_folder("")}),
	]))
	page.add_child(ui.flow([
		ui.button({label = "karaoke.library.new", icon = "edit", on_click = func() -> void: create_empty(sdk)}),
		ui.button({label = "karaoke.library.importLyrics", icon = "lyrics", variant = "white", on_click = func() -> void: import_lyrics(sdk)}),
		ui.button({label = "karaoke.library.importVideo", icon = "video", variant = "white", on_click = func() -> void: import_video(sdk)}),
	]))
	page.add_child(grid)
	ref.load = func() -> void:
		ui.clear(grid)
		var songs: Array = []
		for e in sdk.files.list(""):
			if not e.dir:
				continue
			var s: Variant = Song.load_song(sdk.files, e.path)
			if s is Dictionary:
				songs.append({folder = e.path, song = s})
		songs.sort_custom(func(a, b): return a.song.updated_at > b.song.updated_at)
		if songs.is_empty():
			grid.add_child(ui.empty("karaoke.library.empty", "mic"))
			return
		for it in songs:
			grid.add_child(_card(sdk, it.folder, it.song, ref))
	ref.load.call()
	return null

static func _card(sdk, folder: String, song: Dictionary, ref: Dictionary) -> Control:
	var ui = sdk.ui
	var badges: HBoxContainer = ui.row([ui.text("karaoke.library.lines", {n = song.lyrics.lines.size(), t = Song.timed_count(song)}, "Badge")], 6)
	if song.media.get("video"):
		badges.add_child(ui.text("karaoke.library.hasVideo", {}, "BadgeGold"))
	if song.media.get("audio") or song.media.get("wav"):
		badges.add_child(ui.text("karaoke.library.hasAudio", {}, "BadgeOk"))
	var artist: Label = ui.raw(str(song.artist) if str(song.artist) != "" else " ", "SmallMuted")
	var title: Label = ui.raw(str(song.title) if str(song.title) != "" else folder)
	title.clip_text = true
	title.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	return ui.card([ui.icon("note"), title], [artist, badges, ui.row([
		ui.button({label = "karaoke.library.open", icon = "play", name = "song_" + folder.validate_node_name(), on_click = func() -> void: sdk.nav.go("song", {song = folder})}),
		ui.button({icon = "trash", variant = "white", size = "sm", title = "karaoke.library.delete", on_click = func() -> void:
			if not await ui.confirm("karaoke.library.deleteTitle", "karaoke.library.deleteBody", {name = song.title if str(song.title) != "" else folder}):
				return
			sdk.files.remove(folder)
			ref.load.call()}),
	], 8)])

static func make_folder(sdk, title: String) -> String:
	var name: String = sdk.files.unique("", title if title != "" else sdk.t("karaoke.library.untitled"))
	sdk.files.mkdir(name)
	return name

static func create_empty(sdk) -> void:
	var ui = sdk.ui
	var f = ui.field({label = "karaoke.song.title", placeholder = "karaoke.library.untitled", name = "karaoke_new_title"})
	var ref := {}
	var go := func() -> void:
		var title: String = f.value().strip_edges()
		if title == "":
			title = sdk.t("karaoke.library.untitled")
		var folder := make_folder(sdk, title)
		Song.save_song(sdk.files, folder, Song.new_song(title))
		ref.m.close()
		sdk.nav.go("song", {song = folder, tab = "lyrics"})
	f.input.text_submitted.connect(func(_v: String) -> void: go.call())
	ref.m = ui.modal({title = "karaoke.library.new", body = [f], actions = [
		{label = "common.cancel", variant = "white"},
		{label = "common.create", name = "karaoke_create", on_click = go},
	]})

## 0.6.0 — file thả vào app: lời (lrc / srt / txt) và / hoặc video → một bài mới (lời trước, rồi tách tiếng từ video).
static func open_files(sdk, paths: Array) -> void:
	var lyr_path := ""
	var vid_path := ""
	for p in paths:
		var ext := str(p).get_extension().to_lower()
		if lyr_path == "" and ["lrc", "srt", "txt"].has(ext):
			lyr_path = str(p)
		elif vid_path == "" and ["mp4", "mkv", "webm", "mov", "avi"].has(ext):
			vid_path = str(p)
	if lyr_path == "" and vid_path != "":
		await import_video(sdk, vid_path)
		return
	if lyr_path == "":
		return
	var folder := await import_lyrics(sdk, lyr_path, vid_path == "")
	if folder == "" or vid_path == "":
		return
	var ui = sdk.ui
	var song: Variant = Song.load_song(sdk.files, folder)
	if not (song is Dictionary):
		return
	var label: Label = ui.para("karaoke.import.uploading")
	var bar = ui.progress(0.0)
	var m = ui.modal({title = "karaoke.library.importVideo", body = [label, bar, ui.para("karaoke.import.wait", {}, "SmallMuted")]})
	var e := await import_video_into(sdk, folder, song, vid_path, func(key: String, f: float) -> void:
		label.text = sdk.t(key)
		bar.set_value(f))
	m.close()
	ui.toast("karaoke.import.done" if e == "" else e, "ok" if e == "" else "error")
	sdk.nav.go("song", {song = folder, tab = "media"})

## Trả thư mục bài mới ("" nếu huỷ / lỗi). path rỗng = hỏi chọn file.
static func import_lyrics(sdk, given := "", open_after := true) -> String:
	var path := given
	if path == "":
		path = await sdk.ui.pick_file(PackedStringArray(LYRIC_FILTERS))
	if path == "":
		return ""
	var lyr := L.read_file(path)
	if lyr.lines.is_empty():
		sdk.ui.toast("karaoke.err.noLyrics", "error")
		return ""
	var title: String = lyr.title if str(lyr.title) != "" else path.get_file().get_basename()
	var folder := make_folder(sdk, title)
	var song := Song.new_song(title)
	song.artist = lyr.artist
	song.lyrics = {lines = lyr.lines, offset_ms = lyr.offset_ms}
	await sdk.files.import_file(path, folder + "/" + path.get_file().validate_filename())
	Song.save_song(sdk.files, folder, song)
	sdk.ui.toast("karaoke.library.imported", "ok")
	if open_after:
		sdk.nav.go("song", {song = folder, tab = "lyrics"})
	return folder

## Chép video vào thư mục bài → tách WAV + MP3 + video.ogv (nền). report(key, 0..1) báo tiến độ.
## Trả "" nếu xong, hoặc khoá lỗi.
static func import_video_into(sdk, folder: String, song: Dictionary, src: String, report: Callable) -> String:
	var ext := src.get_extension().to_lower()
	var source_name := "source." + (ext if ext != "" and ext.length() <= 5 and ext == ext.validate_filename() else "mp4")
	report.call("karaoke.import.uploading", 0.0)
	if not await sdk.files.import_file(src, folder + "/" + source_name, func(f: float) -> void: report.call("karaoke.import.uploading", f)):
		return "karaoke.err.save"
	song.media.source = source_name
	Song.save_song(sdk.files, folder, song)
	if not sdk.tools.has_ffmpeg():
		return "karaoke.err.noFfmpeg"
	report.call("karaoke.import.extracting", 0.0)
	var base: String = str(song.title) if str(song.title) != "" else "audio"
	var r: Dictionary = await sdk.tools.extract_audio({input = folder + "/" + source_name, out_dir = folder, base_name = base, video = true}, func(f: float) -> void: report.call("karaoke.import.extracting", f))
	if not r.ok:
		return str(r.error) if str(r.error).begins_with("karaoke.") or str(r.error).begins_with("err.") else "karaoke.err.extract"
	var res: Dictionary = r.result
	song.media.wav = str(res.wav).get_file()
	song.media.audio = str(res.mp3).get_file()
	if res.get("ogv"):
		song.media.video = str(res.ogv).get_file()
	Song.save_song(sdk.files, folder, song)
	report.call("karaoke.import.done", 1.0)
	return ""

static func import_video(sdk, given := "") -> void:
	var ui = sdk.ui
	var path := given
	if path == "":
		path = await ui.pick_file(PackedStringArray(VIDEO_FILTERS))
	if path == "":
		return
	var title := path.get_file().get_basename()
	var folder := make_folder(sdk, title)
	var song := Song.new_song(title)
	Song.save_song(sdk.files, folder, song)
	var label: Label = ui.para("karaoke.import.uploading")
	var bar = ui.progress(0.0)
	var m = ui.modal({title = "karaoke.library.importVideo", body = [label, bar, ui.para("karaoke.import.wait", {}, "SmallMuted")]})
	var e := await import_video_into(sdk, folder, song, path, func(key: String, f: float) -> void:
		label.text = sdk.t(key)
		bar.set_value(f))
	m.close()
	if e == "":
		ui.toast("karaoke.import.done", "ok")
	else:
		ui.toast(e, "error")
	sdk.nav.go("song", {song = folder, tab = "media"})
