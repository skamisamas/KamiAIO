# Test đơn vị GDScript (phần thuần: lời bài hát, canh giờ, bài hát, kiểm dữ liệu nhập).
# Chạy: godot --headless --path app --script ../tests/godot/unit.gd   (thoát mã 1 nếu có lỗi)
extends SceneTree

const ROOT := "res://../"
var fails := 0
var count := 0

func eq(a: Variant, b: Variant, what: String) -> void:
	count += 1
	var same: bool = (a == b) if not (a is float and b is float) else absf(a - b) < 0.0005
	if not same:
		fails += 1
		print("FAIL %s\n     got  %s\n     want %s" % [what, var_to_str(a), var_to_str(b)])

func ok(c: bool, what: String) -> void:
	eq(c, true, what)

func _init() -> void:
	var base := ProjectSettings.globalize_path("res://").path_join("..").simplify_path()
	var L: GDScript = load(base.path_join("modules/karaoke/lyrics.gd"))
	var Tap: GDScript = load(base.path_join("modules/karaoke/tap.gd"))
	var Song: GDScript = load(base.path_join("modules/karaoke/song.gd"))
	var V: GDScript = load("res://shared/validate.gd")
	var Ver: GDScript = load("res://shared/version.gd")
	lyrics(L)
	tap(L, Tap)
	song(L, Song)
	shared(V, Ver)
	layout(load("res://shared/layout.gd"))
	pad(load(base.path_join("modules/lyrics-pad/pad.gd")))
	notes(load(base.path_join("modules/project-notes/notes.gd")))
	beat(load(base.path_join("modules/tempo-key/beat.gd")))
	samples(load(base.path_join("modules/sample-library/lib.gd")))
	ab(load(base.path_join("modules/reference-ab/ab.gd")))
	print("%d checks, %d failed" % [count, fails])
	quit(1 if fails else 0)

func lyrics(L: GDScript) -> void:
	eq(L.format_time(0.0), "00:00.00", "format 0")
	eq(L.format_time(83.456), "01:23.46", "format 83.456")
	eq(L.format_time(-3.0), "00:00.00", "format negative")
	eq(L.parse_time("01:23.45"), 83.45, "parse mm:ss.xx")
	eq(L.parse_time("1:02"), 62.0, "parse m:ss")
	eq(L.parse_time("00:01:02,500"), 62.5, "parse hh:mm:ss,ms")
	eq(L.parse_time("12.5"), 12.5, "parse seconds")
	ok(is_nan(L.parse_time("abc")), "parse invalid")
	var lrc := "[ti:Demo]\n[ar:Kami]\n[offset:250]\n[00:01.00]Hello world\n[00:03.50][00:10.00]Again\n[00:05.00]<00:05.00>Word <00:05.50>by <00:06.00>word\n"
	var lyr: Dictionary = L.parse_lrc(lrc)
	eq(lyr.title, "Demo", "lrc title")
	eq(lyr.artist, "Kami", "lrc artist")
	eq(lyr.offset_ms, 250, "lrc offset")
	eq(lyr.lines.size(), 4, "lrc repeated tags make two lines")
	eq(lyr.lines.map(func(l): return l.t), [1.0, 3.5, 5.0, 10.0], "lrc sorted times")
	eq(lyr.lines[2].text, "Word by word", "lrc word text")
	eq(lyr.lines[2].words.size(), 3, "lrc words")
	eq(lyr.lines[2].words[1].t, 5.5, "lrc word time")
	var back: Dictionary = L.parse_lrc(L.serialize_lrc(lyr))
	eq(back.lines.size(), 4, "lrc round trip lines")
	eq(back.lines[2].words[2].t, 6.0, "lrc round trip words")
	eq(back.offset_ms, 250, "lrc round trip offset")
	var srt := "1\n00:00:01,000 --> 00:00:02,500\nFirst <i>line</i>\n\n2\n00:00:03,000 --> 00:00:04,000\nSecond\nrow\n"
	var s: Dictionary = L.parse_srt(srt)
	eq(s.lines.size(), 2, "srt lines")
	eq(s.lines[0].text, "First line", "srt strips tags")
	eq(s.lines[0].end, 2.5, "srt end")
	eq(s.lines[1].text, "Second row", "srt joins rows")
	eq(L.parse_srt(L.serialize_srt(s)).lines[1].t, 3.0, "srt round trip")
	var lines: Array = lyr.lines
	eq(L.find_line(lines, 0.5), -1, "find before first")
	eq(L.find_line(lines, 1.0), 0, "find at first")
	eq(L.find_line(lines, 4.0), 1, "find middle")
	eq(L.find_line(lines, 99.0), 3, "find after last")
	eq(L.line_end(lines, 0), 3.5, "line end = next start")
	eq(L.line_end(lines, 3), 14.0, "last line end = +4 s")
	var w: Array = L.auto_words("ab cd", 0.0, 4.0)
	eq(w.size(), 2, "auto words count")
	eq(w[0].text, "ab ", "auto words keep space")
	eq(w[1].t, 2.0, "auto words split by length")
	var sh: Dictionary = L.shift(lyr, -2.0)
	eq(sh.lines[0].t, 0.0, "shift clamps at 0")
	eq(sh.lines[1].t, 1.5, "shift moves")
	eq(lyr.lines[1].t, 3.5, "shift does not change input")
	var plain: Dictionary = L.from_plain("one\n\n two \r\nthree")
	eq(plain.lines.size(), 3, "plain lines")
	ok(is_nan(plain.lines[0].t), "plain untimed")
	eq(plain.lines[1].text, "two", "plain trims")

