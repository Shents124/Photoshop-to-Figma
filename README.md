# Image & PSD → Figma (plugin)

Plugin có 2 tab:

1. **Ảnh → Component**: đẩy file hoặc cả folder ảnh (PNG/JPG/GIF/SVG), mỗi ảnh thành một **component**.
   Chạy lại với ảnh cùng tên → component được **cập nhật**, các instance đổi theo.
2. **PSD → Figma**: dựng lại file Photoshop thành một frame. Layer **trùng tên component** → đặt **instance** của component đó, chỉnh theo kích thước/vị trí layer. Layer khác → ảnh. Group → group.

## Cài đặt (một lần)
```bash
npm install
npm run build      # sinh code.js + ui.html (đừng sửa tay 2 file này)
```
Figma Desktop → mở một **Design file** (không phải FigJam) → Plugins → Development → **Import plugin from manifest…** → chọn `manifest.json`.

Khi sửa code: `npm run watch` để tự build lại, rồi chạy lại plugin trong Figma.

## Tab "Ảnh → Component"
- **Nhóm (prefix)**: mặc định `Avatars` → tên component `Avatars/avatar_0`… (để trống = không nhóm).
- **Chọn thư mục…**: thư mục con thành nhóm con, ví dụ chọn `Component/` có `Icons/close.png` → `Avatars/Icons/close`. File không phải ảnh bị bỏ qua.
- Component được nhận diện bằng key `prefix/đường-dẫn` (pluginData `sourcePath`) trên **page hiện tại**. Đổi prefix hoặc tên file → coi là ảnh mới.
- **Gom vào Section theo thư mục**: mỗi thư mục là một Section (không lồng nhau), tên = phần trước dấu `/` cuối:
  `Avatars/avatar_0` → section `Avatars`; `Avatars/Icons/close` → section `Avatars/Icons`. Tên không có `/` → để rời trên page.
  - Section được nhận diện bằng pluginData `groupPath`, nên đổi tên section bằng tay vẫn được. Lần chạy sau ảnh mới được xếp tiếp trong section cũ, section tự co giãn vừa nội dung.
  - Component cũ đang nằm rời trên page được chuyển vào section (instance vẫn giữ liên kết). Component artist đã tự kéo vào frame/section khác thì giữ nguyên chỗ.

## Tab "PSD → Figma"
- Tìm component trên **toàn bộ file** (mọi page). Component set (variants) được khớp theo tên set và dùng variant mặc định.
- So khớp tên layer ↔ tên component, không phân biệt hoa thường:
  1. Khớp **đủ tên**: layer `Avatars/avatar_0` ↔ component `Avatars/avatar_0`.
  2. Nếu không có: khớp **phần cuối** sau `/`: layer `avatar_0` ↔ `Avatars/avatar_0`, chỉ khi phần cuối đó là duy nhất. Nếu nhiều component cùng phần cuối (`Icons/close`, `Buttons/close`), layer `close` sẽ thành ảnh thường kèm cảnh báo.
- Instance cùng tỉ lệ với component → scale cả nội dung; khác tỉ lệ → resize.
- Mỗi lần import tạo **frame mới** (đặt bên phải nội dung cũ), không ghi đè.
- Frame có layer ẩn, khóa `_PSD preview` (ảnh tổng hợp của PSD) để bật lên so sánh.
- Kết quả hiển thị trong plugin: layer nào dùng component nào, các cảnh báo và lỗi.

