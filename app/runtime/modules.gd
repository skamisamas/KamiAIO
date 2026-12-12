# Modules (autoload): nạp module đã cài — đọc danh sách từ agent, nạp main.gd (GDScript) từ thư mục module,
# gọi activate(sdk) → {route: Callable}, đăng ký route "<id>/<route>".
extends Node

const Version := preload("res://shared/version.gd")
const Sdk := preload("res://runtime/sdk.gd")

signal modules_changed

## [{manifest, source, enabled, allowed, dir, routes, sdk, error}]
var loaded: Array = []

func load_all() -> void:
	var r := await Api.request("GET", "/api/modules")
	var out: Array = []
	for m in loaded:
		Router.unregister_prefix(str(m.manifest.id) + "/")
		if m.sdk:
			m.sdk.dispose()
	if r.ok and r.data is Array:
		for info in r.data:
			var lm := {manifest = info.manifest, source = info.source, enabled = info.enabled, allowed = info.allowed, dir = str(info.dir), routes = {}, sdk = null, error = ""}
			out.append(lm)
			if not info.enabled or not info.allowed:
				continue
			if Version.compare(Version.VERSION, str(info.manifest.minApp)) < 0:
				lm.error = "modules.err.needUpdate"
				continue
			var entry: String = lm.dir.path_join(str(info.manifest.entry))
			var script: Variant = ResourceLoader.load(entry, "GDScript", ResourceLoader.CACHE_MODE_REPLACE_DEEP) if FileAccess.file_exists(entry) else null
			if not (script is GDScript) or not (script as GDScript).can_instantiate():
				push_error("[modules] %s: cannot load %s" % [info.manifest.id, entry])
				lm.error = "modules.err.loadFailed"
				continue
			var sdk = Sdk.new(info.manifest, lm.dir)
			var inst: Object = (script as GDScript).new()
			var routes: Variant = inst.call("activate", sdk) if inst.has_method("activate") else null
			if not (routes is Dictionary):
				lm.error = "modules.err.loadFailed"
				continue
			lm.sdk = sdk
			lm.routes = routes
			lm.instance = inst
			for name in routes:
				# khoá "@..." không phải trang (vd "@inbox" nhận dữ liệu từ module khác)
				if routes[name] is Callable and not str(name).begins_with("@"):
					Router.register("%s/%s" % [info.manifest.id, name], routes[name])
	loaded = out
	modules_changed.emit()

func get_module(id: String) -> Variant:
	for m in loaded:
		if m.manifest.id == id:
			return m
	return null

func has_inbox(id: String) -> bool:
	var m: Variant = get_module(id)
	return m != null and m.routes.get("@inbox") is Callable

## Đưa dữ liệu từ module from sang "@inbox" của module id. {ok, error}
func deliver(id: String, from: String, kind: String, data: Dictionary) -> Dictionary:
	if not has_inbox(id):
		return {ok = false, error = "err.notFound"}
	var r: Variant = await (get_module(id).routes["@inbox"] as Callable).call(from, kind, data.duplicate(true))
	if r is Dictionary:
		return {ok = bool(r.get("ok", true)), error = str(r.get("error", ""))}
	return {ok = true, error = ""}

## 0.6.0 — file thả vào app / "Open with": module khai `"opens": ["wav", …]` trong manifest và route "@open"
## (nhận Array đường dẫn tuyệt đối, trả {ok, error} hoặc null). Trả về module mở được ít nhất một file trong paths.
func openers(paths: PackedStringArray) -> Array:
	var out: Array = []
	for m in loaded:
		if not (m.routes.get("@open") is Callable):
			continue
		var exts: Array = []
		for e in m.manifest.get("opens", []):
			exts.append(str(e).to_lower())
		var n := 0
		for p in paths:
			if exts.has(p.get_extension().to_lower()):
				n += 1
		if n > 0:
			out.append({id = str(m.manifest.id), name = str(m.manifest.name), icon = str(m.manifest.icon), count = n, exts = exts})
	return out

func open_with(id: String, paths: PackedStringArray) -> Dictionary:
	var m: Variant = get_module(id)
	if m == null or not (m.routes.get("@open") is Callable):
		return {ok = false, error = "err.notFound"}
	var exts: Array = []
	for e in m.manifest.get("opens", []):
		exts.append(str(e).to_lower())
	var mine: Array = []
	for p in paths:
		if exts.has(p.get_extension().to_lower()):
			mine.append(p)
	var r: Variant = await (m.routes["@open"] as Callable).call(mine)
	if r is Dictionary:
		return {ok = bool(r.get("ok", true)), error = str(r.get("error", ""))}
	return {ok = true, error = ""}