func tap(L: GDScript, Tap: GDScript) -> void:
	var lyr: Dictionary = L.from_plain("one two\nthree\nfour")
	var s: Dictionary = Tap.start(lyr, "line", 0)
	s = Tap.tap(s, 1.0)
	s = Tap.tap(s, 2.0)
	s = Tap.tap_end(s, 2.8)
	eq(s.lines[1].end, 2.8, "tap end marks previous line")
	s = Tap.undo(s)
	eq(s.lines[1].end, null, "undo removes line end")
	s = Tap.tap(s, 3.0)
	ok(Tap.done(s), "tap done after last line")
	var out: Dictionary = Tap.finish(s, lyr)
	eq(out.lines.map(func(l): return l.t), [1.0, 2.0, 3.0], "line mode times")
	ok(is_nan(lyr.lines[0].t), "tap does not change input")
	var u: Dictionary = Tap.undo(Tap.tap(Tap.start(lyr, "line", 0), 5.0))
	ok(is_nan(u.lines[0].t), "undo first tap")
	var ws: Dictionary = Tap.start(lyr, "word", 0)
	ws = Tap.tap(ws, 1.0)
	eq(ws.word, 1, "word mode stays on line")
	ws = Tap.tap(ws, 1.4)
	eq(ws.line, 1, "word mode next line after last word")
	eq(ws.lines[0].words[1].t, 1.4, "word time")
	eq(ws.lines[0].t, 1.0, "line time = first word")
	var from2: Dictionary = Tap.start(lyr, "line", 2)
	eq(from2.line, 2, "start from line")

func song(L: GDScript, Song: GDScript) -> void:
	var s: Dictionary = Song.new_song("Demo")
	s.lyrics.lines = [L.line(1.0, "a"), L.line(NAN, "b")]
	var back: Dictionary = Song.from_json(Song.to_json(s))
	eq(back.title, "Demo", "song json title")
	ok(is_nan(back.lyrics.lines[1].t), "song json keeps untimed as NAN")
	eq(back.display.font_size, 44, "song json display defaults")
	ok(Song.from_json("{}") == null, "song json rejects junk")
	var merged: Array = Song.merge_text(s.lyrics.lines, "a\nB changed\nnew")
	eq(merged[0].t, 1.0, "merge keeps time of same line")
	eq(merged[1].text, "B changed", "merge takes new text")
	ok(is_nan(merged[2].t), "merge adds untimed line")
	s.offset_ms = 2000
	s.lyrics.offset_ms = 500
	eq(Song.lyric_clock(s, 10.0, false), 8.5, "lyric clock with BandLab offset and LRC offset")
	eq(Song.lyric_clock(s, 10.0, true), 10.5, "lyric clock local ignores song start")

