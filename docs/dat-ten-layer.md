# Quy tắc đặt tên layer (cho artist)

Tên layer trong Photoshop được giữ nguyên khi sang Figma và Unity, và quyết định 3 việc:

- **Tên object trong Unity.** Dev gắn script, gắn nút bấm theo tên này.
- **Tên file ảnh (sprite)** trong Unity.
- **Ảnh nào được dùng chung** giữa các màn. Cùng tên thì có thể bị gộp thành một ảnh.

Đặt đúng ngay trong PSD thì không ai phải sửa tay về sau.

---

## Tóm tắt 1 phút

| # | Quy tắc | Đúng | Sai |
|---|---|---|---|
| 1 | Chữ thường, không dấu, nối bằng `_` | `btn_close`, `icon_gear_01` | `Btn Close`, `Nút đóng`, `btnClose` |
| 2 | Không để tên Photoshop tự đặt | `bg_popup` | `Layer 1`, `Group 2`, `Shape 3` |
| 3 | **Cùng ảnh → cùng tên. Khác ảnh → khác tên** | `btn_close` ở mọi màn | 2 nền khác nhau cùng tên `bg` |
| 4 | Trong cùng 1 group, không có 2 layer trùng tên | `item_1`, `item_2` | `item`, `item` |
| 5 | Dữ liệu mẫu đặt `demo_…` | `demo_avatar`, `demo_list` | để lẫn với layer thật |
| 6 | Text dev cần đổi nội dung đặt `txt_…` | `txt_score`, `txt_player_name` | `100`, `Player Name` |
| 7 | Đã giao cho dev thì **không đổi tên** nữa | | |
| 8 | Tên file PSD: `{dự án}_{tính năng}_{phần}` | `Warrior_Leaderboard_tab_1.psd` | `Leaderboard tab 1.psd`, `Daily_Reward_Warrior.psd` |

---

## 1. Cách viết tên

Chỉ dùng: **chữ thường không dấu**, **số**, dấu **`_`**. Ví dụ: `btn_close`, `icon_gear_01`, `bg_popup_reward`.

Nếu viết chưa đúng, tool tự đổi giúp:

| Bạn viết | Tool đổi thành |
|---|---|
| `Btn Close` | `btn_close` |
| `btnClose`, `BtnClose` | `btn_close` |
| `HPBar` | `hp_bar` |
| `Nút đóng` | `nut_dong` |
| `icon-gear 01` | `icon_gear_01` |
| `icon_gear copy 2` | `icon_gear` |

Có hai điều cần nhớ:

- **Đuôi `copy`, `copy 2`… bị xoá.** `btn copy` và `btn` thành cùng tên `btn`, nên đừng dùng đuôi copy để phân biệt hai layer.
- Tên tự đổi có thể khó đọc (`Phần thưởng mỗi ngày` → `phan_thuong_moi_ngay`). Nên tự đặt tên ngắn, rõ nghĩa ngay trong PSD.

## 2. Những tên bắt buộc phải đặt lại

Script Photoshop liệt kê các layer sau vào mục **CẦN ĐẶT LẠI TÊN** của báo cáo:

- **Tên Photoshop tự đặt**: `Layer 1`, `Group 2`, `Shape 3`, `Rectangle 1`, `Ellipse 2`, `Vector Smart Object`, `Color Fill 1`, `Lớp 1`, `Nhóm 2`…
  Những layer này **không được gộp** thành ảnh dùng chung, và vào Unity với cái tên vô nghĩa.
- **Text chưa đặt tên**: Photoshop lấy luôn nội dung chữ làm tên (layer chữ "PLAY" tên là `PLAY`). Hãy đặt tên riêng, ví dụ `txt_play`.

## 3. Tiền tố nên dùng

Bảng dưới là **quy ước đề xuất** để cả team đọc tên là hiểu layer đó là gì. Team có thể sửa lại cho phù hợp.

Tool chỉ xử lý đặc biệt 2 tiền tố là **`demo_`** và **`txt_`** (xem mục 6 và 7). Các tiền tố còn lại chỉ để dễ đọc.

| Tiền tố | Dùng cho | Ví dụ |
|---|---|---|
| `btn_` | nút bấm | `btn_close`, `btn_claim`, `btn_red` |
| `icon_` | icon | `icon_gem`, `icon_gear`, `icon_main` |
| `bg_` | nền | `bg_popup_shop`, `bg_slot` |
| `img_` | ảnh minh hoạ, nhân vật | `img_hero`, `img_banner_event` |
| `frame_` | khung, viền | `frame_avatar`, `frame_item` |
| `bar_` | thanh tiến trình | `bar_hp`, `bar_exp_fill` |
| `txt_` | text dev cần đổi nội dung | `txt_score`, `txt_timer` |
| `demo_` | dữ liệu mẫu, không vào game | `demo_avatar`, `demo_list` |

