# Footage của chủ kênh

Đặt ảnh/video bạn **tự quay, tự chụp hoặc đã được cấp phép** vào thư mục này (vd `public/footage/user/<video_id>/s03.mp4`).

Gán cho cảnh qua giao diện web (mục Asset của video) hoặc lệnh:
`npm run ngam -- assets:add <video_id> s03 public/footage/user/<video_id>/s03.mp4 --license owned --author "Tên bạn"`

Định dạng: MP4/MOV/WebM (H.264 là tốt nhất) hoặc JPG/PNG/WebP; cạnh ngắn ≥ 720 px; ưu tiên khung dọc 9:16.
Không commit file quá lớn (> 50 MB) — hãy nén trước.