func shared(V: GDScript, Ver: GDScript) -> void:
	eq(V.check_email("a@b.co"), "", "valid email")
	ok(V.check_email("nope") != "", "invalid email")
	ok(V.check_pin("123456") != "", "weak pin rejected")
	eq(V.check_pin("258014"), "", "good pin")
	eq(Ver.compare("0.3.0", "0.2.9"), 1, "version compare")
	eq(Ver.compare("1.0.0", "1.0.0"), 0, "version equal")

func layout(Lay: GDScript) -> void:
	var one := [{rect = Rect2i(0, 0, 1366, 728), scale = 1.0}]
	var r: Dictionary = Lay.compute("bandlab_left", one)
	ok(r.ok, "layout ok")
	eq(r.bandlab, Rect2i(0, 0, 911, 728), "bandlab left 2/3")
	eq(r.app, Rect2i(911, 0, 455, 728), "app right 1/3")
	eq(r.app_mode, "normal", "app normal")
	r = Lay.compute("bandlab_right", one)
	eq(r.app, Rect2i(0, 0, 455, 728), "app left")
	eq(r.bandlab, Rect2i(455, 0, 911, 728), "bandlab right")
	r = Lay.compute("bandlab_top", one)
	eq(r.bandlab, Rect2i(0, 0, 1366, 364), "bandlab top: half on a short screen (app keeps room)")
	eq(r.app, Rect2i(0, 364, 1366, 364), "app bottom keeps the rest")
	# app không nhỏ hơn APP_MIN khi màn nhỏ
	r = Lay.compute("bandlab_left", [{rect = Rect2i(0, 0, 1024, 700), scale = 1.0}])
	eq(r.app.size.x, 420, "app keeps min width")
	r = Lay.compute("bandlab_top", [{rect = Rect2i(0, 0, 1920, 1040), scale = 1.0}])
	eq(r.bandlab.size.y, 620, "bandlab top gives way to the app")
	eq(r.app.size.y, 420, "app keeps min height")
	# thanh tác vụ ở trên / bên trái: vùng làm việc lệch gốc
	r = Lay.compute("bandlab_left", [{rect = Rect2i(0, 40, 1920, 1040), scale = 1.0}])
	eq(r.bandlab, Rect2i(0, 40, 1280, 1040), "work area offset (taskbar on top)")
	eq(r.app, Rect2i(1280, 40, 640, 1040), "app follows work area")
	# DPI 150%: BandLab tính theo DIP, app theo px thật
	r = Lay.compute("bandlab_left", [{rect = Rect2i(0, 0, 2880, 1680), scale = 1.5}])
	eq(r.bandlab, Rect2i(0, 0, 1280, 1120), "bandlab in DIP at 150%")
	eq(r.app, Rect2i(1920, 0, 960, 1680), "app in real pixels at 150%")
	# viền vô hình của trình duyệt
	r = Lay.compute("bandlab_left", one, 0, {frame = 7})
	eq(r.bandlab, Rect2i(-7, 0, 925, 735), "browser invisible frame")
	# thanh nổi
	r = Lay.compute("float", one)
	eq(r.bandlab_state, "maximized", "float: bandlab maximized")
	eq(r.app_mode, "minimized", "float: app minimized")
	eq(r.bar, Rect2i(343, 648, 680, 64), "float bar bottom centre above taskbar")
	r = Lay.compute("float", [{rect = Rect2i(0, 0, 3840, 2080), scale = 2.0}])
	eq(r.bar.size, Vector2i(1360, 128), "bar scales with DPI")
	# hai màn hình
	var two := [{rect = Rect2i(0, 0, 1920, 1040), scale = 1.0}, {rect = Rect2i(1920, 0, 2560, 1400), scale = 1.25}]
	r = Lay.compute("two_screens", two, 0)
	eq(r.bandlab_screen, 1, "two screens: bandlab on the other screen")
	eq(r.bandlab, Rect2i(1536, 0, 2048, 1120), "two screens: other screen in DIP")
	eq(r.app, Rect2i(0, 0, 1920, 1040), "two screens: app fills its screen")
	eq(r.app_mode, "maximized", "two screens: app maximized")
	r = Lay.compute("two_screens", two, 1)
	eq(r.bandlab_screen, 0, "two screens: bandlab goes to the main screen")
	r = Lay.compute("two_screens", one)
	eq(r.fallback, "bandlab_left", "one screen falls back to side by side")
	eq(r.app, Rect2i(911, 0, 455, 728), "fallback layout")
	# tự do / sai
	r = Lay.compute("free", one)
	ok(r.ok and r.app_mode == "keep" and r.bandlab_state == "keep", "free changes nothing")
	ok(not Lay.compute("nope", one).ok, "unknown layout")
	ok(not Lay.compute("bandlab_left", []).ok, "no screens")
	eq(Lay.compute("bandlab_left", one, 5).app_screen, 0, "bad screen index clamped")
	eq(Lay.client_rect(Rect2i(911, 0, 455, 728), Vector2i(1, 31), Vector2i(2, 32)), Rect2i(912, 31, 453, 696), "client rect inside frame")
	eq(Lay.screen_at(two, Vector2i(2000, 10)), 1, "screen at point")
	eq(Lay.screen_at(two, Vector2i(-5, 10)), -1, "no screen at point")

