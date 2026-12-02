# Ghi công các style video

Các preset style trong `src/styles/presets.ts` (trừ `cinematic-doc` là style riêng của kênh)
**phỏng theo ý tưởng hình ảnh** của các style trong thư viện:

> **Lemo-Opuscar** by Lemomo (LemoLab) — https://github.com/lemomo-ai/lemo-opuscar
> Mã nguồn và dữ liệu: MIT License · Tài liệu (STYLE.md, prompt): CC BY-NC 4.0 kèm quyền bổ sung
> cho phép dùng tài liệu để làm phim của chính mình, kể cả thương mại.

## Dự án này đã dùng gì từ thư viện

| Dùng | Cách dùng | Giấy phép |
|---|---|---|
| Tên, slug, nhóm, công dụng của 99 style (`web/styles/catalog.json`) | Trích dữ kiện từ `styles/*/style.json` và bảng chỉ mục `styles/README.md` | MIT (xem thông báo bên dưới) |
| Ý tưởng hình ảnh của 16 style (bảng màu, kiểu tram/chấm, nhịp quay tay, khung chiếu…) | Đọc đặc tả rồi **tự viết lại** thành thông số + mã SVG/CSS cho footage dọc 9:16 | Quyền bổ sung của tài liệu: được đọc, làm theo để làm phim của mình |

**Không** có trong repo này: văn bản STYLE.md, mã demo, poster, ảnh tĩnh, phụ đề, giọng đọc hay
nhạc của thư viện. Nhân vật Clawd và 6 đoạn lời đọc TTS bị thư viện loại trừ khỏi giấy phép — không dùng.

## Bảng đối chiếu preset ↔ style gốc

| Preset | Style gốc (Lemo-Opuscar) |
|---|---|
| `silent-film` | 1920s Silent Film · 1920s 默片 |
| `newsreel` | 1920s Newsreel · 1920s 新闻影片 |
| `kino-montage` | Constructivist Montage · 构成主义蒙太奇 |
| `city-symphony` | City Symphony · 城市交响曲 |
| `tilt-shift` | Tilt-Shift Miniature · 移轴微缩 |
| `camcorder-tape` | Liminal Found Footage · 后室录像带 |
| `one-bit-dither` | 1-bit Dither · 1-bit 点阵 |
| `halftone-dossier` | Halftone Dossier · 网点档案 |
| `risograph` | Risograph Print · 孔版印刷 |
| `pop-art` | Pop Art · 波普艺术 |
| `thermal-camera` | Thermal Camera · 热成像 |
| `ink-wash` | Chinese Ink Wash · 中国水墨 |
| `watercolor` | Watercolor Brush · 水彩笔刷 |
| `woodcut` | Woodcut Print · 木刻版画 |
| `engraving` | Copperplate Engraving · 铜版画 |
| `scratch-film` | Scratch Film · 胶片直刻 |

Preset là bản phỏng theo cho footage quay thật, **không phải** bản dựng đầy đủ của style gốc
(style gốc thường vẽ toàn bộ hình bằng code, có nhân vật, chữ, âm thanh riêng).

## Video làm ra

Theo LICENSE của thư viện, phim bạn làm ra thuộc về bạn, dùng thương mại được và **không bắt buộc**
ghi công. Nếu muốn ghi công (ví dụ trong mô tả video), dùng:

> Style phỏng theo Lemo-Opuscar by Lemomo (LemoLab) — github.com/lemomo-ai/lemo-opuscar

Hai style do cộng đồng đóng góp — **Memphis Diorama** (EianLu) và **Crayon World 3D** (2nd1st) —
chưa có preset; nếu làm phim riêng bằng hai style này, ghi thêm tên tác giả.

## Thông báo MIT (cho dữ liệu trích từ style.json)

```
Copyright (c) 2026 SecondFirst Pty Ltd, trading as LemoLab (Lemo-Opuscar, created by Lemomo)

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
associated documentation files (the "Software"), to deal in the Software without restriction,
including without limitation the rights to use, copy, modify, merge, publish, distribute,
sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or
substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT
NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES
OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```
