# E2E "Comfort" (0.6.0): tour lần đầu, Ctrl+K, phím tắt, phóng to, thả file → chọn module, bản thứ hai chuyển file sang,
# Cài đặt (giao diện, dung lượng, dọn tạm, xuất / nhập), Karaoke hoàn tác + sao lưu, cửa sổ 1/3 không tràn ngang.
# Chạy qua tests/e2e/comfort.ts. Ảnh: tests/e2e/out/5*.png, 6*.png
extends "driver.gd"

var fx := ""
var home := ""
var lang := "en"

func _ready() -> void:
	setup()
	fx = OS.get_environment("KAMI_E2E_FIXTURES")
	home = OS.get_environment("KAMI_E2E_HOME")
	lang = OS.get_environment("KAMI_E2E_LANG") if OS.get_environment("KAMI_E2E_LANG") != "" else "en"
	await run()
	finish()

func key(code: Key, ctrl := false, shift := false) -> void:
	var e := InputEventKey.new()
	e.keycode = code
	e.pressed = true
	e.ctrl_pressed = ctrl
	e.shift_pressed = shift
	Input.parse_input_event(e)
	await frames(4)

func p(n: String) -> String:
	return "%s%s" % [n, "-vi" if lang == "vi" else ""]

func run() -> void:
	await wait_for("setup_start")
	if lang == "vi":
		# máy đặt tiếng Việt → màn cài đặt lần đầu tự chọn tiếng Việt
		check(await wait_text("Thư mục", 10.0), "setup picks the OS language (vi)")
		await shot("50-setup-vi")
	await click("setup_start")
	await click("auth_createAccount")
	await wait_for("auth_email")
	await type_in("auth_email", "demo@example.com")
	await type_in("auth_username", "kami_demo")
	await type_in("auth_password", "demo1234")
	await type_in("auth_password2", "demo1234")
	await type_in("auth_pin", "258014")
	await click("createAccount")
	await wait_for("menu_home")
	# ---- tour lần đầu ----
	var tour := await wait_for("tour", 10.0)
	check(tour != null, "first-run tour starts")
	await wait(0.6)
	await shot(p("51-tour-welcome"))
	await click("tour_next")
	await wait(0.5)
	await shot(p("52-tour-menu"))
	for i in 3:
		await click("tour_next")
	await wait(0.5)
	await shot(p("53-tour-store"))
	await click("tour_next")
	await click("tour_next")
	await frames(4)
	check(find("tour") == null, "tour closes")
	check(bool(Prefs.get_value("tour_done", false)), "tour remembered")
	if lang == "vi":
		await vi_pages()
		return
	await palette()
	await shortcuts_help()
	await drop()
	await settings()
	await karaoke()
	await zoom()
	await compact()
	await second_instance()

func palette() -> void:
	await key(KEY_K, true)
	var pal := await wait_for("palette", 5.0)
	check(pal != null, "Ctrl+K opens the palette")
	await type_in("palette_input", "aud")
	await wait(0.3)
	await shot("54-palette")
	var first := find("palette_item_0") as Button
	check(first != null and first.text == "Audio Tools", "palette finds Audio Tools")
	await click("palette_item_0")
	await frames(4)
	check(Router.route == "audio-tools/home", "palette opens the page")
	await key(KEY_K, true)
	await type_in("palette_input", "set")
	var it := find("palette_item_0") as Button
	check(it != null and it.text == "Settings", "palette ranks Settings first")
	await key(KEY_ESCAPE)
	await frames(4)
	check(find("palette") == null, "Esc closes the palette")
	await key(KEY_3, true)
	check(Router.route.begins_with(str(main.call("palette_items")[2].extra).split(" ")[0]), "Ctrl+3 opens menu item 3")
	await key(KEY_COMMA, true)
	check(Router.route == "settings", "Ctrl+, opens Settings")

func shortcuts_help() -> void:
	await key(KEY_F1)
	check(await wait_text("Keyboard shortcuts", 5.0), "F1 shows shortcuts")
	await shot("55-shortcuts")
	await click("close")

