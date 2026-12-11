# Photoshop → Figma → Unity

Bộ công cụ đưa UI từ file Photoshop sang Figma, rồi dựng thành **prefab uGUI** trong Unity:

| Phần | Chạy ở | Việc |
|---|---|---|
| `photoshop/export-for-figma.jsx` | Photoshop | Chuẩn hoá PSD: tên layer snake_case, gộp effect / mask vào Smart Object, giữ text là chữ |
| Plugin Figma **Image to Components** | Figma Desktop | 3 tab: **Ảnh → Component**, **PSD → Figma** (tự gộp layer trùng thành component dùng chung), **Figma → Unity** (xuất `.unity.json`) |
| Package `com.zbase.figmatounity` | Unity Editor | **Tools → Figma → Unity**: dựng / cập nhật prefab, sprite, text (TextMeshPro hoặc Legacy) |

```
 ARTIST                                                                  DEV (Unity)
 Photoshop   Warrior_Leaderboard_tab_1.psd ── export-for-figma.jsx ──▶ …_export.psd
                                                      │
 Figma       Tab "PSD → Figma" ◀──────────────────────┘
             tự xếp: Warrior › Leaderboard › Leaderboard_tab_1 (+ Warrior › Common)
             Tab "Figma → Unity" ──▶ <tên>.unity.json ──────────────▶   Tools → Figma → Unity
                                                                         Prefab, Sprite, Sprite dùng chung
                                                                         (cập nhật tại chỗ khi import lại)
```

Có 2 vai: **Artist** làm Photoshop và Figma, **Dev** làm Unity.

> 📘 **Artist đọc trước:** [Quy tắc đặt tên layer](docs/dat-ten-layer.md). Tên layer quyết định tên object, tên sprite
> trong Unity và ảnh nào được dùng chung.

