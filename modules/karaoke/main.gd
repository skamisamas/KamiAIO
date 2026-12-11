# Module Karaoke — điểm vào. Chỉ dùng sdk (KamiSDK) + các lớp của Godot; không dùng đường dẫn hay autoload của app.
extends RefCounted

const Library := preload("library.gd")
const Editor := preload("editor.gd")
const Dock := preload("dock.gd")

var sdk

func activate(s) -> Dictionary:
	sdk = s
	Dock.push_files(sdk)
	return {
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