func drop() -> void:
	Router.go("home")
	await frames(4)
	get_window().files_dropped.emit(PackedStringArray([fx.path_join("mix.wav"), fx.path_join("loop.wav")]))
	var m := await wait_for("drop_modal", 5.0)
	check(m != null, "dropping files asks which tool")
	check(find("drop_audio-tools") != null and find("drop_sample-library") != null and find("drop_lyrics-pad") == null, "only tools that open wav are offered")
	await shot("56-drop")
	await click("drop_audio-tools")
	check(await wait_text("Added 2 files", 10.0), "audio tools added the dropped files")
	check(Router.route == "audio-tools/home", "drop opens the tool")
	get_window().files_dropped.emit(PackedStringArray([fx.path_join("notes.xyz")]))
	check(await wait_text("No tool can open", 5.0), "unknown file type explained")

func settings() -> void:
	Router.go("settings")
	check(await wait_text("Your files use", 10.0), "disk usage shown")
	check(await wait_text("Temporary files", 5.0), "temp size shown")
	await wait(0.5)
	var scroll := find("content").get_child(0) as ScrollContainer
	var target := find("disk_usage") as Control
	if scroll and target:
		scroll.ensure_control_visible(target)
	await shot("57-settings-display-data")
	DirAccess.make_dir_recursive_absolute(home.path_join("Audio Tools/tmp"))
	FileAccess.open(home.path_join("Audio Tools/tmp/x.wav"), FileAccess.WRITE).store_buffer(PackedByteArray([1, 2, 3]))
	await click("settings_cleanup")
	check(await wait_text("freed", 10.0), "temp files cleaned")
	check(not DirAccess.dir_exists_absolute(home.path_join("Audio Tools/tmp")), "tmp folder removed")
	# xuất rồi nhập lại cài đặt
	var file := home.path_join("my-settings.json")
	Prefs.set_value("sfx_volume", 0.35)
	Ui.e2e_pick.append(file)
	await click("settings_export")
	check(await wait_text("Settings saved", 5.0), "settings exported")
	var txt := FileAccess.get_file_as_string(file)
	check(txt.contains("kamiaio-settings") and not txt.contains("demo1234") and not txt.contains("258014") and not txt.contains("token"), "export has no secrets")
	check(not txt.contains("\"window\""), "export has no window position")
	Prefs.set_value("sfx_volume", 0.9)
	Ui.e2e_pick.append(file)
	await click("settings_import")
	check(await wait_text("imported", 5.0), "settings imported")
	check(absf(float(Prefs.get_value("sfx_volume", 0)) - 0.35) < 0.01, "imported value applied")
	var bad := home.path_join("bad.json")
	FileAccess.open(bad, FileAccess.WRITE).store_string("{\"hello\": 1}")
	Ui.e2e_pick.append(bad)
	await click("settings_import")
	check(await wait_text("not a KamiAIO settings file", 5.0), "wrong file refused")

func karaoke() -> void:
	Router.go("karaoke/song", {song = "Demo Song"})
	var title := await wait_for("karaoke_song_title") as LineEdit
	check(title != null, "song title field")
	check((find("karaoke_undo") as Button).disabled, "nothing to undo at first")
	await type_in("karaoke_song_title", "Demo Song v2")
	await wait(1.0)
	await click("karaoke_undo")
	await wait(0.5)
	var t2 := await wait_for("karaoke_song_title") as LineEdit
	check(t2 != null and t2.text == "Demo Song", "undo restores the title")
	await key(KEY_Y, true)
	await wait(0.5)
	t2 = await wait_for("karaoke_song_title") as LineEdit
	check(t2 != null and t2.text == "Demo Song v2", "Ctrl+Y redoes")
	var backups := home.path_join("Karaoke/Demo Song/Backups")
	check(DirAccess.dir_exists_absolute(backups) and DirAccess.get_files_at(backups).size() >= 1, "backup written when the song opens")
	await click("karaoke_backups")
	await wait_for("backup_0")
	await shot("58-karaoke-backups")
	await click("backup_0")
	await wait(0.6)
	t2 = await wait_for("karaoke_song_title") as LineEdit
	check(t2 != null and t2.text == "Demo Song", "backup restored")
	await shot("59-karaoke-undo")

