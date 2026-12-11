# app/shared — GDScript thuần
Không autoload, không giao diện: `validate.gd` (email, tên, mật khẩu, PIN), `version.gd` (VERSION do `tools/bump.ts` sửa,
so sánh x.y.z), `files.gd` (FileSpace: mỗi module một thư mục `<data_dir>/<Tên>/`, chặn `..`), `layout.gd` (bố cục cửa sổ: app px thật,
BandLab DIP, thanh nổi, hai màn hình). Test: `tests/godot/unit.gd`.
