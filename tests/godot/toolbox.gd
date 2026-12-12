# E2E "Toolbox": 6 module mới + Karaoke nâng cấp. Chạy qua tests/e2e/toolbox.ts. Ảnh: tests/e2e/out/3*.png, 4*.png
extends "driver.gd"

var fx := ""
var home := ""

func _ready() -> void:
	setup()
	fx = OS.get_environment("KAMI_E2E_FIXTURES")
	home = OS.get_environment("KAMI_E2E_HOME")
	await run()
	finish()

## Chọn mục thứ i của hộp chọn (ui.select) có OptionButton tên name.
func choose(name: String, i: int) -> void:
	var ob := await wait_for(name) as OptionButton
	if ob:
		ob.select(i)
		ob.item_selected.emit(i)
		await frames()

func label_text(name: String) -> String:
	var n := find(name)
	return (n as Label).text if n is Label else ""

func run() -> void:
	await wait_text("Data folder")
	await click("setup_start")
	await click("auth_createAccount")
	await wait_for("auth_email")
	await type_in("auth_email", "demo@example.com")
	await type_in("auth_username", "kami_demo")
	await type_in("auth_password", "demo1234")
	await type_in("auth_password2", "demo1234")
	await type_in("auth_pin", "258014")
	await click("createAccount")
	await wait_for("menu_home")
	await wait(0.8)
	for id in ["audio-tools", "tempo-key", "sample-library", "lyrics-pad", "project-notes", "reference-ab"]:
		var m: Variant = Modules.get_module(id)
		check(m != null and str(m.error) == "" and not m.routes.is_empty(), "module loads: " + id)
	await shot("30-home-toolbox")
	await audio_tools()
	await tempo_key()
	await samples()
	await lyrics_pad()
	await project_notes()
	await reference_ab()
	await karaoke()
	await compact()

func audio_tools() -> void:
	Router.go("audio-tools/home")
	Ui.e2e_pick.append(fx.path_join("mix.wav") + "|" + fx.path_join("loop.wav"))
	await click("tools_add")
	await wait_for("file_mix_wav")
	await click("file_mix_wav")
	await click("tools_run")
	check(await wait_text("LUFS (loudness)", 30.0), "loudness measured")
	check(await wait_text("quiet", 5.0), "advice shown")
	await shot("31-audio-measure")
	await choose("audioTools_op", 1)
	await click("tools_run")
	check(await wait_text("Saved: mix-norm.wav", 40.0), "normalized file saved")
	check(await wait_text("now about -14 LUFS", 2.0), "normalize result explained")
	await shot("32-audio-normalize")
	await click("file_loop_wav")
	await choose("audioTools_op", 3)
	await click("tools_run")
	check(await wait_text("Saved: loop-trim.wav", 30.0), "silence trimmed")
	await choose("audioTools_op", 2)
	await click("tools_run")
	check(await wait_text("Saved: loop-trim.mp3", 30.0), "converted to mp3")
	check((Studio.dock.files as Array).size() >= 2, "recent results offered in the Dock")

func tempo_key() -> void:
	Router.go("tempo-key/home")
	await wait_for("tap_btn")
	for i in 6:
		await click("tap_btn")
		await wait(0.5)
	var b := float(label_text("tap_bpm"))
	check(b > 100.0 and b < 140.0, "tap tempo near 120 (%s)" % label_text("tap_bpm"))
	await click("tap_use")
	Ui.e2e_pick.append(fx.path_join("loop.wav"))
	await click("analyze_pick")
	var use := await wait_for("use_file_bpm", 40.0)
	check(use != null, "file analyzed")
	check(await wait_text("120.", 1.0), "file BPM is 120")
	await click("metro_start")
	await wait(1.2)
	await shot("33-tempo-key")
	await click("metro_start")

func samples() -> void:
	Router.go("sample-library/home")
	Ui.e2e_pick.append(fx.path_join("loop.wav") + "|" + fx.path_join("kick.flac"))
	await click("samples_add")
	check(await wait_for("send_kick", 30.0) != null, "flac sample converted and added")
	await wait_for("send_loop")
	await click("tags_loop")
	await type_in("tags_input", "Drums, loop, 120")
	await click("tags_save")
	await wait(0.4)
	await click("analyze_loop")
	check(await wait_text("120 BPM", 30.0), "sample BPM found")
	await click("play_loop")
	await wait(0.3)
	await shot("34-samples")
	await type_in("sample_search", "drums")
	await wait(0.3)
	check(find("send_kick") == null and find("send_loop") != null, "search filters by tag")
	check((Studio.dock.files as Array).size() == 1 and str(Studio.dock.files[0].name) == "loop", "filtered samples go to the Dock")
	await type_in("sample_search", "")

