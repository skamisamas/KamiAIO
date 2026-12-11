# Cài đặt: ngôn ngữ, âm thanh, thư mục, BandLab, tài khoản (đổi mật khẩu / PIN, khoá, đăng xuất), giới thiệu + ghi công.
extends RefCounted

const Validate := preload("res://shared/validate.gd")
const Version := preload("res://shared/version.gd")

static func register() -> void:
	Router.register("settings", func(page: Control, _p: Dictionary) -> Variant: return _render(page))

static func _section(title_key: String, ic: String, children: Array) -> PanelContainer:
	var head := Ui.row([Ui.icon(ic), Ui.text(title_key, {}, "H2")])
	return Ui.panel([head] + children)

static func _render(page: Control) -> Variant:
	var st := Session.status
	page.add_child(Ui.page_head([Ui.icon("gear", 3), Ui.text("settings.title", {}, "H1")]))
	var grid := Ui.grid(340)
	page.add_child(grid)

	# ---- ngôn ngữ ----
	var lang_box := Ui.col([])
	var draw_lang := func() -> void:
		var langs: Dictionary = await Api.get_json("/api/lang")
		if not is_instance_valid(lang_box):
			return
		Ui.clear(lang_box)
		var options: Array = []
		for l in langs.get("list", []):
			options.append({value = l.code, label = "%s (%s)" % [l.name, l.code], raw = true})
		lang_box.add_child(Ui.select({label = "settings.language", value = I18n.code, options = options, on_change = func(v: String) -> void:
			await Api.post("/api/settings", {lang = v})
			await Session.load_lang(v)
			Ui.toast("settings.saved", "ok")
			Router.restart()}))
		lang_box.add_child(Ui.para("settings.languageHint", {}, "Small"))
		lang_box.add_child(Ui.flow([
			Ui.button({label = "settings.reloadLang", icon = "sync", variant = "white", size = "sm", on_click = func() -> void:
				await Session.load_lang(I18n.code)
				Ui.toast("settings.reloaded", "ok")
				Router.restart()}),
			Ui.button({label = "settings.openFolder", icon = "folder", variant = "white", size = "sm", on_click = func() -> void: Api.post("/api/open-config", {})}),
		], 8))
	draw_lang.call()
	grid.add_child(_section("settings.languageTitle", "globe", [lang_box]))

	# ---- âm thanh ----
	grid.add_child(_section("settings.soundTitle", "volume", [
		Ui.slider({label = "settings.sfxVolume", min = 0, max = 100, step = 5, value = roundi(Sfx.volume() * 100), format = func(v: float) -> String: return "%d%%" % int(v),
			on_input = func(v: float) -> void: Sfx.set_volume(v / 100.0)}),
		Ui.button({label = "settings.testSound", icon = "volume", variant = "white", size = "sm", on_click = func() -> void: Sfx.play("success")}),
	]))

	# ---- BandLab ----
	var bl_dot := Ui.dot(false)
	var bl_text := Ui.raw("", "Small")
	var bl_broken := Ui.wrapl(Ui.text("studio.broken", {}, "BadgeRed"))
	var draw_bl := func(_l: Array = []) -> void:
		if not is_instance_valid(bl_text):
			return
		var on := Hub.connector_names().has("bandlab")
		Ui.set_dot(bl_dot, on)
		bl_text.text = I18n.t("settings.bandlabOn" if on else "settings.bandlabOff")
		bl_broken.visible = not Studio.broken.is_empty()
	Hub.sources_changed.connect(draw_bl)
	Studio.broken_changed.connect(draw_bl)
	draw_bl.call()
	grid.add_child(_section("settings.bandlabTitle", "plug", [
		Ui.row([bl_dot, Ui.wrapl(bl_text)], 8),
		bl_broken,
		Ui.button({label = "settings.bandlabOpen", icon = "plug", variant = "white", size = "sm", name = "openBandlab", on_click = func() -> void:
			var r := await Studio.open_bandlab()
			if not r.ok:
				Ui.toast(r.key, "error")}),
		Ui.checkbox({label = "settings.bandlabApp", checked = Studio.app_mode(), on_change = func(v: bool) -> void: Studio.set_option("bandlab_app", v)}),
		Ui.para("settings.bandlabAppHint", {}, "Small"),
		Ui.checkbox({label = "settings.dockOn", checked = Studio.dock_on(), on_change = func(v: bool) -> void: Studio.set_option("dock_on", v)}),
		Ui.para("settings.dockHint", {}, "Small"),
		Ui.checkbox({label = "studio.auto", checked = Studio.auto_layout(), on_change = func(v: bool) -> void: Studio.set_option("layout_auto", v)}),
		Ui.guide("settings.bandlabGuide"),
	]))

	# ---- file ----
	grid.add_child(_section("settings.filesTitle", "folder", [
		Ui.para("settings.dataDir", {}, "Small"),
		Ui.selectable(str(st.get("dataDir", ""))),
		Ui.para("settings.configHint", {}, "Small"),
		Ui.button({label = "settings.openFolder", icon = "folder", variant = "white", size = "sm", on_click = func() -> void: Api.post("/api/open-config", {})}),
		Ui.row([Ui.text("settings.ffmpeg", {}, "Small"), Ui.raw(":", "Small"), Ui.text("common.yes" if st.get("ffmpeg", false) else "common.no", {}, "Small")], 4),
	]))

	# ---- tài khoản ----
	var u: Dictionary = st.get("user", {}) if st.get("user") is Dictionary else {}
	grid.add_child(_section("settings.accountTitle", "user", [
		Ui.flow([Ui.raw(str(u.get("username", ""))), Ui.raw(str(u.get("email", "")), "SmallMuted")], 8),
		Ui.flow([
			Ui.button({label = "settings.changePassword", variant = "white", size = "sm", on_click = _change_password}),
			Ui.button({label = "settings.changePin", variant = "white", size = "sm", on_click = _change_pin}),
		], 8),
		Ui.flow([
			Ui.button({label = "shell.lock", icon = "lock", variant = "white", size = "sm", on_click = func() -> void:
				await Api.post("/api/auth/lock", {})
				await Session.refresh()}),
			Ui.button({label = "auth.signOut", icon = "logout", variant = "red", size = "sm", on_click = func() -> void:
				await Api.post("/api/auth/logout", {})
				await Session.refresh()}),
		], 8),
	]))

	# ---- giới thiệu ----
	grid.add_child(_section("settings.aboutTitle", "star", [
		Ui.raw("KamiAIO %s \"%s\"" % [Version.VERSION, Version.VERSION_NAME]),
		Ui.row([Ui.text("settings.host", {}, "Small"), Ui.raw(": " + str(st.get("hostUrl", "")), "Small")], 4),
		Ui.para("settings.credits", {}, "Small"),
		Ui.wrapl(Ui.raw("BoldPixels by YukiPixels — CC BY-SA 4.0 — yukipixels.itch.io/boldpixels", "Small")),
		Ui.wrapl(Ui.raw("Godot Engine — MIT — godotengine.org/license", "Small")),
	]))
	return func() -> void:
		if Hub.sources_changed.is_connected(draw_bl):
			Hub.sources_changed.disconnect(draw_bl)
		if Studio.broken_changed.is_connected(draw_bl):
			Studio.broken_changed.disconnect(draw_bl)

