# Project Notes — phần thuần: ghi chú + việc cần làm theo từng project BandLab, lưu ở Projects/<id>.json.
# Note: {id, name, text, todos: [{text, done}], updated_at}. Unit test ở tests/godot/unit.gd.
extends RefCounted

const GENERAL := "general"
const MAX_TODOS := 200

## Mã project an toàn làm tên file (chỉ chữ / số / - _), rỗng → "general".
static func safe_id(id: String) -> String:
	var out := ""
	for ch in id.strip_edges():
		if (ch >= "a" and ch <= "z") or (ch >= "A" and ch <= "Z") or (ch >= "0" and ch <= "9") or ch == "-" or ch == "_":
			out += ch
	return out.left(64) if out != "" else GENERAL

static func file_for(id: String) -> String:
	return "Projects/%s.json" % safe_id(id)

static func blank(id: String, name: String) -> Dictionary:
	return {id = safe_id(id), name = name, text = "", todos = [], updated_at = 0.0}

## Đọc JSON (file có thể bị sửa tay): giữ đúng kiểu, bỏ thứ lạ.
static func from_json(text: Variant, id: String, name: String) -> Dictionary:
	var n := blank(id, name)
	var j := JSON.new()
	var d: Variant = j.data if text != null and j.parse(str(text)) == OK else null
	if not (d is Dictionary):
		return n
	if d.get("name") is String and str(d.name) != "":
		n.name = str(d.name)
	if d.get("text") is String:
		n.text = str(d.text)
	if d.get("updated_at") is float or d.get("updated_at") is int:
		n.updated_at = float(d.updated_at)
	if d.get("todos") is Array:
		for t in d.todos:
			if t is Dictionary and str(t.get("text", "")).strip_edges() != "" and n.todos.size() < MAX_TODOS:
				n.todos.append({text = str(t.text).strip_edges(), done = bool(t.get("done", false))})
	if name != "" and id != GENERAL:
		n.name = name
	return n

static func counts(n: Dictionary) -> Dictionary:
	var done := 0
	for t in n.todos:
		if t.done:
			done += 1
	return {done = done, total = n.todos.size()}

static func add_todo(n: Dictionary, text: String) -> bool:
	var t := text.strip_edges()
	if t == "" or n.todos.size() >= MAX_TODOS:
		return false
	n.todos.append({text = t, done = false})
	return true

## Việc chưa xong lên trước, giữ thứ tự trong từng nhóm.
static func sorted_todos(n: Dictionary) -> Array:
	var open: Array = []
	var done: Array = []
	for i in n.todos.size():
		(done if n.todos[i].done else open).append(i)
	return open + done
