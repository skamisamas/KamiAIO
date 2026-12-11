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
				if routes[name] is Callable:
					Router.register("%s/%s" % [info.manifest.id, name], routes[name])
	loaded = out
	modules_changed.emit()

func get_module(id: String) -> Variant:
	for m in loaded:
		if m.manifest.id == id:
			return m
	return null