func pad(P: GDScript) -> void:
	for w in [["hello", 2], ["world", 1], ["beautiful", 3], ["table", 2], ["make", 1], ["the", 1], ["singing", 2], ["lights", 1], ["wanted", 2], ["jumped", 1], ["whale", 1], ["Kami", 2], ["yêu", 1], ["thương", 1], ["", 0], ["...", 0]]:
		eq(P.syllables(w[0]), w[1], "syllables " + w[0])
	eq(P.line_syllables("Every word lights up"), 6, "line syllables")
	ok(P.is_chord("Am7") and P.is_chord("F#m") and P.is_chord("Bbmaj7") and P.is_chord("G/B") and P.is_chord("Csus4"), "chords")
	ok(not P.is_chord("Chorus") and not P.is_chord("H") and not P.is_chord("x"), "not chords")
	var l: Dictionary = P.parse_line("[C]Sing a[G]long  with [Am]Kami")
	eq(l.kind, "lyric", "lyric kind")
	eq(l.text, "Sing along with Kami", "chords stripped")
	eq(l.chords, [{at = 0, name = "C"}, {at = 6, name = "G"}, {at = 16, name = "Am"}], "chord positions")
	eq(l.syllables, 6, "lyric syllables")
	eq(P.parse_line("# Verse 1").kind, "section", "hash section")
	eq(P.parse_line("[Chorus]").name, "Chorus", "bracket section")
	eq(P.parse_line("[C]").kind, "lyric", "chord-only line is lyric")
	var doc := "intro line\n# Verse\n[C]one two\n\n[Chorus]\nthree [G]four\n"
	var secs: Array = P.parse(doc)
	eq(secs.size(), 3, "sections")
	eq(secs[1].name, "Verse", "section name")
	eq(secs[2].lines[0].text, "three four", "section line")
	eq(P.to_karaoke(doc), "intro line\none two\nthree four", "to karaoke")
	eq(P.transpose_chord("Am7", 2), "Bm7", "transpose up")
	eq(P.transpose_chord("Bb", 1), "B", "transpose flat")
	eq(P.transpose_chord("G/B", -2), "F/A", "transpose slash")
	eq(P.transpose_text("[C]la [Chorus] [F#m]", 1), "[C#]la [Chorus] [G]m".replace("[G]m", "[Gm]"), "transpose text")
	eq(P.stats(doc), {lines = 3, words = 6, sections = 2}, "stats")

func notes(N: GDScript) -> void:
	eq(N.safe_id("abc-123_X"), "abc-123_X", "safe id")
	eq(N.safe_id("../../etc"), "etc", "safe id strips path")
	eq(N.safe_id(""), "general", "empty id")
	eq(N.file_for("../x"), "Projects/x.json", "file for")
	var n: Dictionary = N.from_json('{"name":"Old","text":"hi","todos":[{"text":" a ","done":true},{"text":""},5,{"text":"b"}],"updated_at":12}', "p1", "Beat")
	eq(n.name, "Beat", "name from BandLab wins")
	eq(n.text, "hi", "text kept")
	eq(n.todos, [{text = "a", done = true}, {text = "b", done = false}], "todos cleaned")
	eq(N.counts(n), {done = 1, total = 2}, "counts")
	eq(N.sorted_todos(n), [1, 0], "open first")
	ok(N.add_todo(n, " c ") and not N.add_todo(n, "  "), "add todo")
	eq(N.from_json("not json", "x", "").todos, [], "bad json")

