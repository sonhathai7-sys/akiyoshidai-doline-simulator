# Ghi chú bàn giao: Mine-Akiyoshidai Deep Time

Dán file này cùng DESIGN.md vào đầu một chat mới hoặc một phiên Claude Code.

## Bối cảnh
- Người dùng: CIR tại Mine秋吉台ジオパーク. Trò chuyện bằng tiếng Việt; nội dung cho khách gồm tiếng Nhật, Việt và Anh.
- Mục tiêu: ứng dụng web giải thích quá trình hình thành 秋吉台, có hai chế độ: câu chuyện theo pamphlet và sandbox vật lý. Chạy trên iPad. Thiết kế đầy đủ xem DESIGN.md.
- Nội dung phải bám pamphlet「美祢大人パンフレット」, trang PDF 8–13, theo mô hình Wakita: đá vôi bị tách ở sâu trong 付加体 rồi trồi lên theo 巨大分岐断層 (順序外スラスト).

## Đã có
- `reference/deep-time-doline.html`: simulator Deep Time (WebGL2, một file) đã thêm cảnh "Akiyoshidai dolines". Doline tự hình thành do hòa tan đá vôi. Các thông số karst nằm trong object `SC` có `id:'a'`.
  - Đã kiểm tra ở lưới 256 và 512: khoảng 30 doline sau khoảng 520.000 năm mô phỏng.
  - Đã đưa lên GitHub qua Claude Code trên máy người dùng (repo mới, không phải các repo đã public sẵn).
- `spike/dem/`: prototype DEM sandbox kèm REPORT.md.
- `spike/gsi/`: loader 標高タイル của GSI kèm REPORT.md.

## Cách test headless (container không có GPU)
Chrome headless dùng SwiftShader: `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist`. Ví dụ xem `reference/headless-test-example.js`. Engine 3D tự xuống lưới 256 khi chạy trên SwiftShader. Muốn test lưới 512 thì gọi `__dt.grid(512)`.

## Việc tiếp theo
Xem mục "Kết luận giai đoạn 0" bên dưới, rồi làm giai đoạn 1 theo DESIGN.md §4.

## Kết luận giai đoạn 0 (2026-12-18)

### DEM (spike/dem/REPORT.md)
Kết luận: chọn **vật lý có dẫn hướng**.
- **Đá vôi bị cắt rời khỏi núi lửa ngầm:** tự xảy ra, ổn định, 32/36 lần chạy. Điều kiện là liên kết đá vôi–bazan ≤ 30.
- **Trồi lên:** tự xảy ra nhưng chỉ khiêm tốn, và là do vật liệu bị nhồi bên dưới (underplating). Có trầm tích lấp rãnh dày (sed 18) thì 3/3 lần trồi lên, trung bình +1,8 H. Khi thêm đứt gãy phân nhánh "dẫn hướng" (một dải bị làm yếu trước) thì đạt +2,5 đến +3,0 H. Nút "Akiyoshi preset" đã có trong prototype.
- **Lộn ngược tầng đá:** không tự xảy ra lần nào (0/51 lần chạy). Bản đầy đủ phải viết kịch bản: đóng băng khối đá vôi thành vật rắn, lật 120–180° trong khi DEM xung quanh vẫn chạy, rồi trả lại cho DEM.
- **Hiệu năng:** 4.000–6.000 hạt chạy trong Web Worker, khoảng 50–60 khung hình/giây trên container CPU 2 lõi. Chưa đo trên iPad thật.
- **Việc cần làm:**
  - Kích hoạt đứt gãy phân nhánh theo trạng thái của khối đá vôi (thay vì theo mốc travel 450).
  - Thay backstop cứng bằng backstop biến dạng được.
  - Cho trầm tích chảy vào liên tục để giảm khoảng 35% số hạt.
  - Thêm camera/zoom.
- Prototype dùng thử: artifact "Akiyoshi accretion sandbox (prototype)".

### GSI (spike/gsi/REPORT.md)
- `gsi-dem.js` đọc tile dem_png lúc chạy, giải mã RGB → mét, ghép tile, lấp chỗ thiếu dữ liệu. Có địa hình tổng hợp làm phương án dự phòng. Đã test với tile giả.
- Đề xuất dem_png ở zoom 14: một ô 20 km cần 121 tile, độ phân giải khoảng 39 m/pixel. Muốn thấy doline thì cần thêm một ô phóng to dùng DEM5A.
- **Chưa kiểm chứng:** CORS của cyberjapandata.gsi.go.jp, vì container bị proxy chặn. Phải thử trên iPad hoặc máy thật qua GitHub Pages: trang hiển thị "source: gsi" là đạt.
- Không chạy được trong artifact claude.ai (CSP chặn fetch), chỉ chạy được trên GitHub Pages.

