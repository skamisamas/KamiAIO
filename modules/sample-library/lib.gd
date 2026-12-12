# Sample Library — phần thuần: chỉ mục (thẻ, BPM, tông), tìm kiếm, danh sách thẻ. Unit test ở tests/godot/unit.gd.
# index.json: {version: 1, items: {"<tên file trong Samples/>": {tags: [..], bpm: số | null, key: "", added: unix}}}
extends RefCounted

const DIR := "Samples"
const PLAYABLE := ["mp3", "wav", "ogg"]
const IMPORTABLE := ["mp3", "wav", "ogg", "flac", "aif", "aiff", "m4a", "aac"]
const MAX_TAGS := 12

static func playable(file: String) -> bool:
	return PLAYABLE.has(file.get_extension().to_lower())

static func importable(file: String) -> bool:
	return IMPORTABLE.has(file.get_extension().to_lower())

## "Drum, kick  808,,Lo-Fi" → ["drum", "kick 808", "lo-fi"] (chữ thường, bỏ trùng, ≤ 12 thẻ, ≤ 24 ký tự)
static func norm_tags(text: String) -> Array:
	var out: Array = []
	for raw in text.split(","):
		var t := " ".join(raw.strip_edges().to_lower().split(" ", false)).left(24)
		if t != "" and not out.has(t) and out.size() < MAX_TAGS:
			out.append(t)
	return out

static func empty_index() -> Dictionary:
	return {version = 1, items = {}}

## Đọc index (file có thể sửa tay) và khớp với file thật trong Samples/: thêm file mới, bỏ mục mất file.
static func sync(index_text: Variant, files: Array, now: float) -> Dictionary:
	var idx := empty_index()
	var j := JSON.new()
	var old: Dictionary = {}
	if index_text != null and j.parse(str(index_text)) == OK and j.data is Dictionary and j.data.get("items") is Dictionary:
		old = j.data.items
	for f in files:
		var o: Variant = old.get(f)
		var it := {tags = [], bpm = null, key = "", added = now}
		if o is Dictionary:
			if o.get("tags") is Array:
				it.tags = norm_tags(", ".join(o.tags.map(func(x): return str(x))))
			if (o.get("bpm") is float or o.get("bpm") is int) and float(o.bpm) > 0:
				it.bpm = float(o.bpm)
			if o.get("key") is String:
				it.key = str(o.key).left(16)
			if o.get("added") is float or o.get("added") is int:
				it.added = float(o.added)
		idx.items[f] = it
	return idx

## Mục để vẽ: [{file, tags, bpm, key, added}] mới nhất trước.
static func entries(idx: Dictionary) -> Array:
	var out: Array = []
	for f in idx.items:
		var it: Dictionary = idx.items[f]
		out.append({file = f, tags = it.tags, bpm = it.bpm, key = it.key, added = it.added})
	out.sort_custom(func(a, b): return a.added > b.added if a.added != b.added else a.file < b.file)
	return out

## Lọc: mọi chữ của query phải có trong tên / thẻ / tông / BPM; tag (nếu có) phải nằm trong thẻ.
static func search(list: Array, query: String, tag := "") -> Array:
	var words := query.to_lower().split(" ", false)
	return list.filter(func(e):
		if tag != "" and not e.tags.has(tag):
			return false
		var hay := " ".join([str(e.file).to_lower(), " ".join(e.tags), str(e.key).to_lower(), str(roundi(float(e.bpm))) if e.bpm != null else ""])
		for w in words:
			if not hay.contains(w):
				return false
		return true)

## Thẻ có trong thư viện, nhiều mục nhất trước.
static func all_tags(list: Array) -> Array:
	var n := {}
	for e in list:
		for t in e.tags:
			n[t] = int(n.get(t, 0)) + 1
	var tags: Array = n.keys()
	tags.sort_custom(func(a, b): return n[a] > n[b] if n[a] != n[b] else a < b)
	return tags