func beat(B: GDScript) -> void:
	var t: Array = []
	for x in [0.0, 0.5, 1.0, 1.52, 2.0, 2.49]:
		t = B.add_tap(t, x)
	eq(B.bpm_from_taps(t), 120.0, "tap 120")
	eq(B.bpm_from_taps(B.add_tap(t, 10.0)), 0.0, "long pause resets")
	eq(B.bpm_from_taps([0.0, 0.5, 1.0, 3.0, 3.5]), 120.0, "median ignores one bad gap")
	var many: Array = []
	for i in 30:
		many = B.add_tap(many, i * 0.6)
	eq(many.size(), 13, "keep last taps")
	eq(B.bpm_from_taps(many), 100.0, "tap 100")
	eq(B.beat_index(0.0, 120.0), 0, "beat 0")
	eq(B.beat_index(0.4999, 120.0), 0, "before beat 1")
	eq(B.beat_index(0.5, 120.0), 1, "beat 1")
	eq(B.beat_index(1.0, 120.0, 0.25), 1, "offset")
	eq(B.beat_in_bar(5, 4), 1, "in bar")
	eq(B.beat_in_bar(-1, 4), 3, "in bar negative")
	eq(B.relative_key("A minor"), "C major", "relative of A minor")
	eq(B.relative_key("D# major"), "C minor", "relative of D# major")
	eq(B.relative_key("x"), "", "relative bad")
	eq(B.scale_bpm(70.0, 2.0), 140.0, "double")
	eq(B.scale_bpm(200.0, 2.0), 200.0, "double out of range")
	eq(B.click_pcm(1000.0).size(), 44100 * 45 / 1000 * 2, "click bytes")

func samples(S: GDScript) -> void:
	eq(S.norm_tags("Drum, kick  808,,Lo-Fi, drum"), ["drum", "kick 808", "lo-fi"], "tags")
	ok(S.playable("a.WAV") and not S.playable("a.flac") and S.importable("a.flac") and not S.importable("a.exe"), "playable")
	var idx: Dictionary = S.sync('{"items":{"kick.wav":{"tags":["Drum","drum"],"bpm":0,"key":"C minor","added":5},"gone.wav":{"tags":[]}}}', ["kick.wav", "new.mp3"], 100.0)
	eq(idx.items.keys().size(), 2, "sync drops missing files")
	eq(idx.items["kick.wav"], {tags = ["drum"], bpm = null, key = "C minor", added = 5.0}, "sync keeps data")
	eq(idx.items["new.mp3"].added, 100.0, "sync adds new")
	var list: Array = S.entries(idx)
	eq(list[0].file, "new.mp3", "newest first")
	list[1].bpm = 128.0
	eq(S.search(list, "kick").size(), 1, "search name")
	eq(S.search(list, "c min").size(), 1, "search key")
	eq(S.search(list, "128").size(), 1, "search bpm")
	eq(S.search(list, "", "drum").size(), 1, "filter tag")
	eq(S.search(list, "new", "drum").size(), 0, "tag and query")
	eq(S.all_tags(list), ["drum"], "all tags")
	eq(S.sync("broken", ["a.wav"], 1.0).items.size(), 1, "bad index")

func ab(A: GDScript) -> void:
	eq(A.match_gains(-14.0, -9.0), {a_db = 0.0, b_db = -5.0, diff = 5.0, ok = true}, "turn reference down")
	eq(A.match_gains(-8.0, -14.0), {a_db = -6.0, b_db = 0.0, diff = -6.0, ok = true}, "turn mix down")
	eq(A.match_gains(null, -14.0).ok, false, "not measured")
	eq(A.diff_key(0.2), "refAb.diff.same", "same")
	eq(A.diff_key(3.0), "refAb.diff.bLouder", "b louder")
	eq(A.diff_key(-3.0), "refAb.diff.aLouder", "a louder")
	eq(A.clock(125.7), "2:05", "clock")