func zoom() -> void:
	Router.go("home")
	await key(KEY_EQUAL, true)
	await key(KEY_EQUAL, true)
	await key(KEY_EQUAL, true)
	await key(KEY_EQUAL, true)
	await key(KEY_EQUAL, true)
	await wait(0.5)
	check(absf(Desk.scale() - 1.5) < 0.01, "Ctrl+= zooms to 150%")
	check(absf(float(Prefs.get_value("ui_scale", 1.0)) - 1.5) < 0.01, "zoom remembered")
	await shot("60-zoom-150")
	await key(KEY_0, true)
	check(absf(Desk.scale() - 1.0) < 0.01, "Ctrl+0 resets")

## Cửa sổ 1/3 màn hình (455 px): không trang nào tràn ngang.
func compact() -> void:
	get_window().size = Vector2i(455, 800)
	await wait(0.8)
	var pages := [["home", "61-compact-home"], ["settings", "62-compact-settings"], ["store", ""], ["karaoke/home", ""],
		["karaoke/song", "63-compact-karaoke-song"], ["audio-tools/home", "64-compact-audio-tools"], ["tempo-key/home", ""], ["sample-library/home", ""],
		["lyrics-pad/home", ""], ["project-notes/home", ""], ["reference-ab/home", ""]]
	for pg in pages:
		Router.go(pg[0], {song = "Demo Song"})
		await wait(0.7)
		check_no_h_overflow(pg[0] + " @455")
		if pg[0] == "karaoke/song":
			for t in ["sync", "media", "display"]:
				await click("ktab_" + t)
				await wait(0.4)
				check_no_h_overflow("karaoke/song " + t + " @455")
			await click("ktab_lyrics")
		if pg[1] != "":
			await shot(pg[1])
	get_window().size = Vector2i(1366, 800)
	await wait(0.5)

## Mở KamiAIO lần nữa với một file: bản đang chạy nhận file, bản mới tự thoát (comfort.ts chạy bản thứ hai).
func second_instance() -> void:
	Router.go("home")
	FileAccess.open(home.path_join("second-ready.txt"), FileAccess.WRITE).store_string("go")
	var m := await wait_for("drop_modal", 40.0)
	check(m != null, "second launch hands the file to the running app")
	if m:
		await shot("65-second-instance")
		await click("drop_lyrics-pad")
		await wait(0.8)
		check(Router.route == "lyrics-pad/pad", "lyrics file opened in Lyrics Pad")
		check(await wait_text("Sing along with Kami", 5.0), "timestamps removed from the lyrics")

## Lượt tiếng Việt: ảnh các trang chính để soát chữ tràn.
func vi_pages() -> void:
	for pg in [["home", "66-home-vi"], ["settings", "67-settings-vi"], ["karaoke/home", "68-karaoke-vi"], ["audio-tools/home", "69-audio-tools-vi"], ["store", "70-store-vi"]]:
		Router.go(pg[0])
		await wait(0.8)
		await shot(pg[1])
	await key(KEY_K, true)
	await type_in("palette_input", "cai dat")
	await wait(0.3)
	var it := find("palette_item_0") as Button
	check(it != null and it.text == "Cài đặt", "accentless search finds Cài đặt")
	await shot("71-palette-vi")
	await key(KEY_ESCAPE)
	get_window().size = Vector2i(455, 800)
	await wait(0.8)
	for pg in [["home", "72-compact-home-vi"], ["settings", "73-compact-settings-vi"]]:
		Router.go(pg[0])
		await wait(0.7)
		check_no_h_overflow(pg[0] + " @455 vi")
		await shot(pg[1])
	get_window().size = Vector2i(1366, 800)