## 4. Tên quyết định ảnh dùng chung (quan trọng nhất)

Tool gộp ảnh dùng chung **theo tên**:

- **Khi đưa PSD vào Figma**: layer **cùng tên và cùng hình** với layer ở màn khác **của cùng dự án** được gộp thành một ảnh dùng chung.
  Hai ảnh khác kích thước nhưng cùng hình vẫn được gộp.
- **Khi xuất sang Unity**: layer **trùng tên** với một ảnh trong frame `Common` **của dự án đó** sẽ dùng luôn ảnh đó.
- Mỗi dự án có `Common` riêng: `btn_red` của Warrior và `btn_red` của Kingdom là hai ảnh khác nhau, không lẫn.

Từ đó suy ra cách đặt tên:

- **Cùng một ảnh dùng ở nhiều màn → đặt cùng một tên.** Nút đóng ở mọi popup đều tên `btn_close`.
- **Ảnh khác nhau → phải khác tên**, kể cả khi vai trò giống nhau. Nền popup Shop và nền popup Reward khác hình,
  nên đặt `bg_popup_shop` và `bg_popup_reward`, **không** đặt chung là `bg`.
- **Tránh tên chung chung** như `bg`, `icon`, `frame`, `line` đứng một mình. Thêm ngữ cảnh: `bg_slot`, `icon_gem`, `line_divider`.
  Nếu frame `Common` có ảnh tên `bg`, mọi layer tên `bg` ở mọi màn của dự án sẽ dùng ảnh đó.
