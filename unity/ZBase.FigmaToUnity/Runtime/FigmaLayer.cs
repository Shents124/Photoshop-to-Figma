using UnityEngine;

namespace ZBase.FigmaToUnity
{
    /// <summary>
    /// Đánh dấu GameObject được dựng từ Figma. Lần import sau dùng <see cref="key"/> để cập nhật đúng object
    /// thay vì tạo lại, nên script / component / tham chiếu mà dev đã gắn vào prefab được giữ nguyên.
    /// Object không có component này (dev tự thêm) không bao giờ bị importer xoá.
    /// </summary>
    [DisallowMultipleComponent]
    [AddComponentMenu("")]
    public sealed class FigmaLayer : MonoBehaviour
    {
        [Tooltip("Khoá so khớp khi import lại: tên layer, thêm #2, #3… nếu trùng tên trong cùng cha.")]
        public string key;

        [Tooltip("Id node Figma ở lần import gần nhất (chỉ để tham khảo).")]
        public string figmaId;
    }
}
