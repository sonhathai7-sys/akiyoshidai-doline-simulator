#!/usr/bin/env python3
"""Add the keys the phase-1 shell needs to i18n/{ja,vi,en}.json.

Only keys that are missing are added; existing keys are never changed.
Run again if the content files are regenerated:  python3 tests/i18n_extra.py
"""
import json, os, collections

HERE = os.path.dirname(os.path.abspath(__file__))
I18N = os.path.join(HERE, '..', 'i18n')

EXTRA = {
  'en': {
    'ui.slower': 'Slower',
    'ui.faster': 'Faster',
    'ui.step': 'Step forward',
    'ui.time': 'Time',
    'time.span': '{n} million years',
    'lbl.scale': 'heights stretched: sea ×{n}, rock ×{v}',
    'lbl.panthalassa': 'Panthalassa Ocean (パンサラッサ海)',
    'lbl.chert': 'Chert (チャート)',
    'lbl.growUp': 'Coral grows upward',
    'lbl.sinkDown': 'Plate sinks',
    'lbl.drowned': 'Drowned reef',
    'lbl.accretion': 'Accretionary complex (付加体)',
    'lbl.warm': 'Warm sea',
    'ch2.result.growth': 'Reef can grow up to about {m} m per million years',
    'ch2.result.sink': 'Sea floor sinks about {m} m per million years',
    'about.scale': 'The picture is a cross-section along the plate\'s path, with the ridge on the right and the trench on the left, as in the pamphlet. Heights are stretched: the water, the sea floor and the seamount far more than the rock below, so both can be seen; the scale bar at the lower left gives both factors. Years, sizes, speeds and latitudes are simplified.',
    'about.ch1': 'Chapter 1, computed: sea-floor depth is 2,500 m plus 350 m times the square root of the plate\'s age in millions of years, flattening toward about 6,400 m for old plate; plate thickness grows with the square root of age (thermal boundary layer) up to about 125 km; the sea floor is raised about 500 m over the hotspot. The seamount grows like the cube root of the lava erupted and is planed off at sea level when the hotspot stops feeding it. Drawn: its shape, the plume and the organisms. The dates follow the pamphlet; the plate speed (5 cm a year) is a typical value.',
    'about.ch2': 'Chapter 2, computed: the summit sinks with the cooling plate (plus the fading hotspot swell). The reef\'s best growth depends on sea temperature, and the temperature on latitude (a modern-ocean curve, as the Carboniferous and Permian are not known well enough). While growth keeps up, the reef stays at the surface and the limestone thickens; if it falls behind, less light slows it further and it drowns. Calibrated so a route near the equator lives 80 million years and a Hawaii-like route about 30. The routes and the map are illustrations: the pamphlet says only that the reef passed near the equator.',
  },
  'ja': {
    'ui.slower': '遅く',
    'ui.faster': '速く',
    'ui.step': '1コマ進む',
    'ui.time': '時間',
    'time.span': '{n}',
    'lbl.scale': '高さを強調：海 ×{n}、岩 ×{v}',
    'lbl.panthalassa': 'パンサラッサ海',
    'lbl.chert': 'チャート',
    'lbl.growUp': 'サンゴが上に成長',
    'lbl.sinkDown': 'プレートが沈む',
    'lbl.drowned': '水没したサンゴ礁',
    'lbl.accretion': '付加体',
    'lbl.warm': '暖かい海',
    'ch2.result.growth': 'サンゴ礁がのびる力：100万年に約{m}メートルまで',
    'ch2.result.sink': '海底が沈む速さ：100万年に約{m}メートル',
    'about.scale': '絵はプレートの進む道にそった断面で、パンフレットと同じく右が海嶺、左が海溝です。見やすくするため高さを強調しています（海・海底・海底火山は、その下の岩よりも大きく強調）。左下の目盛りに倍率を示します。年代・大きさ・速さ・緯度は単純化しています。',
    'about.ch1': '第1章で計算していること：海底の深さ＝2500メートル＋350メートル×√（プレートの年齢・百万年）。古いプレートでは約6400メートルに近づきます。プレートの厚さは年齢の平方根に比例して増え（熱境界層）、約125キロメートルまで。ホットスポットの上では海底が約500メートル持ち上がります。海底火山は噴出した溶岩の量の立方根で高くなり、ホットスポットから離れると山頂が海面で平らに削られます。形・プルーム・生き物は絵です。年代はパンフレットにそろえ、プレートの速さ（年5センチ）は代表的な値です。',
    'about.ch2': '第2章で計算していること：山頂は冷えていくプレートとともに沈みます（ホットスポットのふくらみが消える分も加わります）。サンゴ礁がのびる力は水温で決まり、水温は緯度で決まります（石炭紀・ペルム紀の値はよく分からないため、現在の海の曲線を使用）。成長が沈降に追いつくあいだ礁は海面にとどまり石灰岩が厚くなります。遅れると光が弱まってさらに遅れ、水没します。赤道付近の道では8000万年、ハワイ型の道では約3000万年になるよう調整しています。道すじと地図は説明のための絵で、パンフレットが述べているのは「赤道付近を通った」ことだけです。',
  },
  'vi': {
    'ui.slower': 'Chậm hơn',
    'ui.faster': 'Nhanh hơn',
    'ui.step': 'Tiến một bước',
    'ui.time': 'Thời gian',
    'time.span': '{n} triệu năm',
    'lbl.scale': 'phóng đại chiều cao: biển ×{n}, đá ×{v}',
    'lbl.panthalassa': 'Biển Panthalassa (パンサラッサ海)',
    'lbl.chert': 'Đá silic (チャート)',
    'lbl.growUp': 'San hô mọc lên',
    'lbl.sinkDown': 'Mảng chìm xuống',
    'lbl.drowned': 'Rạn đã chìm',
    'lbl.accretion': 'Khối bồi kết (付加体)',
    'lbl.warm': 'Biển ấm',
    'ch2.result.growth': 'Rạn có thể mọc tối đa khoảng {m} m mỗi triệu năm',
    'ch2.result.sink': 'Đáy biển chìm khoảng {m} m mỗi triệu năm',
    'about.scale': 'Hình vẽ là mặt cắt dọc theo đường đi của mảng, sống núi ở bên phải và rãnh đại dương ở bên trái, giống như trong sổ tay. Chiều cao được phóng đại: phần nước, đáy biển và núi lửa ngầm được kéo giãn nhiều hơn phần đá bên dưới để nhìn rõ cả hai; thước tỉ lệ ở góc dưới bên trái ghi hai hệ số này. Năm, kích thước, tốc độ và vĩ độ đã được đơn giản hóa.',
    'about.ch1': 'Chương 1, phần tính toán: độ sâu đáy biển bằng 2.500 m cộng 350 m nhân căn bậc hai của tuổi mảng (triệu năm), tiến dần về khoảng 6.400 m với mảng già; độ dày mảng tăng theo căn bậc hai của tuổi (lớp biên nhiệt), tối đa khoảng 125 km; đáy biển được nâng khoảng 500 m phía trên điểm nóng. Núi lửa ngầm cao lên theo căn bậc ba của lượng dung nham phun ra, và khi điểm nóng thôi cấp magma thì đỉnh bị sóng bào phẳng ở mặt biển. Phần vẽ minh họa: hình dạng núi, cột magma và sinh vật. Mốc thời gian theo sổ tay; tốc độ mảng (5 cm mỗi năm) là giá trị điển hình.',
    'about.ch2': 'Chương 2, phần tính toán: đỉnh núi chìm theo mảng đang nguội (cộng thêm phần phồng của điểm nóng mất dần). Sức mọc của rạn phụ thuộc nhiệt độ nước, nhiệt độ phụ thuộc vĩ độ (dùng đường cong của đại dương ngày nay vì chưa biết đủ rõ thời Than đá và Permi). Khi mọc kịp tốc độ chìm, rạn giữ ở mặt biển và đá vôi dày lên; nếu tụt lại, ánh sáng yếu đi khiến rạn càng chậm và chìm hẳn. Mô hình được hiệu chỉnh để tuyến gần xích đạo sống 80 triệu năm và tuyến kiểu Hawaii khoảng 30 triệu năm. Tuyến đường và bản đồ là minh họa: sổ tay chỉ nói rạn đã đi qua vùng gần xích đạo.',
  },
}

for lang, extra in EXTRA.items():
    p = os.path.join(I18N, lang + '.json')
    with open(p, encoding='utf-8') as f:
        d = json.load(f, object_pairs_hook=collections.OrderedDict)
    added = [k for k in extra if k not in d]
    for k in added:
        d[k] = extra[k]
    if added:
        with open(p, 'w', encoding='utf-8') as f:
            json.dump(d, f, ensure_ascii=False, indent=2)
            f.write('\n')
    print(lang, 'added', len(added), 'keys')
