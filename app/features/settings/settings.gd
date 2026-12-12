# Cài đặt: ngôn ngữ, âm thanh, thư mục, BandLab, tài khoản (đổi mật khẩu / PIN, khoá, đăng xuất), giới thiệu + ghi công.
extends RefCounted

const Validate := preload("res://shared/validate.gd")
const Version := preload("res://shared/version.gd")
const Update := preload("update.gd")
const Legal := preload("legal.gd")

static func register() -> void:
	Router.register("settings", func(page: Control, _p: Dictionary) -> Variant: return _render(page))

static func _date(ms: float) -> String:
	var bias: int = int(Time.get_time_zone_from_system().get("bias", 0))
	var d := Time.get_datetime_dict_from_unix_time(int(ms / 1000.0) + bias * 60)
	return "%02d/%02d/%04d" % [d.day, d.month, d.year]

static func _section(title_key: String, ic: String, children: Array) -> PanelContainer:
	var head := Ui.row([Ui.icon(ic), Ui.text(title_key, {}, "H2")])
	return Ui.panel([head] + children)

static func _render(page: Control) -> Variant:
	var st := Session.status
	page.add_child(Ui.page_head([Ui.icon("gear", 3), Ui.text("settings.title", {}, "H1")]))
	var grid := Ui.grid(340)
	page.add_child(grid)

	# ---- 0.8.0: gói của tôi (chi tiết + gia hạn ở trang "plan") ----
	var plan_box := Ui.col([], 8)
	var draw_plan := func() -> void:
		var r := await Api.request("GET", "/api/plan")
		if not is_instance_valid(plan_box):
			return
		Ui.clear(plan_box)
		if not r.ok:
			plan_box.add_child(Ui.para(r.key, {}, "Small"))
		else:
			var main := {}
			for p in r.data.get("mine", []):
				if str(p.get("id", "")) == str(r.data.get("scope", "")):
					main = p
			var now := float(r.data.get("now", 0))
			if main.is_empty():
				plan_box.add_child(Ui.para("settings.planNone", {}, "Small"))
			elif float(main.expiresAt) > now:
				var days := int(ceil((float(main.expiresAt) - now) / 86400000.0))
				plan_box.add_child(Ui.para("settings.planLeft", {days = days, date = _date(float(main.expiresAt))}, "Small"))
				if int(r.data.get("warn", 0)) > 0:
					plan_box.add_child(Ui.wrapl(Ui.text("plan.warn", {days = days}, "BadgeRed")))
			else:
				plan_box.add_child(Ui.wrapl(Ui.text("plan.expiredBadge", {}, "BadgeRed")))
				plan_box.add_child(Ui.para("plan.dataKept", {}, "Small"))
		plan_box.add_child(Ui.button({label = "settings.planOpen", icon = "star", variant = "white", size = "sm", name = "settings_plan", on_click = func() -> void: Router.go("plan")}))
	draw_plan.call()
	grid.add_child(_section("settings.planTitle", "star", [plan_box]))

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
		Ui.button({label = "settings.bandlabLogin", icon = "user", variant = "white", size = "sm", name = "loginBandlab", on_click = func() -> void:
			var r := await Studio.login_bandlab()
			Ui.toast("settings.bandlabLoginStarted" if r.ok else r.key, "info" if r.ok else "error")}),
		Ui.para("settings.bandlabLoginHint", {}, "Small"),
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

	# ---- giao diện & cửa sổ (0.6.0) ----
	grid.add_child(_display_section())

	# ---- dữ liệu & log (0.6.0) ----
	grid.add_child(_data_section())
	grid.add_child(_section("update.title", "download", [Update.box()]))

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
		Ui.button({label = "legal.title", icon = "note", variant = "white", size = "sm", name = "settings_legal", on_click = func() -> void: Legal.open()}),
		_support_button(),
	]))
	return func() -> void:
		if Hub.sources_changed.is_connected(draw_bl):
			Hub.sources_changed.disconnect(draw_bl)
		if Studio.broken_changed.is_connected(draw_bl):
			Studio.broken_changed.disconnect(draw_bl)

