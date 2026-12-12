# Tự cập nhật (0.7.0): hỏi agent có bản mới không, tải (agent kiểm sha256), và chỉ cài khi người dùng bấm xác nhận.
# Agent chạy bộ cài "/S /RELAUNCH" rồi app thoát; bộ cài đè bản cũ và mở lại KamiAIO.
extends RefCounted

const Version := preload("res://shared/version.gd")

## Kết quả lần hỏi gần nhất: {current, latest: {version, notes, size} | null, newer, downloaded, canInstall}
static var info := {}
static var busy := false

static func check() -> Dictionary:
	var r := await Api.request("GET", "/api/update", null, 20.0)
	info = r.data if r.ok and r.data is Dictionary else {}
	return r

static func newer() -> bool:
	return bool(info.get("newer", false)) and info.get("latest") is Dictionary

static func latest_version() -> String:
	return str((info.get("latest", {}) as Dictionary).get("version", "")) if info.get("latest") is Dictionary else ""

## Hộp trong Cài đặt → Cập nhật.
static func box() -> VBoxContainer:
	var b := Ui.col([], 8)
	b.name = "update_box"
	var ref := {}
	ref.draw = func() -> void:
		if not is_instance_valid(b):
			return
		Ui.clear(b)
		b.add_child(Ui.text("update.current", {v = Version.VERSION}, ""))
		if info.is_empty():
			b.add_child(Ui.button({label = "update.check", icon = "sync", variant = "white", size = "sm", name = "update_check", on_click = func() -> void:
				var r := await check()
				if not r.ok:
					Ui.toast(r.key, "error")
				ref.draw.call()}))
			return
		if not newer():
			b.add_child(Ui.wrapl(Ui.text("update.upToDate", {}, "BadgeOk")))
			b.add_child(Ui.button({label = "update.check", icon = "sync", variant = "white", size = "sm", name = "update_check", on_click = func() -> void:
				await check()
				ref.draw.call()}))
			return
		var l: Dictionary = info.latest
		b.add_child(Ui.wrapl(Ui.text("update.available", {v = str(l.version), size = String.humanize_size(int(l.get("size", 0)))}, "Badge")))
		var notes := str(l.get("notes", "")).strip_edges()
		if notes != "":
			for line in notes.split("\n").slice(0, 8):
				b.add_child(Ui.wrapl(Ui.raw("• " + line.strip_edges(), "Small")))
		var bar := Ui.progress(0.0)
		bar.name = "update_progress"
		bar.visible = false
		b.add_child(bar)
		if bool(info.get("downloaded", false)):
			if bool(info.get("canInstall", false)):
				b.add_child(Ui.button({label = "update.install", icon = "download", name = "update_install", on_click = func() -> void: install()}))
			else:
				b.add_child(Ui.para("err.updateWindowsOnly", {}, "SmallMuted"))
		else:
			var dl := Ui.button({label = "update.download", icon = "download", name = "update_download"})
			dl.pressed.connect(func() -> void:
				if busy:
					return
				busy = true
				dl.disabled = true
				bar.visible = true
				var res := await download(func(p: float) -> void:
					if is_instance_valid(bar):
						bar.set_value(p))
				busy = false
				if res.ok:
					info.downloaded = true
					Ui.toast("update.downloaded", "ok", {v = latest_version()})
				else:
					Ui.toast(str(res.error), "error")
				ref.draw.call())
			b.add_child(dl)
		b.add_child(Ui.para("update.hint", {}, "SmallMuted"))
	ref.draw.call()
	return b

static func download(on_progress: Callable) -> Dictionary:
	var r := await Api.post("/api/update/download", {})
	if not r.ok:
		return {ok = false, error = r.key}
	var tree := Engine.get_main_loop() as SceneTree
	while true:
		await tree.create_timer(0.3).timeout
		var j := await Api.request("GET", "/api/jobs/" + str(r.data.jobId))
		if not j.ok:
			return {ok = false, error = j.key}
		on_progress.call(float(j.data.get("progress", 0.0)))
		if j.data.state == "done":
			return {ok = true}
		if j.data.state == "error":
			return {ok = false, error = str(j.data.get("message", "err.updateDownload"))}
	return {ok = false, error = "err.updateDownload"}

## Hỏi lại người dùng rồi mới chạy bộ cài.
static func install() -> void:
	var v := latest_version()
	if not await Ui.confirm("update.confirmTitle", "update.confirmBody", {v = v}):
		return
	var r := await Api.post("/api/update/install", {version = v})
	if not r.ok:
		Ui.toast(r.key, "error")
		return
	Ui.toast("update.installing", "ok", {v = v})
	if OS.get_environment("KAMI_E2E") != "":
		return
	await (Engine.get_main_loop() as SceneTree).create_timer(1.2).timeout
	Desk.quit()