## Bước chuẩn bị trong Photoshop: `photoshop/export-for-figma.jsx`
1. Gắn **nhãn màu đỏ** (chuột phải lên layer → Red) cho các layer là **component** (tên trùng component trong Figma).
2. Mở file PSD → **File → Scripts → Browse…** → chọn `photoshop/export-for-figma.jsx`.
3. Script nhân bản file và lưu `<tên>_export.psd` + `<tên>_export_report.txt` cạnh file gốc (**file gốc không bị sửa**):
   - Layer có Layer Style (stroke, shadow…), layer mask, vector mask → **Convert to Smart Object** (pixel đã gồm effect).
   - Layer + clipping mask phía trên → gộp chung 1 Smart Object.
   - Layer **nhãn đỏ** (component) cũng được gộp effect như trên và giữ nhãn đỏ: ảnh component artist cắt ra thường **đã gồm stroke**, nên khung layer sau khi gộp (gồm stroke) khớp kích thước ảnh component.
   - Layer có **Fill Opacity < 100%** → Convert to Smart Object.
   - **Group có Layer Style / mask / clipping**:
     - không chứa layer nhãn đỏ, hoặc chính group gắn nhãn đỏ → cả group thành 1 Smart Object;
     - chứa layer nhãn đỏ → giữ group (để còn instance component), liệt kê trong báo cáo; trong Figma chỉ shadow/glow của group được chuyển, mask của group bị bỏ qua.
   - Adjustment layer → liệt kê trong báo cáo để artist tự xử lý.
   - Bật Maximize compatibility khi lưu (để có `_PSD preview`).
4. Import `<tên>_export.psd` bằng tab **PSD → Figma**.

Nếu PSD không có clipping mask, dùng script có sẵn của Photoshop cũng được: **File → Scripts → Flatten All Layer Effects** + **Flatten All Masks**, rồi Save As bản copy.

**Effect trong Figma:**
- Instance component **không** được gắn thêm effect (ảnh component đã có stroke/effect). Nếu layer component còn Layer Style chưa flatten, plugin cảnh báo vì kích thước instance sẽ thiếu phần stroke.
- Layer ảnh thường và group còn Layer Style chưa flatten: Drop Shadow / Inner Shadow / Outer Glow / Inner Glow được chuyển gần đúng sang effect của Figma; Stroke, Bevel, Satin, Overlay không chuyển được (có cảnh báo).
- **Fill Opacity** (chưa flatten): layer ảnh thường → opacity của image fill (shadow không bị mờ theo, giống Photoshop); instance component → không áp được, có cảnh báo.

## Quy tắc cho artist khi chuẩn bị PSD
| Việc | Lý do |
|---|---|
| Đặt **tên layer = tên component** (`Avatars/avatar_0` hoặc `avatar_0`) | Để plugin dùng lại component |
| Ảnh là component nên đặt bằng **File → Place Embedded/Linked (Smart Object)** | Plugin lấy kích thước thật của ảnh (cả viền trong suốt). Layer thường bị Photoshop cắt viền trong suốt → instance có thể bị lệch kích thước (plugin sẽ cảnh báo) |
| Không đặt tên kiểu `avatar_0 copy 2` | Tên phải khớp chính xác |
| Gom layer vào **group** có tên rõ ràng | Group được giữ nguyên trong Figma |
| Chạy `export-for-figma.jsx` trước khi import (hoặc tự Convert to Smart Object layer có effects, mask, clipping) | Plugin lấy pixel của layer; effect/mask chỉ có trong pixel khi đã là Smart Object |
| Gắn nhãn đỏ cho layer component, và cắt ảnh component **cùng kiểu** (có stroke thì PSD cũng có stroke) | Kích thước instance = khung layer gồm stroke; plugin báo nếu không tìm thấy component cùng tên |
| Adjustment layer (Curves, Levels…) sẽ bị bỏ qua | Figma không có tương đương |
| Text layer được chèn dưới dạng **ảnh** | Không sửa chữ được trong Figma |
| Bật **Maximize compatibility** khi lưu PSD | Để có ảnh preview tổng hợp |
| Smart Object không nên xoay | Plugin chỉ dùng khung bao, không giữ góc xoay |

## Giới hạn
- Ảnh / layer tối đa 4096×4096 px (giới hạn của Figma). Layer lỗi được liệt kê, các layer khác vẫn chạy tiếp.
- Blend mode không có trong Figma (dissolve, darker color…) → dùng Normal, có cảnh báo.

## Phát triển
```bash
npm test           # test so khớp tên, bounds, đọc PSD
npm run sample     # tạo lại samples/sample.psd từ Component/avatar_0.png, avatar_1.png
```
Mã nguồn trong `src/`: `src/code/*` chạy trong sandbox Figma, `src/ui/*` chạy trong iframe UI (đọc PSD bằng [ag-psd](https://github.com/Agamnentzar/ag-psd)).
