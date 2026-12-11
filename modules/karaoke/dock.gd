# Karaoke ↔ KamiAIO Dock (trong trang BandLab) và thanh nổi: câu đang hát + câu sau, file WAV của các bài gần đây để Send.
extends RefCounted

const L := preload("lyrics.gd")
const MAX_RECENT := 5

## Ghi nhớ bài vừa mở (có WAV) lên đầu danh sách gần đây rồi cập nhật Dock.
static func remember(sdk, folder: String, song: Dictionary) -> void:
	var wav := str(song.media.get("wav", ""))
	if wav == "":
		return
	var path := folder + "/" + wav
	var name := ((str(song.title) if str(song.title) != "" else folder) + ".wav").validate_filename()
	var list: Array = [{path = path, name = name}]
	for f in sdk.storage.get_value("dock_recent", []):
		if f is Dictionary and str(f.get("path", "")) != path and list.size() < MAX_RECENT:
			list.append(f)
	sdk.storage.set_value("dock_recent", list)
	push_files(sdk)

## Đưa các file gần đây còn tồn tại lên Dock.
static func push_files(sdk) -> void:
	var out: Array = []
	for f in sdk.storage.get_value("dock_recent", []):
		if f is Dictionary and sdk.files.exists(str(f.get("path", ""))):
			out.append(f)
	sdk.dock.set_files(out)

## Câu đang hát (và câu sau) tại t giây.
static func line_at(lines: Array, t: float) -> Array:
	var i := L.find_line(lines, t)
	var cur := str(lines[i].text) if i >= 0 else ""
	var nxt := str(lines[i + 1].text) if i + 1 < lines.size() else ""
	return [i, cur, nxt]
