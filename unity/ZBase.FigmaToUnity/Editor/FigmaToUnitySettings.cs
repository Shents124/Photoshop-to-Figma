using System;
using System.Collections.Generic;
using UnityEngine;

namespace ZBase.FigmaToUnity.Editor
{
    /// <summary>Text dựng bằng component nào. FromFile = theo lựa chọn lúc xuất trong Figma.</summary>
    public enum FigmaTextMode
    {
        FromFile,
        TextMeshPro,
        LegacyText,
    }

    /// <summary>
    /// Bảng font Figma -> font Unity, lưu tại &lt;thư mục xuất&gt;/FigmaToUnitySettings.asset (commit để cả team dùng chung).
    /// Font chưa map được sẽ tự thêm vào danh sách sau mỗi lần import để điền asset vào.
    /// </summary>
    public sealed class FigmaToUnitySettings : ScriptableObject
    {
        [Tooltip("Font Legacy dùng khi không tìm thấy font. Trống = font mặc định của Unity.")]
        public Font defaultLegacyFont;

        [Tooltip("TMP_FontAsset dùng khi không tìm thấy font. Trống = Default Font Asset trong TMP Settings.")]
        public UnityEngine.Object defaultTmpFont;

        [Tooltip("Tự map theo tên asset (vd 'Roboto-Bold', 'Roboto-Bold SDF'). Điền tay khi tên khác.")]
        public List<FigmaFontMapping> fonts = new List<FigmaFontMapping>();
    }

    [Serializable]
    public sealed class FigmaFontMapping
    {
        [Tooltip("Font trong Figma: \"Family/Style\", vd \"Roboto/Bold\".")]
        public string figmaFont;

        public Font legacy;

        [Tooltip("TMP_FontAsset")]
        public UnityEngine.Object tmp;
    }
}
