# Hoàn tác / làm lại cho một bài (thuần, unit test). Lưu ảnh chụp song.json (chuỗi) ở mỗi lần lưu, tối đa MAX bước.
# Sao lưu xoay vòng: <bài>/Backups/song-YYYYMMDD-HHMMSS.json, giữ KEEP bản mới nhất.
extends RefCounted

const MAX := 50
const KEEP := 10
const BACKUP_DIR := "Backups"
const BACKUP_EVERY := 300.0  ## giây giữa hai bản sao lưu khi đang sửa

var current := ""
var undo_stack: Array[String] = []
var redo_stack: Array[String] = []

func _init(start := "") -> void:
	current = start

## Ghi trạng thái mới (bỏ qua nếu không đổi). Trả true nếu có bước mới.
func commit(state: String) -> bool:
	if state == current:
		return false
	if current != "":
		undo_stack.append(current)
		if undo_stack.size() > MAX:
			undo_stack.pop_front()
	current = state
	redo_stack.clear()
	return true

func can_undo() -> bool:
	return not undo_stack.is_empty()

func can_redo() -> bool:
	return not redo_stack.is_empty()

## Trả trạng thái để nạp lại ("" nếu không còn bước).
func undo() -> String:
	if undo_stack.is_empty():
		return ""
	redo_stack.append(current)
	current = undo_stack.pop_back()
	return current

func redo() -> String:
	if redo_stack.is_empty():
		return ""
	undo_stack.append(current)
	current = redo_stack.pop_back()
	return current

# ---------------- sao lưu ----------------

## Tên file sao lưu theo giờ máy (UTC → sắp xếp theo tên = theo thời gian).
static func backup_name(unix: float) -> String:
	var d := Time.get_datetime_dict_from_unix_time(int(unix))
	return "song-%04d%02d%02d-%02d%02d%02d.json" % [d.year, d.month, d.day, d.hour, d.minute, d.second]

## Đọc lại thời điểm từ tên file (-1 nếu không đúng mẫu).
static func backup_time(name: String) -> int:
	var re := RegEx.create_from_string("^song-(\\d{4})(\\d{2})(\\d{2})-(\\d{2})(\\d{2})(\\d{2})\\.json$")
	var m := re.search(name)
	if m == null:
		return -1
	return Time.get_unix_time_from_datetime_dict({year = int(m.strings[1]), month = int(m.strings[2]), day = int(m.strings[3]),
		hour = int(m.strings[4]), minute = int(m.strings[5]), second = int(m.strings[6])})

## Bản sao lưu cần xoá (cũ nhất trước) để còn keep bản.
static func to_prune(names: Array, keep := KEEP) -> Array:
	var valid: Array = names.filter(func(n: Variant) -> bool: return backup_time(str(n)) >= 0)
	valid.sort()
	return valid.slice(0, maxi(0, valid.size() - keep))

## Có nên sao lưu bây giờ (lần đầu mở bài, hoặc đã quá BACKUP_EVERY giây từ bản trước).
static func due(last_backup: float, now: float) -> bool:
	return last_backup <= 0.0 or now - last_backup >= BACKUP_EVERY
