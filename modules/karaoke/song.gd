# Bài hát karaoke: lưu ở Karaoke/<tên bài>/song.json (+ lyrics.lrc, lyrics.srt để dùng ở app khác).
# Song: {version, title, artist, lyrics {lines, offset_ms}, offset_ms (vị trí bài trên timeline BandLab),
#        media {video (.ogv cho nền), source (video gốc), audio (mp3), wav}, display {...}, created_at, updated_at}
extends RefCounted

const L := preload("lyrics.gd")

static func default_display() -> Dictionary:
	return {font_size = 44, color = "#fff8e4", highlight = "#f3c13a", outline = "#2b1f24", bg = "video", bg_color = "#1d1418", lines = 2, align = "center", show_title = true, stream_color = "#00b140"}

static func new_song(title: String) -> Dictionary:
	var now := Time.get_unix_time_from_system()
	return {version = 1, title = title, artist = "", lyrics = {lines = [], offset_ms = 0}, offset_ms = 0, media = {}, display = default_display(), created_at = now, updated_at = now}

## Giây theo lời bài hát từ giây của nguồn phát.
## - nguồn ngoài (BandLab): trừ vị trí bài bắt đầu trên timeline (offset_ms của bài)
## - [offset] của LRC: dương = lời hiện sớm hơn (chuẩn LRC)
static func lyric_clock(song: Dictionary, transport_sec: float, local: bool) -> float:
	return transport_sec - (0.0 if local else float(song.get("offset_ms", 0)) / 1000.0) + float(song.lyrics.get("offset_ms", 0)) / 1000.0

## JSON không có NaN → dòng chưa canh giờ ghi null, đọc lại thành NAN.
static func to_json(song: Dictionary) -> String:
	return JSON.stringify(_strip_nan(song), "  ")

static func _strip_nan(v: Variant) -> Variant:
	if v is float and is_nan(v):
		return null
	if v is Dictionary:
		var d := {}
		for k in v:
			d[k] = _strip_nan(v[k])
		return d
	if v is Array:
		return v.map(func(x): return _strip_nan(x))
	return v

static func from_json(text: String) -> Variant:
	var s: Variant = JSON.parse_string(text)
	if not (s is Dictionary) or not (s.get("lyrics") is Dictionary) or not (s.lyrics.get("lines") is Array):
		return null
	for l in s.lyrics.lines:
		if not L.timed(l.get("t")):
			l.t = NAN
		if not l.has("end"):
			l.end = null
		if not l.has("words"):
			l.words = null
		l.text = str(l.get("text", ""))
	var d := default_display()
	if s.get("display") is Dictionary:
		d.merge(s.display, true)
	s.display = d
	if not (s.get("media") is Dictionary):
		s.media = {}
	s.offset_ms = float(s.get("offset_ms", 0))
	s.lyrics.offset_ms = float(s.lyrics.get("offset_ms", 0))
	s.title = str(s.get("title", ""))
	s.artist = str(s.get("artist", ""))
	s.updated_at = float(s.get("updated_at", 0))
	return s

static func load_song(files, folder: String) -> Variant:
	var txt: Variant = files.read_text(folder + "/song.json")
	return from_json(txt) if txt is String else null

static func save_song(files, folder: String, song: Dictionary) -> bool:
	song.updated_at = Time.get_unix_time_from_system()
	var ok: bool = files.write_text(folder + "/song.json", to_json(song))
	if song.lyrics.lines.any(func(l): return L.timed(l.t)):
		var lyr := lrc_view(song)
		files.write_text(folder + "/lyrics.lrc", L.serialize_lrc(lyr))
		files.write_text(folder + "/lyrics.srt", L.serialize_srt(lyr))
	return ok

static func lrc_view(song: Dictionary) -> Dictionary:
	return {title = song.title, artist = song.artist, offset_ms = song.lyrics.get("offset_ms", 0), lines = song.lyrics.lines}

## Giữ mốc thời gian cũ khi người dùng sửa chữ (theo thứ tự dòng).
static func merge_text(old_lines: Array, text: String) -> Array:
	var rows: Array = []
	for r in text.replace("\r", "").split("\n"):
		if r.strip_edges() != "":
			rows.append(r.strip_edges())
	var out: Array = []
	for i in rows.size():
		if i >= old_lines.size():
			out.append(L.line(NAN, rows[i]))
		elif old_lines[i].text == rows[i]:
			out.append(old_lines[i])
		else:
			out.append({t = old_lines[i].t, end = old_lines[i].get("end"), text = rows[i], words = null})
	return out

static func lyrics_text(lines: Array) -> String:
	return "\n".join(lines.map(func(l): return str(l.text)))

static func timed_count(song: Dictionary) -> int:
	return song.lyrics.lines.filter(func(l): return L.timed(l.t)).size()

## File nhạc để phát trong app: mp3 → wav (video .ogv không có tiếng).
static func audio_file(song: Dictionary) -> String:
	var m: Dictionary = song.media
	if bool(m.get("use_instrumental", false)) and str(m.get("instrumental", "")) != "":
		return str(m.instrumental)
	return str(m.get("audio", m.get("wav", ""))) if (m.get("audio") or m.get("wav")) else ""

## Nạp nhạc từ đường dẫn tuyệt đối (mp3 / wav / ogg).
static func load_audio(path: String) -> AudioStream:
	if path == "" or not FileAccess.file_exists(path):
		return null
	match path.get_extension().to_lower():
		"mp3":
			return AudioStreamMP3.load_from_file(path)
		"wav":
			return AudioStreamWAV.load_from_file(path)
		"ogg":
			return AudioStreamOggVorbis.load_from_file(path)
	return null

## Lời gửi cho agent (xuất video): chỉ dòng đã canh giờ, không có NAN (JSON không chứa được NAN).
static func timed_lyrics(song: Dictionary) -> Dictionary:
	var out: Array = []
	for l in song.lyrics.lines:
		if not L.timed(l.t):
			continue
		var line := {t = float(l.t), text = str(l.text)}
		if L.timed(l.get("end")):
			line.end = float(l.end)
		if l.get("words") is Array:
			var ws: Array = []
			for w in l.words:
				if L.timed(w.get("t")):
					ws.append({t = float(w.t), text = str(w.text)})
			if ws.size():
				line.words = ws
		out.append(line)
	return {lines = out, offset_ms = int(song.lyrics.get("offset_ms", 0))}
