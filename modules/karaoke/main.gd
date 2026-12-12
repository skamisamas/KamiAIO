# Module Karaoke — điểm vào. Chỉ dùng sdk (KamiSDK) + các lớp của Godot; không dùng đường dẫn hay autoload của app.
extends RefCounted

const Library := preload("library.gd")
const Editor := preload("editor.gd")
const Dock := preload("dock.gd")
const Song := preload("song.gd")
const L := preload("lyrics.gd")

var sdk

func activate(s) -> Dictionary:
	sdk = s
	Dock.push_files(sdk)
	var routes := {
		home = func(page: Control, _p: Dictionary) -> Variant: return Library.render(sdk, page),
		song = func(page: Control, p: Dictionary) -> Variant:
			page.add_child(Editor.new().setup(sdk, p))
			return null,
		guide = func(page: Control, _p: Dictionary) -> Variant:
			page.add_child(sdk.ui.page_head([
				sdk.ui.button({icon = "arrow", variant = "white", size = "sm", title = "common.back", flip = true, on_click = func() -> void: sdk.nav.go("home")}),
				sdk.ui.icon("book", 3),
				sdk.ui.text("karaoke.guide.title", {}, "H1"),
			]))
			page.add_child(sdk.ui.panel([sdk.ui.guide("karaoke.guide.body")], "note"))
			return null,
	}
	# lời gửi từ module khác (Lyrics Pad): tạo bài mới chưa canh giờ rồi mở tab Lời
	routes["@inbox"] = func(_from: String, kind: String, data: Dictionary) -> Dictionary:
		if kind != "lyrics":
			return {ok = false, error = "err.notFound"}
		var lyr := L.from_plain(str(data.get("text", "")))
		if lyr.lines.is_empty():
			return {ok = false, error = "karaoke.err.noLyrics"}
		var title := str(data.get("title", "")).strip_edges().left(120)
		var folder := Library.make_folder(sdk, title)
		var song := Song.new_song(title if title != "" else folder)
		song.lyrics = {lines = lyr.lines, offset_ms = 0}
		Song.save_song(sdk.files, folder, song)
		sdk.nav.go("song", {song = folder, tab = "lyrics"})
		return {ok = true}
	# 0.6.0: file thả vào app (lời và / hoặc video)
	routes["@open"] = func(paths: Array) -> Variant:
		await Library.open_files(sdk, paths)
		return null
	return routes
