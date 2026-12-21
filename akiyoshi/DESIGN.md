# Mine-Akiyoshidai Deep Time: thiết kế dự án

Ứng dụng web cho Mine秋吉台ジオパーク, giải thích quá trình hình thành 秋吉台, từ khi mảng đại dương sinh ra (khoảng 380 triệu năm trước) đến cánh đồng doline ngày nay. Ứng dụng có hai chế độ: **câu chuyện** (theo pamphlet của Geopark) và **sandbox** (khách tự chơi với vật lý thật). Chạy trên iPad (Safari) và trên máy tính, host trên GitHub Pages.

## 1. Nguồn nội dung (bắt buộc bám theo)

- **Pamphlet chính thức**「美祢大人パンフレット」(file PDF người dùng gửi):
  - Trang PDF 8 (pamphlet tr.12–13)「白の世界: サンゴ礁から石灰岩へ」.
  - Trang PDF 9 (tr.14–15)「白の世界のひみつ」.
  - Trang PDF 10 (tr.16–17)「約2億3000万年前」.
  - Trang PDF 11 (tr.18–19)「黒の世界」.
  - Trang PDF 12 (tr.20–21)「約9000万年前」.
  - Trang PDF 13 (tr.22–23)「赤の世界」.
- **Mô hình pamphlet dùng (Wakita):**
  - Điều kiện A: đá vôi bị tách khỏi núi lửa ngầm ở sâu trong 付加体 (付加体深部で海底火山から切り離される), rồi trồi dần lên dọc 巨大分岐断層 (順序外スラスト). Đây là mô hình chính cần thể hiện.
  - Điều kiện B: vật nhẹ (海台, 島弧) bị kéo vào làm hút chìm dừng lại, núi lửa ngầm thôi chìm, hút chìm mới bắt đầu ở phía biển.
- **Nguồn học thuật:**
  - Wakita (2023), 山口学研究 3: "世界最大級の海底火山の衝突". Lưu ý: cơ chế lộn ngược tầng đá vẫn còn tranh luận.
  - Wakita et al. (2018), Heliyon.
  - Tài liệu Ramsar của Bộ Môi trường: san hô khoảng 340–260 triệu năm trước, phát triển khoảng 80 triệu năm, va chạm và 付加, nâng lên gần mặt đất ít nhất vài triệu năm trước.
  - GSJ 地質ニュース: cao nguyên khoảng 17 × 8 km; 300–400 doline có đường kính trên 30 m.

## 2. Các chương

| # | Thời điểm | Nội dung (pamphlet) | View | Vật lý |
|---|---|---|---|---|
| 1 | 380 → 340 triệu năm | 海嶺 sinh mảng; mảng nguội và dày dần; hotspot tạo 海底火山; san hô | 2D | Làm nguội mảng: độ sâu đáy biển ∝ √tuổi |
| 2 | 340 → 260 triệu năm | Mảng chìm, san hô mọc lên kịp nên sống khoảng 80 triệu năm (Hawaii khoảng 30 triệu năm) nhờ đi qua vùng gần xích đạo | 2D và bản đồ cổ địa lý | Tốc độ mọc san hô so với tốc độ chìm, phụ thuộc nhiệt độ nước theo vĩ độ |
| 3 | khoảng 260 triệu năm | Va chạm, 付加体; điều kiện A/B; デコルマ; 海溝充てん堆積物; tầng đá lộn ngược | 2D sandbox DEM | DEM: đứt gãy tự sinh (xem spike/dem/REPORT.md) |
| 4 | 250 → 230 triệu năm | Đại tuyệt chủng; 付加体 lên thành đất liền, bị bào phẳng; sông hồ lắng 美祢層群; rừng dương xỉ (sau thành than); 北中国–南中国 va chạm tạo núi | 2D sang 3D | Engine Deep Time: nâng lên, xói mòn, bồi lắng |
| 5 | khoảng 90 triệu năm | Super plume, 破局噴火; magma: đá vôi thành 大理石, skarn đồng ở 長登, than thành 無煙炭 | 2D | Khuếch tán nhiệt quanh khối magma |
| 6 | Đệ Tứ | Đứt gãy làm đất lệch, lộ mỏ đồng và than (mặt cắt 桃ノ木–於福–秋吉台–長登–綾木) | 3D | Khối nâng/hạ dọc đường đứt gãy (bản đồ uplift dạng bậc) |
| 7 | nay | Karst, doline, 秋芳洞, 帰り水 | 3D và địa hình thật GSI | Đã có: cảnh "Akiyoshidai dolines" |