func lyrics_pad() -> void:
	Router.go("lyrics-pad/home")
	await click("pad_new")
	await type_in("pad_new_name", "My Song")
	await click("pad_create")
	await wait_for("pad_text")
	await type_in("pad_text", "# Verse 1\n[C]Sing along with [G]Kami\n[Am]Every word lights [F]up\n\n# Chorus\n[F]Right on the [G]beat\nUntil the very end\n")
	await wait(1.2)
	check(await wait_text("4 lines · 16 words · 2 sections", 2.0), "lyrics stats")
	await click("pad_up")
	await wait(0.3)
	check((find("pad_text") as TextEdit).text.contains("[C#]Sing"), "chords transposed")
	await shot("35-lyrics-pad")
	await click("pad_send")
	check(await wait_for("karaoke_lyrics_text", 10.0) != null, "lyrics sent to a new Karaoke song")
	check(DirAccess.dir_exists_absolute(home.path_join("Karaoke/My Song")), "karaoke song folder made")
	await shot("36-karaoke-from-pad")

func project_notes() -> void:
	Router.go("project-notes/home")
	await wait_for("notes_text")
	await type_in("notes_text", "General ideas: brighter drums")
	await shot("37-project-notes-general")
	# giả lập BandLab mở project "Night Drive"
	Hub.project = {id = "rev-42", name = "Night Drive"}
	Hub.project_changed.emit(Hub.project)
	await wait(0.6)
	check(await wait_text("Night Drive", 3.0), "notes follow the open BandLab project")
	await type_in("notes_text", "Mix notes: vocal too loud in chorus")
	await type_in("todo_new", "Re-record chorus vocals")
	await click("todo_add")
	await type_in("todo_new", "Export stems")
	await click("todo_add")
	var t := await wait_for("todo_0") as Button
	if t:
		t.button_pressed = true
	await wait(1.2)
	check(await wait_text("1/2 done", 2.0), "todo ticked")
	check(await wait_text("General notes", 2.0), "other projects listed")
	await shot("37b-project-notes")
	check(FileAccess.file_exists(home.path_join("Project Notes/Projects/rev-42.json")), "notes saved per project")
	Hub.project = {}
	Hub.project_changed.emit(Hub.project)

func reference_ab() -> void:
	Router.go("reference-ab/home")
	Ui.e2e_pick.append(fx.path_join("mix.wav"))
	await click("pick_a")
	check(await wait_text("LUFS", 30.0), "A measured")
	Ui.e2e_pick.append(fx.path_join("ref.mp3"))
	await click("pick_b")
	check(await wait_text("louder than your mix", 30.0), "loudness difference explained")
	await click("ab_play")
	await click("ab_b")
	await wait(0.5)
	check(await wait_text("Listening to B", 2.0), "switched to B")
	await shot("38-reference-ab")
	await click("ab_play")

func karaoke() -> void:
	Router.go("karaoke/song", {song = "Demo Song"})
	await click("ktab_media")
	await click("karaoke_vocal")
	check(await wait_text("Play the instrumental", 30.0), "instrumental made")
	await click("karaoke_mp4")
	var mp4 := home.path_join("Karaoke/Demo Song/Exports/Demo Song.mp4")
	var t0 := Time.get_ticks_msec()
	while not FileAccess.file_exists(mp4) and Time.get_ticks_msec() - t0 < 60000:
		await wait(0.5)
	await wait(1.5)
	check(FileAccess.file_exists(mp4), "karaoke MP4 exported")
	await shot("39-karaoke-media")
	await click("ktab_display")
	await click("karaoke_stream_btn")
	var w := await wait_for("karaoke_stream") as Window
	check(w != null, "stream window open")
	if w:
		await wait(0.8)
		await shot_window(w, "40-karaoke-stream")
		w.close()

## Cửa sổ hẹp (1/3 màn hình): các trang module không tràn.
func compact() -> void:
	get_window().size = Vector2i(455, 800)
	await wait(0.8)
	for p in [["audio-tools/home", "41-compact-audio-tools"], ["tempo-key/home", "42-compact-tempo-key"], ["lyrics-pad/pad", "43-compact-lyrics-pad"], ["reference-ab/home", "44-compact-reference-ab"]]:
		Router.go(p[0], {name = "My Song.txt"})
		await wait(0.8)
		await shot(p[1])
	get_window().size = Vector2i(1366, 800)
	await wait(0.5)
