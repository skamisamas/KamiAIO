# E2E "Studio Link": mở BandLab (trình duyệt thật, Studio giả lập) từ app → xếp mọi bố cục (cửa sổ thật, openbox) →
# chụp cả màn hình → thanh nổi → phím tắt → khung gọn khi hẹp. Chạy qua tests/e2e/studio.ts.
extends "driver.gd"

const Layout := preload("res://shared/layout.gd")

func _ready() -> void:
	setup()
	await run()
	finish()

func run() -> void:
	await wait_text("Data folder")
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
	check(find("layout_menu") != null, "Layout button in the top bar")

	# ---- mở BandLab từ app (cửa sổ dạng app) ----
	Prefs.set_value("layout", "free")
	await click("bandlab")
	var t0 := Time.get_ticks_msec()
	while not Studio.connected() and Time.get_ticks_msec() - t0 < 120000:
		await wait(0.5)
	check(Studio.connected(), "BandLab opened from the app and connected")

	# ---- bài karaoke đang phát (đưa câu lên Dock) ----
	Router.go("karaoke/song", {song = "Demo Song"})
	await wait_for("karaoke_play")
	await click("karaoke_play")
	await wait(1.0)
	check(str(Studio.dock.line) != "", "karaoke line goes to the Dock (%s)" % Studio.dock.line)
	check((Studio.dock.files as Array).size() >= 1 and str(Studio.dock.files[0].name) == "Demo Song.wav", "song WAV offered in the Dock")

	# ---- menu bố cục ----
	await click("layout_menu")
	await wait_for("layout_bandlab_left")
	await shot("21-layout-menu")
	await click("layout_bandlab_left")
	await wait(2.0)
	await _check_layout("bandlab_left")
	await shot_screen("22-layout-bandlab-left")
	await shot("23-compact-app")
	await click("layout_menu")
	await wait_for("layout_float")
	await shot("23b-compact-layout-menu")
	(find("modal").find_child("close", true, false) as Button).pressed.emit()
	await wait(0.4)
	Router.go("settings")
	await wait(0.8)
	await shot("24-compact-settings")
	Router.go("karaoke/song", {song = "Demo Song"})
	await wait(0.8)

	for kind in ["bandlab_right", "bandlab_top"]:
		await Studio.apply(kind)
		await wait(2.0)
		await _check_layout(kind)
		await shot_screen("25-layout-" + kind.replace("_", "-"))

	# ---- BandLab toàn màn + thanh nổi ----
	var r: Dictionary = await Studio.apply("float")
	await wait(2.0)
	var bar := get_tree().root.find_child("StudioBar", true, false) as Window
	check(bar != null and bar.visible and bar.always_on_top, "floating bar shown and always on top")
	var bl: Dictionary = await Api.get_json("/api/bandlab/layout")
	check(str(bl.get("bounds", {}).get("windowState", "")) == "maximized", "BandLab maximized behind the bar (%s)" % bl.get("bounds", {}).get("windowState", ""))
	if bar:
		check(bar.position == r.result.bar.position and bar.size == r.result.bar.size, "bar placed bottom centre (%s)" % [Rect2i(bar.position, bar.size)])
		await wait(1.0)
		await shot_window(bar, "26-floating-bar")
	await shot_screen("27-layout-float")
	# Send từ thanh nổi (trang BandLab tự kiểm số track tăng mới báo ok)
	if bar:
		var send := bar.find_child("bar_send", true, false) as Button
		check(send != null and not send.disabled, "Send on the bar is ready")
		var want := I18n.t("dock.sentToast", {name = "Demo Song.wav"})
		var sent := false
		if send:
			send.pressed.emit()
			var t1 := Time.get_ticks_msec()
			while Time.get_ticks_msec() - t1 < 90000 and not sent:
				await wait(0.3)
				sent = _has_text(bar, want)
		check(sent, "Send on the floating bar adds the song to BandLab")
		await shot_window(bar, "26b-floating-bar-sent")

	# ---- về chia màn từ thanh nổi ----
	if bar:
		(bar.find_child("bar_restore", true, false) as Button).pressed.emit()
		await wait(2.0)
	check(Studio.layout == "bandlab_top", "restore from the bar goes back to the last split layout (%s)" % Studio.layout)
	check(get_tree().root.find_child("StudioBar", true, false) == null, "bar closes when leaving full screen")

	# ---- hai màn hình (chỉ có một → chia cạnh nhau) ----
	r = await Studio.apply("two_screens")
	check(r.fallback == "bandlab_left", "two screens falls back to side by side on one screen")
	await wait(1.5)
	await shot_screen("28-layout-two-screens-fallback")

	# ---- phím tắt Ctrl+Alt+3 ----
	var k := InputEventKey.new()
	k.keycode = KEY_3
	k.ctrl_pressed = true
	k.alt_pressed = true
	k.pressed = true
	Input.parse_input_event(k)
	await wait(2.0)
	check(Studio.layout == "bandlab_top", "Ctrl+Alt+3 picks BandLab top / KamiAIO bottom (%s)" % Studio.layout)
	await Studio.apply("free")
	check(Prefs.get_value("layout") == "free", "last layout remembered")

## app và BandLab đúng chỗ bố cục tính ra (cho phép lệch vài px do viền cửa sổ)
func _check_layout(kind: String) -> void:
	var r: Dictionary = Studio.last_result
	var w := get_window()
	var outer := Rect2i(DisplayServer.window_get_position_with_decorations(), DisplayServer.window_get_size_with_decorations())
	var want: Rect2i = r.app
	check(_near(outer, want, 12), "%s: app at %s (want %s)" % [kind, outer, want])
	var bl: Dictionary = await Api.get_json("/api/bandlab/layout")
	var b: Dictionary = bl.get("bounds", {})
	var got := Rect2i(int(b.get("left", -1)), int(b.get("top", -1)), int(b.get("width", 0)), int(b.get("height", 0)))
	check(_near(got, r.bandlab, 12), "%s: BandLab at %s (want %s)" % [kind, got, r.bandlab])
	check(w.mode == Window.MODE_WINDOWED, "%s: app window normal" % kind)

func _near(a: Rect2i, b: Rect2i, tol: int) -> bool:
	return absi(a.position.x - b.position.x) <= tol and absi(a.position.y - b.position.y) <= tol and absi(a.size.x - b.size.x) <= tol and absi(a.size.y - b.size.y) <= tol
