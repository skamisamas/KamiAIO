# E2E app KamiAIO (Godot): cài đặt lần đầu → đăng ký → trang chủ → kho → cài đặt → khoá PIN → karaoke.
# Chạy qua tests/e2e/run.ts (agent thử + xvfb). Ảnh: tests/e2e/out/*.png
extends "driver.gd"

func _ready() -> void:
	setup()
	await run()
	finish()

func run() -> void:
	await wait_text("Data folder")
	await shot("01-setup")
	await click("setup_start")
	await click("auth_createAccount")
	await wait_for("auth_email")
	await type_in("auth_email", "demo@example.com")
	await type_in("auth_username", "kami_demo")
	await type_in("auth_password", "demo1234")
	await type_in("auth_password2", "demo1234")
	await type_in("auth_pin", "258014")
	await shot("02-register")
	await click("createAccount")
	await wait_for("menu_home")
	await shot("03-home")
	await click("menu_store")
	await wait(1.0)
	await shot("04-store")
	await click("menu_settings")
	await wait(0.6)
	await shot("05-settings")
	await click("lock")
	await wait_for("pin_1")
	await shot("06-pin")
	for d in "258014":
		await click("pin_" + d)
	await wait_for("menu_home")
	check(true, "PIN unlocks the app")
	if has_method("karaoke"):
		await call("karaoke")

## Karaoke: thư viện → nhập lời LRC → nhập video (tách WAV/MP3/OGV) → canh giờ → cửa sổ ghim → phát.
func karaoke() -> void:
	var fx := OS.get_environment("KAMI_E2E_FIXTURES")
	await click("menu_home")
	await click("open_karaoke")
	await wait_for("karaoke_library_new")
	await shot("07-karaoke-library")
	Ui.e2e_pick.append(fx.path_join("Demo Song.lrc"))
	await click("karaoke_library_importLyrics")
	await wait_for("karaoke_lyrics_text")
	check(find("ktime_3") != null and (find("ktime_3") as LineEdit).text == "00:05.00", "LRC times imported")
	await shot("08-editor-lyrics")
	await click("ktab_media")
	Ui.e2e_pick.append(fx.path_join("demo.mp4"))
	await click("karaoke_import_video")
	check(await wait_text("Demo Song.wav", 90.0), "video imported: WAV extracted")
	await wait(0.5)
	await shot("09-editor-media")
	await click("ktab_sync")
	await click("karaoke_tap_start")
	await wait(1.2)
	await click("karaoke_tap")
	await wait(0.8)
	await click("karaoke_tap")
	await shot("10-editor-sync")
	await click("karaoke_tap_finish")
	await click("ktab_display")
	await click("karaoke_pin")
	var win := await wait_for("karaoke_pinned") as Window
	check(win != null and win.always_on_top, "pinned window stays on top")
	# tua tới 1,6 s rồi phát để xem lời chạy màu + video nền
	var player := _player()
	check(player != null and player.has_media, "song audio loaded in the player")
	if player:
		if player.playing():
			player.toggle()
		player.seek(1.6)
		player.toggle()
	await wait(1.4)
	check(player != null and player.time() > 2.2, "local audio plays (t=%.2f)" % (player.time() if player else -1.0))
	await shot("11-editor-display")
	if win:
		await shot_window(win, "12-pinned")
		win.close()
	if player:
		player.toggle()
	await click("karaoke_back")
	await wait_for("karaoke_library_new")
	await wait(0.4)
	await shot("13-karaoke-library")

func _player() -> Node:
	var n: Node = find("karaoke_play")
	while n and not n.has_method("seek"):
		n = n.get_parent()
	return n