const SCALES := [100, 110, 125, 150, 175, 200]

static func _display_section() -> PanelContainer:
	var options: Array = []
	var cur := roundi(Desk.scale() * 100)
	var vals: Array = SCALES.duplicate()
	if not vals.has(cur):
		vals.append(cur)
		vals.sort()
	for v in vals:
		options.append({value = str(v), label = "%d%%" % v, raw = true})
	var auto_box := Ui.col([], 6)
	var children: Array = [
		Ui.select({label = "settings.scale", value = str(cur), options = options, name = "settings_scale", on_change = func(v: String) -> void:
			Desk.set_scale(float(v) / 100.0)
			Router.restart()}),
		Ui.para("settings.scaleHint", {}, "Small"),
	]
	if Desk.tray_supported():
		children.append(Ui.checkbox({label = "settings.tray", checked = Desk.close_to_tray(), on_change = func(v: bool) -> void: Prefs.set_value("close_to_tray", v)}))
		children.append(Ui.para("settings.trayHint", {}, "Small"))
	children.append(auto_box)
	children.append(Ui.flow([
		Ui.button({label = "settings.tourAgain", icon = "star", variant = "white", size = "sm", name = "settings_tour", on_click = func() -> void: Desk.request.emit("tour")}),
		Ui.button({label = "settings.shortcuts", icon = "keyboard", variant = "white", size = "sm", name = "settings_keys", on_click = func() -> void: Desk.request.emit("shortcuts")}),
	], 8))
	# chạy cùng Windows (agent ghi registry HKCU\…\Run; máy khác không hỗ trợ thì ẩn)
	var draw_auto := func() -> void:
		var r: Dictionary = await Api.get_json("/api/system/autostart")
		if not is_instance_valid(auto_box) or not bool(r.get("supported", false)):
			return
		auto_box.add_child(Ui.checkbox({label = "settings.autostart", checked = bool(r.get("enabled", false)), name = "settings_autostart", on_change = func(v: bool) -> void:
			var res := await Api.post("/api/system/autostart", {enabled = v})
			if not res.ok:
				Ui.toast(res.key, "error")}))
		auto_box.add_child(Ui.para("settings.autostartHint", {}, "Small"))
	draw_auto.call()
	return _section("settings.displayTitle", "window", children)

static func _data_section() -> PanelContainer:
	var usage := Ui.col([], 6)
	usage.name = "disk_usage"
	var ref := {}
	var draw := func() -> void:
		var d: Dictionary = await Api.get_json("/api/system/disk")
		if not is_instance_valid(usage):
			return
		Ui.clear(usage)
		if d.is_empty():
			usage.add_child(Ui.text("settings.diskError", {}, "Small"))
			return
		usage.add_child(Ui.text("settings.diskTotal", {size = String.humanize_size(int(d.get("total", 0)))}, ""))
		var items: Array = d.get("items", [])
		var top := float(maxi(1, int(items[0].bytes))) if items.size() else 1.0
		for it in items.slice(0, 6):
			var bar := Ui.progress(float(it.bytes) / top)
			bar.custom_minimum_size = Vector2(90, 14)
			var name_l := Ui.raw(str(it.name), "Small")
			name_l.clip_text = true
			name_l.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
			usage.add_child(Ui.row([Ui.grow(name_l), Ui.raw(String.humanize_size(int(it.bytes)), "Small"), bar], 8))
		for it in d.get("extra", []):
			usage.add_child(Ui.text("settings.disk." + str(it.name), {size = String.humanize_size(int(it.bytes))}, "SmallMuted"))
		var clean := int(d.get("cleanable", 0))
		usage.add_child(Ui.wrapl(Ui.text("settings.cleanable", {size = String.humanize_size(clean)}, "BadgeOk" if clean == 0 else "Badge")))
		if bool(d.get("browserBusy", false)):
			usage.add_child(Ui.para("settings.browserBusy", {}, "SmallMuted"))
	ref.draw = draw
	draw.call()
	return _section("settings.dataTitle", "disk", [
		usage,
		Ui.flow([
			Ui.button({label = "settings.cleanup", icon = "trash", variant = "white", size = "sm", name = "settings_cleanup", on_click = func() -> void:
				var r := await Api.post("/api/system/cleanup", {})
				if r.ok:
					Ui.toast("settings.cleaned", "ok", {n = int(r.data.get("removed", 0)), size = String.humanize_size(int(r.data.get("bytes", 0)))})
				else:
					Ui.toast(r.key, "error")
				ref.draw.call()}),
			Ui.button({label = "settings.openLogs", icon = "list", variant = "white", size = "sm", name = "settings_logs", on_click = func() -> void: Api.post("/api/system/open-logs", {})}),
		], 8),
		Ui.para("settings.logsHint", {}, "Small"),
		Ui.flow([
			Ui.button({label = "settings.export", icon = "download", variant = "white", size = "sm", name = "settings_export", on_click = _export}),
			Ui.button({label = "settings.import", icon = "upload", variant = "white", size = "sm", name = "settings_import", on_click = _import}),
		], 8),
		Ui.para("settings.exportHint", {}, "Small"),
	])

