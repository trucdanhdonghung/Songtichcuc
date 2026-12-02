---
name: ngam-reels
description: Biến một bài viết của kênh "Ngẫm chuyện đời – chuyện mình" thành lời đọc + storyboard cho Cinematic Video Engine (Remotion). Dùng khi chủ kênh nói "làm reels từ bài <file>", "biên tập lời đọc video", "sửa storyboard", hoặc cần chuẩn bị một video Reels đến trước GATE 1.
---

# Làm Reels từ bài viết

Đọc `CLAUDE.md` (mục 1 và 8) trước. Kết quả của skill này dừng **trước GATE 1**: chủ kênh tự duyệt.

## Các bước

1. **Tạo bản nháp**
   `npm run ngam -- prepare content/posts/<bài>.md`
   → `production/scripts/<id>.narration.md` (nháp trích ý tự động — gần như luôn cần biên tập).

2. **Biên tập lời đọc** (phần quan trọng nhất). Sửa trực tiếp narration.md:
   - Mỗi đoạn (cách một dòng trống) = một cảnh; 5–8 cảnh.
   - Tổng ~100–135 âm tiết (lời đọc 34–47 giây → video 45–60 giây sau khi cộng ngừng nghỉ + lời kết).
   - Cảnh 1 là **hook** đời thường, cụ thể, gợi hình (không hỏi tu từ kiểu giật gân).
   - Câu ngắn, viết để *nghe*: tránh ngoặc, viết tắt, số liệu; tránh từ dễ đọc sai.
   - Đoạn cuối là thông điệp của bài (giữ ý, có thể gọn lại).
   - Giữ giọng văn CLAUDE.md: nhẹ nhàng, không dạy đời; xưng "mình / bạn / chúng ta".
   - Không trích nguyên văn câu nói/lời bài hát/đoạn sách của người khác.

3. **Dựng storyboard**: `npm run ngam -- storyboard <id>`
   Kiểm tra dòng "video dự kiến ~Ns" phải nằm trong 45–60.

4. **Rà storyboard** (`production/storyboards/<id>.storyboard.json`), sửa từng cảnh nếu cần:
   - `visual.description`: cảnh quay đời thường, ánh sáng tự nhiên, có người thật nhưng không cần lộ mặt; tránh hình "stock" bóng bẩy.
   - `visual.search_query`: tiếng Anh, 3–6 từ, cụ thể (vd `woman waiting at dinner table looking at door`).
   - `camera`: push-in / pull-out / pan-left / pan-right / pan-up / pan-down / parallax / static — xen kẽ, chậm.
   - `transition`: cảnh 1 luôn `cut`; giữa các cảnh `crossfade`; `dip-to-black` cho chỗ chuyển ý lớn hoặc trước thông điệp.
   - `style`: mặc định `cinematic-doc`. Chỉ đổi khi chủ kênh yêu cầu (`npm run ngam -- style <id> <style>`; danh sách: `npm run ngam -- styles`). Có thể gợi ý 1–2 style hợp chủ đề, nhưng chủ kênh quyết.
   - **Không** sửa khối `asset` trong storyboard (được đồng bộ từ asset-manifest).

5. **Asset**: `assets:search` (cần PEXELS_API_KEY) hoặc để chủ kênh gán footage riêng; `assets:placeholder` chỉ để thử.
   Không tự điền nguồn/giấy phép. Không tải hình từ nguồn khác Pexels.

6. **Kiểm tra**: `npm run ngam -- validate` và `npm run ngam -- status <id>`.

7. **Báo chủ kênh**: video đã sẵn sàng cho GATE 1, kèm thời lượng dự kiến, số cảnh dùng footage giữ chỗ, giả định đã dùng.
   **Dừng ở đây.** Không chạy `ngam approve`, không tạo file trong `content/approved/`.
