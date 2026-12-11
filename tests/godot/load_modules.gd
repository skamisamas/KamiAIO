# Nạp (biên dịch) mọi script .gd của các module để bắt lỗi cú pháp. Chạy bởi tools/check-godot.ts.
extends SceneTree

func _init() -> void:
	var root := ProjectSettings.globalize_path("res://").path_join("../modules").simplify_path()
	var bad := 0
	var n := 0
	for id in DirAccess.get_directories_at(root):
		for f in DirAccess.get_files_at(root.path_join(id)):
			if not f.ends_with(".gd"):
				continue
			n += 1
			var s: Variant = load(root.path_join(id).path_join(f))
			if not (s is GDScript) or not (s as GDScript).can_instantiate():
				print("FAIL module script: %s/%s" % [id, f])
				bad += 1
	print("%d module scripts, %d failed" % [n, bad])
	quit(1 if bad else 0)
