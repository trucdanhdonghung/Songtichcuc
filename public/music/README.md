# Nhạc nền

Mọi bản nhạc phải được khai báo trong `catalog.json` kèm giấy phép. Engine chỉ dùng nhạc có trong danh mục.

- `ambient-pad-01`: nhạc tự tổng hợp bằng FFmpeg, giấy phép `self-generated`. File được tạo lại mỗi lần build.
- Thêm nhạc của bạn: đặt file `.mp3` vào `public/music/` rồi thêm một mục vào `catalog.json`:
  - `license`: `owned` (tự sáng tác), `licensed` (đã mua; ghi bằng chứng vào `notes`), `cc0` hoặc `public-domain` (bắt buộc có `source_url`).
  - Không dùng nhạc tải trôi nổi, nhạc có bản quyền chưa mua, hay nhạc trích từ video khác.
- Đổi nhạc cho một video: sửa `music.track` trong storyboard.
