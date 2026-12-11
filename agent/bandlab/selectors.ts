// MỌI tên BandLab mà KamiAIO dựa vào nằm ở đây (dịch vụ AngularJS, tên trạng thái Studio).
// BandLab đổi giao diện → chỉ sửa file này. Thiếu tên nào thì page script báo "broken" (Dock ẩn, app báo
// "BandLab đã đổi giao diện"). Lấy từ mã BandLab (xem agent/README.md).
export const BL = {
  /** dịch vụ AngularJS */
  services: {
    state: 'EditorState', // crTime, isPlaying
    revision: 'EditorRevision', // current.tracks, current.metronome.bpm
    importer: 'EditorImporter', // importFile({file, name, time})
    playback: 'EditorPlayback', // togglePlay(), pausePlay()
    player: 'EditorPlayer', // setPlaybackPosition(sec)
    router: '$state', // current.name
    root: '$rootScope', // $applyAsync()
  },
  /** $state.current.name của trang Studio */
  studioState: 'mixEditor',
  /** đường dẫn trang Studio (dự phòng khi không đọc được $state) */
  studioPath: '/studio',
  /** tham số URL mang mã project (thử lần lượt); không có thì lấy đoạn sau /studio/ */
  projectParams: ['revId', 'songId', 'projectId'],
  /** đuôi tiêu đề trang cần bỏ để ra tên project ("Tên bài | BandLab Studio") */
  titleSuffix: '\\s*[|\\-–—]\\s*BandLab.*$',
} as const;

/** các dịch vụ bắt buộc phải có ở trang Studio */
export const REQUIRED_SERVICES: readonly string[] = Object.values(BL.services);