## 3. Kiến trúc

```
/index.html            khung app: thanh thời gian 380 triệu năm → nay, chọn chương, ngôn ngữ JA/VI/EN, chế độ câu chuyện/sandbox
/js/timeline.js        trạng thái chung (thời gian, chương, ngôn ngữ), phụ đề
/js/section2d/         renderer mặt cắt (Canvas2D) và các mô hình: cooling.js, reef.js, heat.js
/js/dem/               DEM worker (Web Worker), preset Akiyoshi
/js/terrain3d/         engine Deep Time tách thành module (WebGL2), scene loader, fault blocks
/js/gsi-dem.js         đọc 標高タイル lúc chạy (xem spike/gsi)
/i18n/{ja,vi,en}.json  toàn bộ chữ hiển thị
```

- **Chuyển cảnh 2D ↔ 3D:** mặt cắt 2D là mặt **Cut** của khối 3D, cùng hướng và cùng bảng màu đá. Khi chuyển chương 3 sang 4: camera 3D bắt đầu đúng góc nhìn ngang của mặt cắt (cut bật, góc ngẩng 0), rồi xoay lên nhìn chéo và tắt cut. Chiều ngược lại cũng vậy.
- **Bảng màu (theo pamphlet):**
  - Mảng đại dương: tím #a99ac8
  - Bazan: xanh lá #3f8f4a
  - Chert: cam #e8902f
  - 付加体/sa thạch–đá bùn: be #d9b98a
  - Đá vôi: xanh nhạt #9ec3e6
  - Biển: #bfe3ee
  - Magma: đỏ
  - 美祢層群: hồng
- **Hiệu năng iPad:** DEM chạy trong Worker; tự giảm số hạt nếu dưới 30 khung hình/giây. Engine 3D dùng lưới 384 trên thiết bị cảm ứng (đã có sẵn).
- **Giới hạn hosting:**
  - Artifact claude.ai chặn fetch tới host khác, nên địa hình GSI chỉ chạy được trên GitHub Pages.
  - GSI: đọc ô bản đồ thời gian thực thì không cần xin phép, chỉ ghi nguồn. Không phân phối file DEM đã xử lý khi chưa kiểm tra thủ tục.
- **Trung thực:** phần nào là vật lý, phần nào là minh họa phải ghi trong mục About và trên chính chương đó. Năm và kích thước chỉ mang tính tượng trưng. Điểm còn tranh luận phải nói rõ.

## 4. Giai đoạn

| GĐ | Nội dung | Ước tính (đơn vị = công làm cảnh doline) |
|---|---|---|
| 0 | Thử nghiệm: DEM (spike/dem), GSI (spike/gsi), thiết kế này | 1–2 |
| 1 | Khung app, chương 1–2. **Xong 2026-12-18** | 1,5 |
| 2 | Chương 3: DEM sandbox (theo kết luận GĐ 0). **Xong 2026-12-21** | 2–4 |
| 3 | Chương 4: nối 2D sang 3D | 1 |
| 4 | Chương 5–6 | 2 |
| 5 | Chương 7, địa hình thật, chế độ kiosk, hoàn thiện | 2 |

## 5. Phân công model

- **Opus:** kiến trúc, DEM, shader, ghép nối, gỡ lỗi khó.
- **Sonnet:** UI các chương, phụ đề và bản dịch, script test; kiểm tra độc lập nội dung so với pamphlet (dùng agent mới).
- **Haiku:** chạy test hàng loạt, chụp màn hình, đo hiệu năng, kiểm tra link.
- Mỗi giai đoạn mở một chat mới, bắt đầu bằng HANDOFF.md, để tiết kiệm quota.