## Phần cài đặt của app được chép sang máy khác (không có vị trí cửa sổ — mỗi máy một kiểu màn hình).
static func _portable_sections() -> Array:
	return Array(Prefs.sections()).filter(func(s: String) -> bool: return s != "window")

static func _export() -> void:
	var path := await Ui.save_file("kamiaio-settings.json", PackedStringArray(["*.json ; JSON"]))
	if path == "":
		return
	var data: Dictionary = await Api.get_json("/api/system/export")
	if data.is_empty():
		Ui.toast("settings.err.export", "error")
		return
	data.app = Prefs.export_sections(_portable_sections())
	var f := FileAccess.open(path, FileAccess.WRITE)
	if f == null:
		Ui.toast("settings.err.export", "error")
		return
	f.store_string(JSON.stringify(data, "  "))
	f.close()
	Ui.toast("settings.exported", "ok", {name = path.get_file()})

static func _import() -> void:
	var path := await Ui.pick_file(PackedStringArray(["*.json ; JSON"]))
	if path == "":
		return
	var j := JSON.new()
	if j.parse(FileAccess.get_file_as_string(path)) != OK or not (j.data is Dictionary) or j.data.get("kind") != "kamiaio-settings":
		Ui.toast("settings.err.importKind", "error")
		return
	var r := await Api.post("/api/system/import", {kind = j.data.kind, agent = j.data.get("agent", {})})
	if not r.ok:
		Ui.toast(r.key, "error")
		return
	var app: Variant = j.data.get("app", {})
	var allowed: Array = []
	if app is Dictionary:
		for sec in app:
			if str(sec) != "window":
				allowed.append(str(sec))
	var n := Prefs.import_sections(app if app is Dictionary else {}, allowed) + (r.data.get("applied", []) as Array).size()
	Desk.set_scale(float(Prefs.get_value("ui_scale", 1.0)), false)
	Sfx.set_volume(float(Prefs.get_value("sfx_volume", Sfx.volume())))
	await Session.refresh()
	await Session.load_lang(str(Session.status.get("lang", I18n.code)))
	Ui.toast("settings.imported", "ok", {n = n})
	Router.restart()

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


## Nút "Liên hệ hỗ trợ": mở trang /support của máy chủ (chỉ https) trong trình duyệt mặc định.
static func _support_button() -> Control:
	var url := str(Session.app_config().get("supportUrl", ""))
	if not url.begins_with("https://"):
		return Control.new()
	return Ui.button({label = "settings.support", icon = "globe", variant = "white", size = "sm", name = "settings_support",
		on_click = func() -> void: OS.shell_open(url)})