- Cùng ảnh nhưng **kéo giãn lệch tỉ lệ** (nút rộng 200 và rộng 300 cùng chiều cao) thì không được gộp, và trong Unity sẽ bị méo.
  Loại ảnh này làm **component 9-slice** (xem [mục 11](#11-ảnh-giãn-được-9-slice-nút-khung-thanh)).

## 5. Không trùng tên trong cùng group

Unity tìm lại object theo tên. Nếu trong một group có hai layer cùng tên, Unity nhận theo thứ tự trên dưới,
nên đổi thứ tự layer có thể làm dev mất script đã gắn.

- Đặt số thứ tự: `item_1`, `item_2`, `item_3`, hoặc tên theo vị trí: `star_left`, `star_right`.
- Báo cáo của script Photoshop có liệt kê các tên trùng trong cùng group.

## 6. Dữ liệu mẫu: `demo_`

Những phần chỉ để minh hoạ bố cục (danh sách mẫu, avatar mẫu, số liệu mẫu) đặt tên bắt đầu bằng **`demo_`**,
hoặc để trong một group tên `demo_…`:

- Vẫn hiện trong Figma để xem bố cục.
- **Không vào Unity**, kể cả mọi layer con trong group `demo_`.
- Không bị gộp thành ảnh dùng chung.

Chỉ tính phần đầu tên: `btn_demo` hay `demon_icon` **không** phải layer demo.

## 7. Text: `txt_`

- Text dev cần đổi nội dung (điểm, tên người chơi, giá tiền, chữ cần dịch): để là **text layer** và đặt tên **`txt_…`**.
  Chỉ dùng effect đơn giản: 1 stroke màu trơn, drop shadow.
- **Component trong Figma xuất sang Unity thành 1 ảnh.** Text nằm trong component bị dính vào ảnh, dev không đổi được nội dung:
  text cần đổi nội dung thì để ngoài component (vd nút = instance nền nút + text `txt_label` đặt bên trên, gom chung 1 group).
- Tiêu đề, chữ trang trí có hiệu ứng phức tạp (gradient, bevel, chữ cong): **Rasterize** thành ảnh và đặt tên như ảnh, ví dụ `img_title_shop`.
- Hiện tại tool xuất **mọi text** sang Unity (trừ `demo_`). Sau này có thể chỉ xuất text tên `txt_…`,
  nên hãy đặt `txt_` ngay từ bây giờ.

## 8. Group

- Group thành một object trong Unity, chứa các layer con. Đặt tên theo chức năng: `top_bar`, `reward_list`, `popup_content`.
- Gom các layer của cùng một khối (nút gồm nền + icon + chữ) vào chung một group có tên rõ ràng, ví dụ `btn_claim`.
- Layer là ảnh đã có sẵn component trong Figma (avatar, icon cắt sẵn): đặt **tên trùng tên component**
  (`avatar_0` hoặc `avatars/avatar_0`) và gắn **nhãn đỏ** (chuột phải vào layer → Red).

## 9. Tên file PSD

Một page Figma chứa nhiều dự án. Tên file PSD cho plugin biết màn thuộc **dự án** nào, **tính năng** nào:

```
{dự án}_{tính năng}_{phần}.psd

Warrior_Leaderboard_tab_1.psd   →  Figma: Warrior › Leaderboard › Leaderboard_tab_1
Warrior_Leaderboard_tab_2.psd   →         Warrior › Leaderboard › Leaderboard_tab_2
Warrior_Shop_main.psd           →         Warrior › Shop › Shop_main
Kingdom_Shop_main.psd           →         Kingdom › Shop › Shop_main
```

- Tool tách tên ở **2 dấu `_` đầu tiên**. Vì vậy tên dự án và tên tính năng **không được chứa `_`**:
  viết `DailyReward`, không viết `Daily_Reward`. Phần sau cùng thì được có `_` (`tab_1`, `main_bottom`).
- Không dấu, không khoảng trắng. Viết hoa chữ đầu được (`Warrior`, `Leaderboard`).
- Trong Unity không có thư mục dự án: màn `Warrior_Leaderboard_tab_1` thành prefab `Leaderboard/Leaderboard_tab_1`.
- File đưa vào Figma là bản `<tên>_export.psd`; đuôi `_export` được **tự bỏ**, không cần đổi tên frame.
- Tên sai dạng (vd `Leaderboard_tab.psd`, thiếu phần) → plugin cảnh báo, frame nằm thẳng trên page, không vào dự án nào.
- **Sửa PSD rồi import lại** với **cùng tên file**: plugin thay frame cũ ngay tại chỗ, giữ constraints đã đặt.
  Đổi tên file thì plugin coi là màn mới.

Plugin tự tạo frame dự án, frame tính năng và frame `Common` của dự án. Artist chỉ cần:
- trong **`Common`** của dự án, tạo frame con làm thư mục ảnh dùng chung (`Common/Btn`, `Common/Icon_main`)
  rồi kéo ảnh từ `Common/_Unsorted` vào đúng chỗ;
- không kéo màn của dự án này sang dự án khác.

## 10. Không đổi tên sau khi đã giao dev

Đổi tên một layer thì Unity coi đó là **object mới**: object cũ bị xoá, script dev đã gắn cũng mất theo.
Cần đổi tên thì báo dev trước.

## 11. Ảnh giãn được (9-slice): nút, khung, thanh

Nút hay khung popup dùng nhiều kích thước thì làm **component 9-slice** trong Figma.
Khi kéo to, góc giữ nguyên, chỉ phần giữa giãn. Sang Unity, component này thành 1 sprite có border và Image **Sliced**.

Cách làm:
1. Cắt ảnh thành 9 mảnh: 4 góc, 4 cạnh, 1 giữa. Nút chỉ giãn ngang thì cắt 3 mảnh: trái, giữa, phải.
2. Đặt cả 9 mảnh vào **1 component** (`btn_red`, `frame_popup`…), mỗi mảnh là 1 layer ảnh, không group.
3. Đặt **Constraints** cho từng mảnh (bảng dưới).
4. Thử: kéo to một instance trong Figma. Góc không méo là đúng. Bảng **"Sẽ xuất"** hiện `9-slice (trên/phải/dưới/trái)`.

| Mảnh | Constraints ngang | Constraints dọc |
|---|---|---|
| Góc trên-trái | Left | Top |
| Cạnh trên | Left & Right | Top |
| Góc trên-phải | Right | Top |
| Cạnh trái | Left | Top & Bottom |
| Giữa | Left & Right | Top & Bottom |
| Cạnh phải | Right | Top & Bottom |
| Góc dưới-trái | Left | Bottom |
| Cạnh dưới | Left & Right | Bottom |
| Góc dưới-phải | Right | Bottom |

Lưu ý:
- Các mảnh cùng cột phải cùng bề rộng; cùng hàng phải cùng chiều cao. Mảnh phải ghép khít, không hở.
- Không để text hay icon (Center) trong component 9-slice. Đặt chúng ở instance, bên ngoài component.
- Có mảnh Left & Right / Top & Bottom mà lưới lệch → plugin cảnh báo **"không ra lưới 9-slice"** và xuất ảnh thường (giãn sẽ bị méo).

---

## Kiểm tra trước khi giao

- [ ] Chạy script `export-for-figma.jsx`: mục **CẦN ĐẶT LẠI TÊN** trong báo cáo đã trống.
- [ ] Không còn tên trùng trong cùng group (báo cáo có liệt kê).
- [ ] Ảnh giống nhau ở các màn đặt cùng tên; ảnh khác nhau đặt khác tên, không dùng tên trống nghĩa như `bg`, `icon`.
- [ ] Dữ liệu mẫu đã đặt `demo_…`.
- [ ] Text cần đổi nội dung đặt `txt_…`; chữ trang trí đã Rasterize.
- [ ] Tên file PSD đúng dạng `{dự án}_{tính năng}_{phần}`; tên dự án / tính năng không có `_`.
- [ ] Nút / khung cần giãn đã làm component 9-slice; không có cảnh báo "không ra lưới 9-slice".
- [ ] Trong Figma: màn nằm đúng `Dự án › Tính năng`; dòng **"Sẽ xuất: …"** trong tab Figma → Unity ra đúng prefab mong muốn.
