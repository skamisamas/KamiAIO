# Kho file của một module: thư mục riêng trong data_dir (vd Karaoke/). Mọi đường dẫn bị kiểm để không thoát ra ngoài.
# Giống agent/files.ts (agent cũng kiểm lại khi nhận đường dẫn từ app).
extends RefCounted

const Validate := preload("res://shared/validate.gd")

var root: String

static func space_folder_name(module_id: String) -> String:
	var parts: Array[String] = []
	for p in module_id.split("-"):
		parts.append(p.substr(0, 1).to_upper() + p.substr(1))
	return " ".join(parts)

func _init(data_dir: String, module_id: String) -> void:
	root = data_dir.path_join(space_folder_name(module_id)).simplify_path()

## Đường dẫn tương đối ("/") → tuyệt đối an toàn; "" nếu không hợp lệ.
func resolve(rel: String) -> String:
	var out := root
	for p in rel.replace("\\", "/").split("/", false):
		if p == ".":
			continue
		if p == ".." or Validate.safe_name(p, "") != p:
			return ""
		out = out.path_join(p)
	return out

func rel(abs_path: String) -> String:
	var a := abs_path.replace("\\", "/")
	var r := root.replace("\\", "/")
	return a.substr(r.length() + 1) if a.begins_with(r + "/") else ""

func ensure() -> void:
	DirAccess.make_dir_recursive_absolute(root)

func exists(rel_path: String) -> bool:
	var a := resolve(rel_path)
	return a != "" and (FileAccess.file_exists(a) or DirAccess.dir_exists_absolute(a))

## [{name, path, dir, size, mtime}] — thư mục trước, rồi theo tên.
func list(rel_path: String) -> Array:
	var a := resolve(rel_path)
	if a == "":
		return []
	ensure()
	var d := DirAccess.open(a)
	if d == null:
		return []
	var out: Array = []
	d.include_hidden = false
	for n in d.get_directories():
		out.append({name = n, path = rel(a.path_join(n)), dir = true, size = 0, mtime = FileAccess.get_modified_time(a.path_join(n))})
	for n in d.get_files():
		var p := a.path_join(n)
		var f := FileAccess.open(p, FileAccess.READ)
		out.append({name = n, path = rel(p), dir = false, size = f.get_length() if f else 0, mtime = FileAccess.get_modified_time(p)})
	out.sort_custom(func(x, y): return (x.dir and not y.dir) or (x.dir == y.dir and x.name.naturalnocasecmp_to(y.name) < 0))
	return out

func read_text(rel_path: String) -> Variant:
	var a := resolve(rel_path)
	if a == "" or not FileAccess.file_exists(a):
		return null
	return FileAccess.get_file_as_string(a)

func write_text(rel_path: String, text: String) -> bool:
	var a := resolve(rel_path)
	if a == "" or a == root:
		return false
	DirAccess.make_dir_recursive_absolute(a.get_base_dir())
	var f := FileAccess.open(a, FileAccess.WRITE)
	if f == null:
		return false
	f.store_string(text)
	f.close()
	return true

func mkdir(rel_path: String) -> bool:
	var a := resolve(rel_path)
	return a != "" and DirAccess.make_dir_recursive_absolute(a) == OK

func remove(rel_path: String) -> bool:
	var a := resolve(rel_path)
	if a == "" or a == root:
		return false
	if FileAccess.file_exists(a):
		return DirAccess.remove_absolute(a) == OK
	if not DirAccess.dir_exists_absolute(a):
		return false
	_rm_tree(a)
	return not DirAccess.dir_exists_absolute(a)

static func _rm_tree(dir: String) -> void:
	var d := DirAccess.open(dir)
	if d == null:
		return
	d.include_hidden = true
	for f in d.get_files():
		DirAccess.remove_absolute(dir.path_join(f))
	for s in d.get_directories():
		_rm_tree(dir.path_join(s))
	DirAccess.remove_absolute(dir)

func rename(from: String, to: String) -> bool:
	var a := resolve(from)
	var b := resolve(to)
	if a == "" or b == "" or a == root or not (FileAccess.file_exists(a) or DirAccess.dir_exists_absolute(a)):
		return false
	if FileAccess.file_exists(b) or DirAccess.dir_exists_absolute(b):
		return false
	return DirAccess.rename_absolute(a, b) == OK

## Tên chưa dùng trong thư mục: "Bài hát", "Bài hát (2)"…
func unique(parent_rel: String, base: String) -> String:
	var clean := Validate.safe_name(base)
	var parent := resolve(parent_rel)
	if parent == "":
		return clean
	var name := clean
	var i := 2
	while FileAccess.file_exists(parent.path_join(name)) or DirAccess.dir_exists_absolute(parent.path_join(name)):
		name = "%s (%d)" % [clean, i]
		i += 1
	return name