static func _change_password() -> void:
	var old := Ui.field({label = "settings.oldPassword", secret = true})
	var np := Ui.field({label = "settings.newPassword", secret = true, placeholder = "auth.passwordPh"})
	var ref := {}
	ref.m = Ui.modal({title = "settings.changePassword", body = [old, np], actions = [
		{label = "common.cancel", variant = "white"},
		{label = "common.save", on_click = func() -> void:
			var e := Validate.check_password(np.value())
			np.set_error(e if e != "" else null)
			if e != "":
				return
			var r := await Api.post("/api/auth/change-password", {oldPassword = old.value(), newPassword = np.value()})
			if r.ok:
				ref.m.close()
				Ui.toast("settings.saved", "ok")
			else:
				old.set_error(r.key)},
	]})

static func _change_pin() -> void:
	var pw := Ui.field({label = "auth.password", secret = true})
	var np := Ui.field({label = "auth.newPin", secret = true, numeric = true, max_length = 6})
	var ref := {}
	ref.m = Ui.modal({title = "settings.changePin", body = [pw, np, Ui.para("auth.pinHint", {}, "Small")], actions = [
		{label = "common.cancel", variant = "white"},
		{label = "common.save", on_click = func() -> void:
			var e := Validate.check_pin(np.value())
			np.set_error(e if e != "" else null)
			if e != "":
				return
			var r := await Api.post("/api/auth/change-pin", {password = pw.value(), newPin = np.value()})
			if r.ok:
				ref.m.close()
				Ui.toast("auth.pinChanged", "ok")
			else:
				pw.set_error(r.key)},
	]})