**Mục lục:** [Cài đặt](#cài-đặt) · [Hướng dẫn sử dụng](#hướng-dẫn-sử-dụng) · [Xử lý sự cố](#xử-lý-sự-cố) ·
[Chi tiết tham khảo](#chi-tiết-tham-khảo) · [Phát triển](#phát-triển)

---

## Cài đặt

### Yêu cầu
| Người dùng | Cần |
|---|---|
| Artist | Photoshop CC 2020 trở lên (Windows / macOS); **Figma Desktop** (bản web không nạp được plugin từ máy) và **đủ font** của game |
| Dev Unity | Unity **2022.3** trở lên hoặc **Unity 6**. TextMeshPro (không bắt buộc) |
| Người sửa tool | Node.js 18+ (người chỉ dùng tool **không cần**) |

### 1. Lấy bộ công cụ
```bash
git clone https://github.com/Shents124/Photoshop-to-Figma.git
```
Hoặc copy cả thư mục. Plugin đã build sẵn (`code.js`, `ui.html`), không cần chạy `npm`.

### 2. Script Photoshop
- **Không cần cài**: mở PSD → **File → Scripts → Browse…** → chọn `photoshop/export-for-figma.jsx`.
- **Hoặc cho vào menu**: copy `export-for-figma.jsx` vào thư mục Scripts của Photoshop rồi khởi động lại Photoshop.
  Sau đó script nằm ở **File → Scripts → export-for-figma**.
  - Windows: `C:\Program Files\Adobe\Adobe Photoshop <phiên bản>\Presets\Scripts\`
  - macOS: `/Applications/Adobe Photoshop <phiên bản>/Presets/Scripts/`

### 3. Plugin Figma
1. Mở **Figma Desktop**, mở một **Design file** (không phải FigJam).
2. Menu **Plugins → Development → Import plugin from manifest…** → chọn `manifest.json` ở thư mục gốc của bộ công cụ.
3. Chạy plugin: **Plugins → Development → Image to Components**.

- Mỗi máy chỉ import một lần. Khi lấy bản mới (`git pull`), đóng plugin rồi chạy lại là được.
- Plugin chạy hoàn toàn trên máy, không gửi dữ liệu ra ngoài (`networkAccess: none`).
- Không muốn từng người import tay: publish plugin dạng **private** cho tổ chức (cần gói Figma Organization / Enterprise).

### 4. Package Unity
**Cách A – qua git (khuyên dùng cho team):**
**Window → Package Manager → + → Add package from git URL…** → dán (cố định phiên bản bằng tag sau dấu `#`):
```
https://github.com/Shents124/Photoshop-to-Figma.git?path=unity/ZBase.FigmaToUnity#v0.2.1
```
Hoặc thêm vào `Packages/manifest.json`:
```json
"com.zbase.figmatounity": "https://github.com/Shents124/Photoshop-to-Figma.git?path=unity/ZBase.FigmaToUnity#v0.2.1"
```
- **Lên bản mới**: đổi `#v0.2.1` thành tag mới (xem [danh sách tag](https://github.com/Shents124/Photoshop-to-Figma/tags)).
- Bỏ `#…` thì Unity lấy bản mới nhất của nhánh `main` tại lúc cài, và **không tự cập nhật** sau đó.
  Nên luôn ghi tag để cả team dùng cùng một bản.

**Cách B – từ thư mục trên máy:** **Package Manager → + → Add package from disk…**
→ chọn `unity/ZBase.FigmaToUnity/package.json`. Hoặc thêm vào `Packages/manifest.json`:
```json
"com.zbase.figmatounity": "file:D:/ZBase-Libary/Photoshop-to-Figma/unity/ZBase.FigmaToUnity"
```

Cài xong sẽ có menu **Tools → Figma → Unity**.

**TextMeshPro (khuyên dùng cho text):**
- **Unity 6**: có sẵn.
- **Unity 2022.3**: cài package *TextMeshPro*, rồi **Window → TextMeshPro → Import TMP Essential Resources**.
- Không có TMP thì text được dựng bằng Legacy Text.

**Font:** tạo sẵn Font (`.ttf`) hoặc TMP Font Asset cho các font game dùng. Đặt tên theo font trong Figma
(vd `Roboto-Bold.ttf`, `Roboto-Bold SDF`) để importer tự nhận. Font có tiếng Việt nên dùng TMP Font Asset chế độ *Dynamic*.

---

## Hướng dẫn sử dụng

### Artist

#### Bước 1 – Chuẩn bị PSD (Photoshop)
1. **Đặt tên layer / group** theo [Quy tắc đặt tên layer](docs/dat-ten-layer.md). Tóm tắt:
   - chữ thường không dấu, số, `_` (vd `btn_close`, `icon_gear_01`), không để tên mặc định như `Layer 1`, `Group 2`;
   - **cùng ảnh → cùng tên, khác ảnh → khác tên** (tên quyết định ảnh dùng chung);
   - dữ liệu mẫu đặt **`demo_*`** (thấy trong Figma, không vào Unity); text cần đổi nội dung đặt **`txt_*`**.
2. Layer là ảnh **đã có component trong Figma** (avatar, icon cắt sẵn): đặt tên **trùng tên component** và gắn **nhãn đỏ**
   (chuột phải vào layer → Red).
3. Text cần đổi nội dung hoặc dịch: để là **text layer** (nên đặt tên `txt_*`, vd `txt_score`), chỉ dùng effect đơn giản
   (1 stroke màu trơn, drop shadow). Tiêu đề trang trí phức tạp thì để thành ảnh.
4. **Đặt tên file PSD** dạng **`{dự án}_{tính năng}_{phần}`**, vd `Warrior_Leaderboard_tab_1.psd`, `Warrior_Shop_main.psd`.
   - Tên dự án và tên tính năng **không chứa `_`** (`Warrior`, `Leaderboard`, `DailyReward`); phần thì được (`tab_1`).
   - Plugin dựa vào tên này để đặt frame vào đúng dự án / tính năng (xem [cấu trúc](#cấu-trúc-figma-để-xuất-unity)).
5. Lưu PSD với **Maximize compatibility** bật.
6. Chạy script `export-for-figma.jsx` (xem [Cài đặt](#2-script-photoshop)). Script tạo `<tên>_export.psd` và
   `<tên>_export_report.txt` cạnh file gốc. **File gốc không bị sửa.** Đuôi `_export` được plugin tự bỏ.
7. Đọc báo cáo:
   - Mục **CẦN ĐẶT LẠI TÊN**: sửa tên trong file gốc rồi chạy lại script.
   - Mục **Đã đổi tên sang snake_case**: script đã tự đổi trong bản export. Nên sửa luôn file gốc cho thống nhất.

#### Bước 2 – Dựng trong Figma
1. *(Tuỳ chọn)* Tab **Ảnh → Component** → **Chọn thư mục…**: đưa ảnh cắt sẵn (avatar, icon…) vào Figma, mỗi ảnh thành một component.
2. Tab **PSD → Figma** → **Chọn file PSD…** (chọn được nhiều file một lúc). Giữ nguyên 3 ô tick:
   - *Layer cùng tên + cùng hình (được khác kích thước) với màn đã import → component dùng chung*
   - *Tính cả layer lặp lại trong cùng 1 file PSD*
   - *Text layer → chữ Figma*
3. Plugin tự xếp frame theo tên file: `Warrior_Leaderboard_tab_1_export.psd` → frame dự án **`Warrior`** › frame tính năng
   **`Leaderboard`** › frame màn **`Leaderboard_tab_1`** (chưa có frame dự án / tính năng thì plugin tạo). Không cần đổi tên frame.
4. Đọc kết quả hiện trong plugin:
   - **Font thiếu** → cài font rồi import lại.
   - **Tên mặc định** → đặt lại tên trong PSD gốc, chạy lại script, import lại.
   - **Tên file chưa đúng dạng** → frame nằm thẳng trên page, không vào dự án nào. Đổi tên file rồi import lại.
   - **Component dùng chung** vừa tạo (nằm trong **`<Dự án>` › `Common` › `_Unsorted`**).
5. Trong frame **`Common`** của dự án: tạo frame con theo thư mục sprite dùng chung (`Btn`, `Icon_main`, `Icon_gear`…),
   kéo ảnh / component dùng chung từ `_Unsorted` vào đúng frame con.
6. Đặt **constraints** cho layer cần bám cạnh màn hình. Mặc định mọi layer neo góc trên-trái.
   - Thanh trên: *Top*. Nút góc phải: *Right*.
   - Nền: *Left & Right* + *Top & Bottom*.
   - Popup: *Center*.

#### Bước 3 – Xuất cho Unity (Figma)
1. Trên canvas, chọn phần cần xuất. Plugin hiện trước dòng **"Sẽ xuất: …"** (prefab nào, sprite dùng chung nào).
   - Frame dự án (`Warrior`) → Common của dự án + mọi prefab. **Mỗi lần xuất 1 dự án** (Unity không có thư mục dự án).
   - Frame tính năng (`Leaderboard`) → mọi prefab bên trong. Chọn 1 frame màn (hoặc layer bên trong) → chỉ prefab đó.
   - Frame `Common` hoặc 1 frame con của nó (`Common/Btn`) → sprite dùng chung.
   - Chọn nhiều frame, hoặc cả section chứa frame, cũng được.
2. Tab **Figma → Unity**: chọn kiểu text (**TextMeshPro** / **Legacy Text** / **Ảnh**) → **Xuất JSON cho Unity**.
3. Gửi file `<tên>.unity.json` cho dev. Sprite đã nằm sẵn trong file.

### Dev

#### Bước 4 – Import vào Unity
1. Mở **Tools → Figma → Unity**.
2. **Lần đầu** chọn 4 thư mục. Lựa chọn được nhớ riêng cho từng project.
   | Ô | Chứa |
   |---|---|
   | **Prefab** | `Leaderboard/Leaderboard_tab_1.prefab`, `Home.prefab` (component không thành prefab, chỉ là sprite) |
   | **Sprite** | ảnh riêng của từng màn: `Leaderboard/Leaderboard_tab_1/<layer>.png` |
   | **Sprite dùng chung** | ảnh trong frame Common: `Btn/btn_red.png` (frame con của Common = thư mục con). Chọn thư mục đã có các thư mục con `Btn/`, `Icon_main/`… |
   | **Material (TMP)** | material viền / bóng của TextMeshPro |
3. **Import file .unity.json…** → xem báo cáo:
   - prefab tạo mới (`+`) hoặc cập nhật (`↻`);
   - **sprite dùng chung mới**. Sprite nằm trong `_Unsorted/` là chưa có nhóm: kéo vào đúng thư mục con
     (lần sau vẫn giữ chỗ đó), hoặc nhờ artist kéo ảnh vào frame con của `Common`;
   - cảnh báo, đặc biệt là **font chưa có**.
4. Nếu có font chưa có: bấm **Bảng font…** → điền Font / TMP Font Asset cho các dòng mới → bấm **Import lại**.
   Nên commit file `FigmaToUnitySettings.asset` để cả team dùng chung.
5. Kéo prefab màn hình vào Canvas. Đặt Canvas Scaler: *Scale With Screen Size*, Reference Resolution bằng kích thước frame trong Figma.
6. Gắn script, `Button`, bật `raycastTarget` cho nút bấm… Những chỉnh sửa này **được giữ** khi import lại.

### Khi có thay đổi
| Thay đổi | Làm |
|---|---|
| Art đổi trong PSD | Artist chạy lại script → import lại PSD (cùng tên file) vào Figma: plugin **thay frame cũ** tại đúng chỗ, giữ **constraints** đã đặt → xuất → dev bấm **Import lại** |
| Sửa trực tiếp trong Figma | Artist xuất lại → dev **Import lại** |
| Dev muốn sắp xếp lại asset trong Unity | Di chuyển / đổi tên prefab, sprite thoải mái; lần import sau vẫn cập nhật đúng file đó |

> ⚠ **Không đổi tên layer** sau khi dev đã gắn script. Unity nhận object theo tên layer, nên đổi tên thành object mới
> và tham chiếu cũ bị mất. Cần đổi thì artist báo dev trước.

---

## Xử lý sự cố
| Hiện tượng | Nguyên nhân / cách xử lý |
|---|---|
| Không thấy plugin trong menu Figma | Chưa import `manifest.json`, hoặc đang dùng Figma web / FigJam |
| Text trong Figma là font Inter | Máy artist chưa có font đó → cài font, import lại PSD |
| Text bị chèn dạng ảnh | Text xoay / warp / theo path, hoặc có effect phức tạp (bevel, gradient…) → xem cảnh báo trong plugin |
| Instance component lệch kích thước | Layer component không phải Smart Object, hoặc còn Layer Style → chạy script Photoshop trước |
| Layer giống nhau mà không thành component dùng chung | Phải **cùng tên** (snake_case, bỏ `copy N`) **và cùng hình** (khác kích thước được, tỉ lệ khung lệch ≤ 8%). Tên mặc định (`Layer 12`) không gộp → đặt tên. Kéo giãn lệch tỉ lệ → dùng component + nhãn đỏ |
| Sprite nằm trong `_Unsorted/` | Ảnh nằm thẳng trong `Common` hoặc trong `Common/_Unsorted` → kéo vào frame con đúng nhóm (`Common/Btn`), hoặc kéo sprite vào thư mục con trong Unity |
| Text có trong Figma mà không có trong Unity | Tên (hoặc tên group cha) bắt đầu bằng `demo_` → không xuất |
| Layer dùng nhầm sprite của Common | Layer trùng tên với 1 ảnh trong `Common` (so snake_case, bỏ `copy N`) → đổi tên layer nếu là ảnh khác |
| Frame PSD nằm thẳng trên page, không vào dự án | Tên file chưa đúng dạng `{dự án}_{tính năng}_{phần}` (thiếu phần, hoặc thiếu `_`) → đổi tên file, import lại (frame cũ được thay) |
| Màn vào nhầm dự án / tính năng | Tên dự án / tính năng có `_`: `Warrior_Daily_Reward_main` → tính năng `Daily`, phần `Reward_main`. Bỏ `_` trong tên dự án / tính năng (`Warrior_DailyReward_main`) |
| Import lại mà constraints mất | Layer đã đổi tên hoặc chuyển group trong PSD → constraints khớp theo đường dẫn tên layer, đặt lại cho layer đó |
| Layer không dùng ảnh Common của dự án khác | Đúng quy tắc: mỗi dự án chỉ dùng `Common` của chính nó. Cần dùng thì copy ảnh sang `Common` của dự án này |
| Frame dự án tạo tay bị xuất thành 1 prefab / thư mục | Frame dự án cần có frame `Common` bên trong (hoặc do plugin tạo khi import PSD) |
| Ra 1 prefab `Leaderboard` thay vì từng tab | Frame `Leaderboard` có layer không phải frame (ảnh, text, group…) → chỉ là thư mục khi **mọi** layer con là frame |
| Ảnh component trong Unity nhỏ hơn / lệch so với Figma | Component có layer con, bóng hoặc viền tràn ra ngoài khung (khung 902×940 nhưng tiêu đề, nút X lòi ra ngoài). Bản plugin cũ nén cả ảnh vào khung component → xuất lại JSON bằng bản mới, dev bấm **Import lại**. Khung `Image` trong Unity sẽ lớn hơn khung Figma, bằng đúng kích thước ảnh export |
| Nút / khung bị méo góc khi giãn trong Unity | Dev đặt **border** cho sprite trong **Sprite Editor** của Unity. Import lại vẫn giữ border; sprite có border → `Image` tự chuyển **Sliced** |
| Sprite có hậu tố `_2` | Trùng tên file với sprite của layer / component khác → đặt tên layer khác nhau |
| Có prefab `Home_2` | Có 2 frame cùng tên trong cùng thư mục khi xuất → xoá frame cũ trong Figma |
| Object hoặc script bị mất sau khi import lại | Layer bị đổi tên hoặc bị xoá trong Figma / PSD |
| Layer có trong Figma mà không có trong Unity | Tên (hoặc tên group cha) bắt đầu bằng `demo_` → layer demo, không xuất. Đổi tên nếu cần xuất |
| Viền / bóng TMP mỏng hoặc gần hơn thiết kế | Padding của font asset nhỏ → tạo lại font asset với Padding lớn hơn, hoặc chỉnh material trong thư mục Material |
| Chữ TMP hiện ô vuông | Font asset thiếu ký tự (tiếng Việt) → dùng font asset *Dynamic* hoặc thêm ký tự vào atlas |
| Unity báo "chưa cài TextMeshPro" | Cài TMP (xem [Cài đặt](#4-package-unity)) hoặc chọn Legacy Text |

---

## Chi tiết tham khảo

### Quy tắc tên layer: snake_case
Hướng dẫn cho artist: [docs/dat-ten-layer.md](docs/dat-ten-layer.md). Phần dưới là cách tool áp dụng quy tắc.

Tên layer đi thẳng thành tên node Figma, tên GameObject và tên file sprite trong Unity, nên phải là **snake_case**
(chữ thường không dấu, số, `_`): `btn_close`, `icon_gear_01`, `txt_title`.
- **Tên mặc định của Photoshop** (`Layer 1`, `Group 2`, `Shape 3`, `Rectangle 1`, `Vector Smart Object`, `Lớp 1`…) → báo **CẦN ĐẶT LẠI TÊN**.
- **Text layer chưa đặt tên** (Photoshop tự lấy nội dung chữ làm tên) → báo nên đặt tên riêng (vd `txt_title`).
- Tên khác chưa đúng → **tự đổi**: `Btn Close` → `btn_close`, `bgPopup` → `bg_popup`, `HPBar` → `hp_bar`, `Nút đóng` → `nut_dong`,
  `icon_gear copy 2` → `icon_gear`. Dấu `/` (tên component theo nhóm, vd `avatars/avatar_0`) được giữ.
- Quy tắc áp dụng ở 2 chỗ:
  - **Script Photoshop**: đổi tên trong file `_export.psd`. Báo cáo liệt kê `tên cũ → tên mới`, tên mặc định và các tên trùng trong cùng group.
  - **Plugin khi đọc PSD**: áp dụng cả khi chưa chạy script; cảnh báo hiện trong plugin.
- So khớp layer ↔ component cũng theo snake_case: `Btn Close`, `btnClose`, `btn_close` được coi là một.

### Cấu trúc Figma để xuất Unity
Một page chứa nhiều dự án. Cây frame trên canvas quyết định prefab và thư mục trong Unity:
**Dự án › Tính năng › Phần**. Plugin tự dựng cây này khi import PSD tên `{dự án}_{tính năng}_{phần}`.

```
Figma (page)                           Unity (project của Warrior — không có thư mục dự án)
├─ Warrior            (dự án)
│  ├─ Common                           ── Sprite dùng chung ──
│  │  ├─ Btn                           Btn/
│  │  │  ├─ btn_red                      btn_red.png
│  │  │  └─ btn_green                    btn_green.png
│  │  ├─ Icon_main                     Icon_main/ …
│  │  ├─ _Unsorted (plugin tự tạo)     _Unsorted/ …
│  │  └─ popup_frame (component nhiều layer) popup_frame.png (render cả component)
│  ├─ Leaderboard     (tính năng)      ── Prefab ──                         ── Sprite ──
│  │  ├─ Leaderboard_tab_1 (phần)      Leaderboard/Leaderboard_tab_1.prefab  Leaderboard/Leaderboard_tab_1/*.png
│  │  └─ Leaderboard_tab_2             Leaderboard/Leaderboard_tab_2.prefab  Leaderboard/Leaderboard_tab_2/*.png
│  └─ Shop
│     └─ Shop_main                     Shop/Shop_main.prefab                 Shop/Shop_main/*.png
└─ Kingdom            (dự án khác: Common riêng, xuất riêng cho project Unity của nó)
   ├─ Common
   └─ …
```

| Frame | Nhận ra khi | Thành |
|---|---|---|
| **Dự án** | Nằm thẳng trên page (hoặc trong section) **và** có frame `Common` bên trong, hoặc do plugin tạo khi import PSD | Không sinh gì riêng; chỉ là phạm vi: ảnh dùng chung / Common **không dùng chéo giữa các dự án** |
| **`Common`** (không phân biệt hoa thường) | Nằm thẳng trong dự án | Chỉ sinh **sprite dùng chung**. Frame con = thư mục con (lồng nhiều cấp được); ảnh nằm thẳng trong Common → `_Unsorted/`. Component (kể cả nhiều layer) = 1 ảnh. Text nằm thẳng trong Common bỏ qua |
| **Tính năng** | Nằm thẳng trong dự án; do plugin tạo, hoặc **mọi** layer con là frame (trừ `demo_*`) | **Thư mục**: mỗi frame con trực tiếp = 1 prefab `<Tính năng>/<Phần>` |
| **Phần** (màn) | Frame con của tính năng; frame dựng từ PSD luôn là màn | **1 prefab**. Frame lồng bên trong = GameObject (không tách prefab) |

- Frame có nội dung nằm thẳng trong dự án (không qua tính năng) → prefab `<Tên>`.
- Layer không phải frame nằm thẳng trong dự án / tính năng → bỏ qua, có cảnh báo.
- Chọn 2 dự án cùng lúc khi xuất → cảnh báo: prefab / sprite trùng tên sẽ bị đổi `_2`.
- **Kiểu cũ** (không có frame dự án) vẫn chạy: frame `Common` nằm thẳng trên page dùng chung cho các frame ngoài dự án;
  frame gốc chỉ chứa frame = thư mục; frame gốc khác = prefab.

**Import lại PSD** (cùng tên file, có hay không đuôi `_export`, không phân biệt hoa thường; frame cũ ở page nào cũng tìm thấy):
- Frame cũ đã nằm trong dự án → frame mới **thay đúng chỗ** đó (cùng vị trí, thứ tự layer, tên frame). Artist kéo màn sang tính năng khác thì lần sau vẫn ở đó.
- Frame cũ kiểu cũ (nằm ngoài dự án) và tên file đúng dạng → frame mới vào dự án / tính năng theo tên, frame cũ bị xoá.
- **Constraints** đã đặt trên frame cũ được chép sang layer cùng **đường dẫn tên** (`panel/btn_close`; tên trùng cùng cấp tính theo thứ tự).
  Layer chỉ có ở frame cũ (đã bỏ khỏi PSD, hoặc thêm tay trong Figma) bị xoá theo, plugin liệt kê trong cảnh báo.
- Frame mới giữ id màn của frame cũ → Unity cập nhật **đúng prefab cũ**, ở chỗ của nó. Prefab cũ nằm ở đường dẫn kiểu cũ thì vẫn ở đó;
  muốn chuyển sang `<Tính năng>/<Phần>` thì dev di chuyển prefab trong Unity (hoặc xoá để import tạo mới).

**Dùng ảnh Common theo tên.** Khi xuất, plugin quét mọi frame `Common` trong file (mọi page) và chỉ dùng `Common` **của cùng dự án**:
- Layer ảnh trong màn (không phải frame / group / text) **trùng tên** với ảnh trong Common → `Image` dùng luôn sprite Common,
  không tạo file riêng. Tên so dạng snake_case, bỏ `copy N`: `btn_red copy` = `btn_red`.
- Kích thước được khác (sprite kéo theo khung layer). Lệch tỉ lệ khung > 8% → cảnh báo *"ảnh sẽ bị kéo giãn"*.
- Instance của component nằm trong Common → sprite / prefab theo thư mục Common.
- Hai ảnh cùng tên trong Common → cảnh báo, dùng ảnh đầu tiên.
- Chuyển ảnh sang frame con khác của Common: sprite đã có trong Unity vẫn được nhận lại (theo tên + dự án), không sinh file mới.

**Text.** Mọi TEXT được xuất thành TextMeshPro / Legacy Text (hoặc ảnh nếu chọn chế độ Ảnh), **trừ** text tên `demo_*`
hoặc nằm trong group `demo_*`. Nên đặt tên `txt_*` (vd `txt_score`) cho text dev cần gán dữ liệu.
- Luật "chỉ xuất text `txt_*`" **đang tạm tắt**. Bật lại: đổi `TXT_ONLY_DEFAULT = true` trong `src/code/unity.js` rồi `npm run build`.
  Khi bật, text không tên `txt_*` bị bỏ và plugin báo tổng số text bị bỏ.

### Layer demo: `demo_*`
(Cách đặt tên cho artist: [docs/dat-ten-layer.md](docs/dat-ten-layer.md#6-dữ-liệu-mẫu-demo_).)

Phần chỉ để demo trong PSD (dữ liệu mẫu, avatar mẫu, số liệu mẫu…): đặt tên layer / group bắt đầu bằng **`demo_`**
(hoặc đúng là `demo`), vd `demo_list`, `demo_avatar`. `Demo Avatar` cũng được, vì tên tự đổi thành `demo_avatar`.
- **Figma**: vẫn dựng bình thường để xem bố cục. Không bị gộp thành component dùng chung.
- **Unity**: **không xuất**, kể cả toàn bộ layer con của group `demo_*`. Không tạo GameObject, không tạo sprite.
  Plugin báo tổng số layer demo bị bỏ.
- Layer đã có trong Unity mà sau đó đổi tên thành `demo_*` → lần import sau object đó bị xoá khỏi prefab.
- Chọn frame có tên `demo_*` để xuất → frame đó bị bỏ qua.
- Chỉ xét đầu tên: `btn_demo`, `demon_icon` **không** phải demo.

### Script Photoshop `export-for-figma.jsx`
Script nhân bản file rồi lưu `<tên>_export.psd` + `<tên>_export_report.txt` cạnh file gốc (**file gốc không bị sửa**):
- Tên layer → **snake_case**. Tên mặc định / text chưa đặt tên / trùng tên trong group được liệt kê đầu báo cáo.
- Layer có Layer Style (stroke, shadow…), layer mask, vector mask → **Convert to Smart Object** (pixel đã gồm effect).
- Layer + clipping mask phía trên → gộp chung 1 Smart Object.
- Layer **nhãn đỏ** (component) cũng được gộp effect như trên và giữ nhãn đỏ. Ảnh component artist cắt ra thường **đã gồm stroke**,
  nên khung layer sau khi gộp (gồm stroke) khớp kích thước ảnh component.
- Layer có **Fill Opacity < 100%** → Convert to Smart Object.
- **Group có Layer Style / mask / clipping**:
  - Không chứa layer nhãn đỏ, hoặc chính group gắn nhãn đỏ → cả group thành 1 Smart Object.
  - Chứa layer nhãn đỏ → giữ group (để còn instance component), liệt kê trong báo cáo. Trong Figma chỉ shadow / glow của group
    được chuyển, mask của group bị bỏ qua.
- Adjustment layer → liệt kê trong báo cáo để artist tự xử lý.
- **Text layer** chỉ có effect Figma dựng lại được (1 Stroke màu trơn, Drop Shadow, Outer / Inner Glow, Inner Shadow, Color Overlay)
  và không có mask / clipping → **giữ là chữ**.
  - Text có Bevel, Gradient / Pattern Overlay, Satin, stroke gradient, nhiều stroke, mask hoặc clipping
    (chữ gradient kiểu clip layer lên chữ) → Smart Object (ảnh).
  - Muốn mọi text có effect đều thành ảnh: sửa `TEXT_AS_TEXT = false` ở đầu file script.
- Bật Maximize compatibility khi lưu (để có `_PSD preview`).

PSD không có clipping mask thì dùng script có sẵn của Photoshop cũng được: **File → Scripts → Flatten All Layer Effects**
+ **Flatten All Masks**, rồi Save As bản copy. Cách này không đổi tên sang snake_case (plugin vẫn đổi khi đọc).

**Quy tắc cho artist** khi làm PSD (đặt tên, nhãn đỏ, Smart Object, text, group…): xem [docs/dat-ten-layer.md](docs/dat-ten-layer.md).
Thêm vài lưu ý kỹ thuật:
- Ảnh là component nên đặt bằng **File → Place Embedded/Linked (Smart Object)**. Plugin lấy kích thước thật của ảnh, gồm cả viền
  trong suốt; layer thường bị Photoshop cắt viền trong suốt nên instance có thể lệch kích thước (plugin cảnh báo).
- Cắt ảnh component **cùng kiểu** với PSD (có stroke thì PSD cũng có stroke): kích thước instance = khung layer gồm stroke.
- Adjustment layer (Curves, Levels…) bị bỏ qua: Figma không có tương đương.
- Smart Object không nên xoay: plugin chỉ dùng khung bao, không giữ góc xoay.
- Bật **Maximize compatibility** khi lưu PSD để có ảnh preview tổng hợp.

### Tab "Ảnh → Component"
- **Nhóm (prefix)**: mặc định `Avatars` → tên component `Avatars/avatar_0`… (để trống = không nhóm).
- **Chọn thư mục…**: thư mục con thành nhóm con. Ví dụ chọn `Component/` có `Icons/close.png` → `Avatars/Icons/close`.
  File không phải ảnh bị bỏ qua.
- Chạy lại với ảnh cùng tên → component được **cập nhật**, các instance đổi theo.
  Component được nhận theo key `prefix/đường-dẫn` (pluginData `sourcePath`) trên **page hiện tại**. Đổi prefix hoặc tên file → coi là ảnh mới.
- **Gom vào Section theo thư mục**: mỗi thư mục là một Section (không lồng nhau), tên = phần trước dấu `/` cuối.
  `Avatars/avatar_0` → section `Avatars`; `Avatars/Icons/close` → section `Avatars/Icons`. Tên không có `/` → để rời trên page.
  - Section được nhận theo pluginData `groupPath`, nên đổi tên section bằng tay vẫn được. Ảnh mới được xếp tiếp trong section cũ,
    section tự co giãn vừa nội dung.
  - Component cũ đang nằm rời trên page được chuyển vào section (instance vẫn giữ liên kết).
    Component đã bị kéo vào frame / section khác thì giữ nguyên chỗ.

### Tab "PSD → Figma"
- Tìm component trên **toàn bộ file** (mọi page). Component set (variants) được khớp theo tên set và dùng variant mặc định.
- So khớp tên layer ↔ tên component theo snake_case:
  1. Khớp **đủ tên**: layer `avatars/avatar_0` ↔ component `Avatars/avatar_0`.
  2. Không có thì khớp **phần cuối** sau `/`: layer `avatar_0` ↔ `Avatars/avatar_0`, chỉ khi phần cuối đó là duy nhất.
     Nhiều component cùng phần cuối (`Icons/close`, `Buttons/close`) → layer `close` thành ảnh thường, kèm cảnh báo.
- Instance cùng tỉ lệ với component → scale cả nội dung; khác tỉ lệ → resize.
- Frame đặt theo tên file `{dự án}_{tính năng}_{phần}` (tách ở 2 dấu `_` đầu, bỏ đuôi `_export`): `<Dự án>` › `<Tính năng>` › `<Tính năng>_<phần>`.
  Frame dự án / tính năng nhận theo tên (so snake_case) hoặc pluginData `role`, nên đổi hoa thường không tạo trùng.
  Màn mới xếp bên phải các màn đang có; frame dự án / tính năng tự co giãn, frame bị chồng lên nhau được đẩy sang phải.
- Import lại cùng file → **thay frame cũ**, giữ constraints (xem [Import lại PSD](#cấu-trúc-figma-để-xuất-unity)).
- Frame có layer ẩn, khoá `_PSD preview` (ảnh tổng hợp của PSD) để bật lên so sánh.
- Kết quả hiện trong plugin: layer nào dùng component nào, component dùng chung nào được tạo, cảnh báo và lỗi.

**Component dùng chung (frame `Common` của dự án)**: bật mặc định. Khi import file PSD thứ 2, 3… **của cùng dự án**:
- Mỗi layer ảnh được so với các ảnh đã import từ **file PSD khác trong cùng dự án** theo hai điều kiện:
  - **cùng tên layer**: so dạng snake_case, bỏ đuôi `copy N` (`btn_close copy` = `btn_close`);
  - **cùng hình, được khác kích thước**: so ảnh thu nhỏ 16×16 và tỉ lệ khung (lệch ≤ 8%).
    Icon 64px ở màn này và 80px ở màn kia vẫn gộp.

  Đủ cả hai thì:
  - tạo component `<tên layer>` trong **`<Dự án>` › `Common` › `_Unsorted`** (chưa có thì plugin tạo).
    Hai dự án cùng có `btn_red` là hai component riêng, không gộp chéo.
    Ảnh của component lấy **bản lớn nhất** trong nhóm, để thu nhỏ không bị vỡ. Artist kéo component sang frame con
    (`Common/Btn`…) để chọn thư mục sprite trong Unity;
  - layer mới thành instance, scale về đúng kích thước của layer;
  - **ảnh cũ ở các màn trước cũng được đổi thành instance** (giữ vị trí, kích thước, opacity, effect, constraints).
- Tuỳ chọn **"Tính cả layer lặp lại trong cùng 1 file"**: layer cùng tên + cùng hình lặp ≥ 2 lần trong cùng PSD (nền ô item, icon lặp…) cũng thành component.
- Lần import sau, layer cùng tên + cùng hình với component dùng chung đã có → dùng luôn instance đó.
- Vì sao vẫn so hình:
  - Gộp sẽ **thay art ở màn cũ** bằng ảnh component. Hai popup cùng có layer `bg` nhưng khác hình thì không được thay nhau.
  - Trường hợp này plugin không gộp và **cảnh báo** *"Cùng tên … nhưng khác hình"* (khi đã có component tên đó). Nếu đúng là ảnh khác thì đặt tên khác.
  - Hai nhóm cùng tên khác hình cùng thành component → `<tên>_2`.
- Cùng hình nhưng khác tên (`bg_slot` / `bg_panel` cùng là ô trắng) → không gộp, mỗi cái giữ vai trò riêng.
- Kéo giãn lệch tỉ lệ (nút 200×80 thành 300×80) → không gộp. Instance giãn lệch tỉ lệ sẽ méo góc, nên trường hợp này dùng component (dev đặt border 9-slice cho sprite trong Unity) hoặc component + nhãn đỏ.
- Đổi tên / chuyển nhóm component thoải mái: plugin nhận component theo pluginData `shareName` (tên lúc tạo) + `thumb` / `pixelHash`.
- Không gộp: text layer, layer nhỏ hơn 64 px², layer tên mặc định (`Layer 12`, `Vector Smart Object`), layer `demo_*`,
  layer đã khớp component theo tên.
- **Import lại cùng file PSD** (cùng tên file) không bị coi là trùng với frame cũ của chính nó (frame cũ bị thay, không tính).
- Component set / component khớp theo tên: dùng component ngoài mọi dự án (thư viện chung) hoặc của cùng dự án, không lấy của dự án khác.
- Ảnh cũ ở màn trước được so theo **tên hiện tại** trong Figma: đổi tên ảnh đó trong Figma thì nó không còn khớp.
- Frame import từ bản plugin cũ chưa có ảnh thu nhỏ: chỉ gộp khi giống hệt pixel → import lại PSD đó một lần nếu cần.
- Component tạo bằng bản plugin cũ (page `Shared`) vẫn được dùng lại và vẫn xuất được; nên kéo sang frame `Common`.

**Text → chữ Figma**: bật mặc định. Text layer PSD thành **TEXT** sửa được:
- Giữ được: chữ, font, cỡ (đã nhân Free Transform), màu, căn lề, leading, tracking, All Caps / Small Caps, gạch chân / gạch ngang.
- Nhiều kiểu trong 1 text (vd `Gold:` trắng + `100` vàng) → style theo đoạn.
- Effect:
  - Stroke màu trơn → stroke của text (ngoài / giữa / trong).
  - Color Overlay → màu chữ.
  - Drop Shadow / Glow → effect.
- Vị trí:
  - Point text canh theo **vùng mực chữ** của PSD, nên không lệch vì ascent / descent của font khác nhau.
  - Box text giữ khung box.
- Font tìm theo tên PostScript trong PSD (`Roboto-Bold` → Roboto Bold). Không có trên máy → cùng họ kiểu Regular, hoặc **Inter**,
  kèm cảnh báo. **Cài đủ font trước khi import.**
- Vẫn chèn **ảnh**: text xoay, warp, chạy theo path, text dọc, hoặc tạo text bị lỗi.
- Đúng font mà chiều cao chữ lệch > 15% so với ảnh PSD (PSD khác 72 ppi) → plugin tự chỉnh cỡ chữ cho khớp, có cảnh báo.

**Effect trong Figma** (layer chưa chạy script):
- Instance component **không** được gắn thêm effect (ảnh component đã có stroke / effect). Layer component còn Layer Style
  chưa flatten → plugin cảnh báo, vì kích thước instance sẽ thiếu phần stroke.
- Layer ảnh thường và group còn Layer Style:
  - Drop Shadow / Inner Shadow / Outer Glow / Inner Glow → chuyển gần đúng sang effect của Figma.
  - Stroke, Bevel, Satin, Overlay → không chuyển được, có cảnh báo.
- **Fill Opacity**:
  - Layer ảnh thường → opacity của image fill (shadow không mờ theo, giống Photoshop).
  - Instance component → không áp được, có cảnh báo.

### Tab "Figma → Unity" và importer Unity

**Thư mục.** Thư mục chọn trong cửa sổ chỉ dùng cho asset **mới**:
- Asset đã import trước được nhận theo id (label `FigmaToUnity` + id lưu trong file `.meta`). Vì vậy dev có thể **di chuyển / đổi tên**
  prefab, sprite, material thoải mái:
  - lần import sau vẫn cập nhật đúng file đó;
  - không sinh bản trùng, kể cả khi lần sau chọn thư mục khác.
- Muốn tạo lại ở thư mục mới: xoá asset cũ trước.
- Id của từng loại asset:
  - **Màn hình**: frame dựng từ PSD theo **tên file PSD** (import lại PSD vẫn cập nhật đúng prefab cũ); frame khác theo id node.
  - **Component**: theo key của Figma.
  - **Sprite**: theo component, theo dự án + tên ảnh trong Common, hoặc theo màn + đường dẫn tên layer (đổi ảnh vẫn cập nhật đúng file).
- Lựa chọn thư mục, file vừa import, kiểu text được nhớ riêng từng project (thư mục `UserSettings/`, không commit).

**Thư mục con của Sprite dùng chung** (`Btn/`, `Icon_main/`, `Icon_gear/`…) lấy theo **frame Common**:
1. Ảnh / component nằm trong frame `Common` → các frame giữa Common và ảnh: `Common/Btn/btn_red` → `Btn/btn_red.png`.
   Nằm thẳng trong Common → `_Unsorted/`.
2. Component ngoài Common (file cũ, tab Ảnh → Component): tên có nhóm `button/btn_close` → `button/btn_close.png`
   (đoạn `Shared/` bị bỏ); không có nhóm thì lấy tên **section** chứa component.
3. Không có nhóm → `_Unsorted/` (cửa sổ import đánh dấu riêng các sprite này).

Ngoài ra:
- Tên nhóm khớp **không phân biệt hoa thường** với thư mục con có sẵn (`button` → dùng `Button/` đã có). Chưa có thì tạo mới.
- Component nhiều layer được render thành **1 ảnh** `<nhóm>/<tên component>.png` (không tách ảnh con, không dựng prefab).
- Không bao giờ ghi đè sprite của layer / component khác: trùng tên file thì thêm hậu tố `_2`, `_3`…

**Kích thước.** Mọi sprite là ảnh Figma export ra (giống **Export PNG 1x**), gồm cả bóng, viền, layer con tràn ra ngoài khung.
Khung `Image` lấy **đúng kích thước file PNG** đó, nên lớn hơn khung layer trong Figma khi có phần tràn.
Instance giữ kích thước của nó (đo bằng ảnh export của chính instance), sprite chỉ tham chiếu component.

**Ánh xạ Figma → uGUI**
| Figma | Unity |
|---|---|
| Frame màn hình (xem [cấu trúc](#cấu-trúc-figma-để-xuất-unity)) | Prefab `<Prefab>/<thư mục>/<tên>`; gốc giãn kín cha (đặt dưới Canvas có Canvas Scaler theo kích thước thiết kế) |
| Group / frame con | GameObject + RectTransform. Frame có nền màu / ảnh → `Image`; frame clip → `RectMask2D` |
| Ảnh thường | `Image`, sprite = **ảnh export** của layer → `<Sprite>/<thư mục>/<màn>/<layer>.png`. Layer ẩn → ảnh gốc trong Figma |
| Layer trùng tên ảnh trong `Common` | `Image` dùng **sprite Common** `<Sprite dùng chung>/<thư mục Common>/<tên>.png` |
| Instance của component (mọi loại) | `Image` dùng **chung 1 sprite** `<Sprite dùng chung>/<nhóm>/<tên>.png` = ảnh export của cả component (gồm phần **tràn ra ngoài khung**: tiêu đề, nút X, bóng, viền). **Component không thành prefab.** Instance **giữ kích thước của nó**: khung `Image` = kích thước ảnh export của chính instance. Kéo giãn instance (layer con đổi theo constraints) vẫn dùng chung sprite |
| Instance có chỉnh sửa bên trong (đổi chữ, đổi ảnh, ẩn layer con, cùng cỡ mà dời layer con…) | Ảnh **riêng** của instance (ảnh export, sprite của màn), có cảnh báo. Effect / stroke đặt riêng trên instance (không có trong component) bị bỏ qua, có cảnh báo |
| Component có text bên trong | Chữ nằm luôn trong ảnh (dev không đổi được nội dung), có cảnh báo. Text cần đổi nội dung thì để ngoài component |
| Text (trừ `demo_*`) | **TextMeshProUGUI** hoặc **Text** (Legacy) tuỳ lựa chọn, hoặc ảnh |
| Vector, hình có stroke / bo góc / effect, text dạng ảnh | Ảnh export (sprite riêng), khung = đúng kích thước file PNG |
| Constraints (Left / Right / Center / Left & Right / Scale) | Anchor của RectTransform. Group không có constraints → dùng constraints chung của các con |
| Opacity của group / frame / instance | `CanvasGroup.alpha` (group / frame); `Image.color` (instance, layer dùng ảnh Common). Layer xuất thành ảnh export: opacity nằm sẵn trong ảnh |
| Layer ẩn | GameObject inactive |

**Import lại** cập nhật prefab **tại chỗ**:
- Object khớp theo tên layer (component `FigmaLayer` lưu khoá). Vì vậy script / component dev gắn thêm, object dev tự thêm,
  tham chiếu trong scene đều được giữ.
- Sprite đã có: ghi đè nội dung nhưng **giữ** thiết lập import (nén, atlas, border dev tự đặt trong Sprite Editor).
  Sprite có border → `Image.type = Sliced`.
- `raycastTarget` mặc định tắt cho Image mới (bật lại cho nút bấm). Lần import sau không đụng tới.
- Layer bị xoá trong Figma → object tương ứng bị xoá. **Đổi tên layer = object mới.**

**Text: TextMeshPro hoặc Legacy Text.** Chọn khi xuất trong Figma. Trong Unity có thể ghi đè ở ô **Text** của cửa sổ.

| Figma | TextMeshPro | Legacy Text |
|---|---|---|
| Nội dung, cỡ, màu, căn lề ngang + dọc | ✓ | ✓ (cỡ làm tròn số nguyên) |
| Auto width / fixed width | không xuống dòng / xuống dòng | Overflow / Wrap |
| Line height, letter spacing | `lineSpacing`, `characterSpacing` | `lineSpacing`; letter spacing bỏ (cảnh báo) |
| Upper / lower / small caps, gạch chân | `FontStyles` (giữ chữ gốc, tốt cho dịch) | đổi hoa / thường sẵn trong chữ; small caps, gạch chân bỏ |
| Nhiều kiểu trong 1 text | rich text `<color>`, `<size>`, `<b>`, `<i>` | như TMP |
| Stroke | material preset (outline + dilate) trong thư mục Material | component `Outline` |
| Drop shadow | material preset (underlay) | component `Shadow` |

- **Font**: tự tìm asset trùng tên (`Roboto-Bold`, `Roboto Bold`, `Roboto-Bold SDF`…).
  - Không thấy → font cùng họ + đậm / nghiêng giả, hoặc font mặc định, và font đó được thêm vào **bảng font**
    (nút **Bảng font…**, file `FigmaToUnitySettings.asset` tạo ở `Assets/Editor/`, chuyển đi đâu trong project cũng được).
  - Điền Font / TMP_FontAsset vào bảng font rồi import lại.
- **Viền / bóng của TMP** là ước lượng từ SDF của font asset.
  - Viền dày ở cỡ chữ nhỏ có thể vượt padding của font asset (có cảnh báo).
  - Material preset đã có thì lần sau được dùng lại, **không ghi đè**, nên dev chỉnh tay được.
  - Gán font khác font cũ mới đổi material, nên material dev tự chọn được giữ.
- Text có màu gradient / ảnh, nhiều stroke, stroke gradient, effect khác 1 drop shadow → xuất **ảnh**, có cảnh báo.
- Đổi chế độ (TMP ↔ Legacy ↔ ảnh) rồi import lại: object giữ nguyên, chỉ thay component chữ.

### Giới hạn
- Ảnh / layer tối đa 4096×4096 px (giới hạn của Figma). Layer lỗi được liệt kê, các layer khác vẫn chạy tiếp.
- Blend mode không có trong Figma / uGUI (dissolve, darker color…) → dùng Normal, có cảnh báo.
- Auto layout của Figma chưa chuyển thành LayoutGroup (vị trí vẫn đúng).
- **Chưa hỗ trợ (dự kiến):** Button / Toggle theo quy ước tên, auto layout → LayoutGroup,
  xoá sprite không còn dùng.

---

## Phát triển
```bash
npm install
npm run build      # sinh code.js + ui.html (đừng sửa tay 2 file này)
npm run watch      # tự build lại khi sửa src/, rồi chạy lại plugin trong Figma
npm test           # test: tên snake_case (cả bản JSX), tên file PSD, layer demo_, PSD, text, hash / gộp component, giữ constraints, xuất Unity + cấu trúc dự án / Common / thư mục (API figma giả lập)
npm run sample     # tạo lại samples/sample.psd từ Component/avatar_0.png, avatar_1.png
FIGMA_UNITY_OUT=out.unity.json node --test test/unity-export.test.mjs   # sinh file JSON mẫu để thử importer Unity
# FIGMA_UNITY_OUT_TREE / FIGMA_UNITY_OUT_COMMON: JSON mẫu theo cấu trúc Leaderboard + Common
```
- `src/code/*`: chạy trong sandbox Figma. `figma-structure.js`: quy tắc dự án / Common / thư mục / prefab; `carry.js`: giữ constraints khi import lại (thuần JS).
- `src/ui/*`: chạy trong iframe UI (đọc PSD bằng [ag-psd](https://github.com/Agamnentzar/ag-psd)).
- `src/common/naming.js`: quy tắc tên. Bản ExtendScript nằm trong đoạn `// <naming>` của script Photoshop;
  `test/naming.test.mjs` kiểm tra 2 bản cho cùng kết quả.
- Package Unity `unity/ZBase.FigmaToUnity`:
  - Runtime: `FigmaLayer`.
  - Editor: importer, cửa sổ, bảng font.
  - Có kèm file `.meta`, nên cài được qua git URL. Thêm file mới vào package thì phải commit cả `.meta` của nó.

**Phát hành bản mới cho Unity**
1. Tăng `version` trong `unity/ZBase.FigmaToUnity/package.json` (vd `0.1.0` → `0.2.0`; đổi cấu trúc / đường dẫn asset thì tăng số giữa).
2. `npm test`, `npm run build`, commit lên `main`.
3. Gắn tag **trùng số version** rồi push:
   ```bash
   git tag -a v0.2.0 -m "ZBase.FigmaToUnity 0.2.0"
   git push origin main v0.2.0
   ```
4. Báo team đổi `#v0.1.0` → `#v0.2.0` trong `Packages/manifest.json`.