### Việc tiếp theo
1. Người dùng thử prototype DEM trên iPad, báo lại fps và cảm nhận.
2. Push thư mục dự án lên repo, bật Pages, thử `spike/gsi/index.html` trên iPad để kiểm tra CORS.
3. Bắt đầu giai đoạn 1 (DESIGN.md §4): khung app và chương 1–2.

## Giai đoạn 1 (2026-12-18): xong
- `app/`: khung app phong cách Deep Time, gồm chương 1 (mảng sinh ra, núi lửa ngầm) và chương 2 (rạn san hô vượt đại dương).
  - Có chế độ câu chuyện và chế độ thử nghiệm, 3 ngôn ngữ JA/VI/EN.
  - Chạy: `python3 -m http.server` trong `app/`. Test: `node tests/run.js` (340/340 đạt).
- Nội dung: `app/content/brief.md`, tóm tắt từ pamphlet trang PDF 8–10. Pamphlet không có số liệu nào về độ cao, độ dày, vĩ độ.
- Mô hình đã hiệu chỉnh:
  - Tuyến Akiyoshi: rạn sống 80 triệu năm, tạo khoảng 1.600 m đá vôi. Con số này là kết quả của mô hình, Geopark cần kiểm tra lại.
  - Tuyến kiểu Hawaii: rạn chết đuối sau 30 triệu năm.
- Cách gắn một chương mới vào khung: xem `app/BUILD_NOTES.md` (mục cuối) và `js/chapters/index.js`.
- Bản xem thử: artifact "Mine-Akiyoshidai Deep Time: how Akiyoshidai was made".
- Việc tiếp theo: giai đoạn 2, đưa DEM sandbox (spike/dem) vào làm chương 3 theo hợp đồng chương. Hướng đã chọn là vật lý có dẫn hướng (xem phần kết luận giai đoạn 0).

## Giai đoạn 2 (2026-12-21): xong
- `app/js/chapters/ch3.js` và `app/js/dem/`: chương 3, va chạm và 付加体, 260 → 250 triệu năm. 7 cảnh câu chuyện và chế độ thử nghiệm, đủ JA/VI/EN.
- **Vật lý viết lại theo Wakita (2018, 2023)**, không dùng nguyên prototype. Prototype cắt đá vôi ngay ở rìa rãnh và giữ lại cả núi lửa. Bản mới:
  - Đá vôi được kéo xuống dưới 付加体 rồi デコルマ mới cắt rời; thân núi lửa chìm vào manti; chỉ một lát bazan mỏng đi cùng đá vôi.
  - Phía lục địa (backstop) là đá biến dạng được. Trầm tích chảy vào liên tục. Đứt gãy phân nhánh kích hoạt theo trạng thái của khối đá vôi, không theo mốc travel. Có xói mòn phần nhô cao và trầm tích lấp trũng sau gờ ngoài.
- **Phần dẫn hướng (ghi rõ trên màn hình và trong About):** núi lửa là khối cứng gắn với mảng; vị trí đứt gãy phân nhánh; tốc độ đá vôi đi lên; việc lật 175°. Đá xung quanh vẫn là vật lý. Để tự chạy thì đá vôi ở lại dưới sâu và không lật.
- **Câu chuyện phát bản ghi** `app/data/ch3-story.json` (3,8 MB; 1,2 MB khi máy chủ nén gzip), nên nhảy cảnh tức thì và ai cũng thấy đúng cảnh mà phụ đề mô tả. Sửa vật lý xong phải tạo lại: `cd app && node tools/bake.mjs`.
- **Thử nghiệm tính trực tiếp** trong Web Worker. Các kết cục: đá vôi lên gần mặt đất / mất vào manti (dính quá chặt) / ở lại dưới sâu (tắt đứt gãy) / núi lửa kẹt lại, 付加体 mới mọc phía biển (điều kiện B).
- Test: `node tests/run.js` và `node tests/collision.mjs 1,2` (kết quả trong BUILD_NOTES.md).

### Cần người dùng kiểm tra
1. **Đối chiếu chương 3 với pamphlet trang PDF 10.** Gói bàn giao không có file PDF. Phụ đề viết từ DESIGN.md, brief và các bài của Wakita. Chú ý nhất: cách gọi 巨大分岐断層, và điều kiện B (chỉ có trong chế độ thử nghiệm).
2. Chạy trên iPad thật: chưa đo tốc độ khung hình và tốc độ mô phỏng.
3. Người bản ngữ đọc lại tiếng Nhật của chương 3.

### Việc tiếp theo
Giai đoạn 3 (DESIGN.md §4): chương 4, nối 2D sang 3D. Chương 3 kết thúc với đá vôi lộn ngược, nằm nông trong 付加体, ngay dưới gờ ngoài. Đặt mặt Cut của khối 3D khớp với khung hình cảnh 7 (x từ −22 đến 240 đơn vị, mực biển y = 29,5).
