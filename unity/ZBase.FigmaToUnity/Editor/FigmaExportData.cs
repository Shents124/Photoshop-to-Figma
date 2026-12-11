using System;
using UnityEngine;

// Các trường được JsonUtility gán qua reflection.
#pragma warning disable 0649

namespace ZBase.FigmaToUnity.Editor
{
    // Cấu trúc file .unity.json do plugin Figma xuất (src/code/unity.js). Danh sách phẳng để JsonUtility đọc được.

    [Serializable]
    internal sealed class FigmaExport
    {
        public string format;
        public int version;
        public string source;
        public string exportedAt;
        /// <summary>Id ngẫu nhiên của file Figma (lưu trong file), phân biệt màn hình giữa các file.</summary>
        public string fileId;
        /// <summary>"tmp" | "legacy" | "image" (chọn khi xuất trong Figma).</summary>
        public string textMode;
        public FigmaSprite[] sprites;
        public FigmaPrefab[] prefabs;
        public FigmaWarning[] warnings;
    }

    [Serializable]
    internal sealed class FigmaSprite
    {
        /// <summary>Theo nội dung ảnh (img_&lt;hash&gt;): ảnh giống nhau = 1 sprite.</summary>
        public string key;
        /// <summary>Id ổn định: component, hoặc prefab + đường dẫn tên layer.</summary>
        public string slot;
        /// <summary>"shared" (thư mục Sprite dùng chung) | "screen" (thư mục Sprite). Rỗng = file cũ, đoán theo path.</summary>
        public string scope;
        /// <summary>Đường dẫn tương đối: "Screens/Home/bg.png" (screen) hoặc "button/btn_close.png" (shared).</summary>
        public string path;
        /// <summary>9-slice (px): x trái, y dưới, z phải, w trên. 0 = không phải 9-slice (giữ border dev tự đặt).</summary>
        public Vector4 border;
        public string base64;
    }

    [Serializable]
    internal sealed class FigmaPrefab
    {
        /// <summary>Id ổn định: comp_&lt;component key&gt; hoặc screen_&lt;fileId&gt;_&lt;node / file PSD&gt;.</summary>
        public string key;
        public string name;
        /// <summary>"screen" hoặc "component".</summary>
        public string kind;
        /// <summary>Đường dẫn tương đối trong thư mục prefab, không có đuôi, ví dụ "Screens/Home".</summary>
        public string path;
        public float width;
        public float height;
        /// <summary>nodes[0] là gốc; các node khác có chỉ số cha nhỏ hơn chỉ số của nó.</summary>
        public FigmaNode[] nodes;
    }

    [Serializable]
    internal sealed class FigmaNode
    {
        public string id;
        public string name;
        public int parent;
        /// <summary>"container" | "image" | "prefab" | "text".</summary>
        public string kind;
        public bool active;
        /// <summary>Opacity của group/frame/instance -> CanvasGroup.alpha.</summary>
        public float alpha;
        /// <summary>Có Image (sprite hoặc màu trơn).</summary>
        public bool image;
        public string sprite;
        public Color color;
        /// <summary>Key của prefab component (kind = "prefab").</summary>
        public string prefab;
        /// <summary>Frame clip nội dung -> RectMask2D.</summary>
        public bool mask;
        public float rotation;
        public Vector2 scale;
        public Vector2 anchorMin;
        public Vector2 anchorMax;
        public Vector2 offsetMin;
        public Vector2 offsetMax;
        public FigmaText text;
    }

    [Serializable]
    internal sealed class FigmaText
    {
        public string characters;
        public string fontFamily;
        public string fontStyle;
        public float fontSize;
        public Color color;
        /// <summary>LEFT | CENTER | RIGHT | JUSTIFIED</summary>
        public string alignH;
        /// <summary>TOP | CENTER | BOTTOM</summary>
        public string alignV;
        /// <summary>Text tự giãn theo nội dung (không xuống dòng).</summary>
        public bool autoWidth;
        /// <summary>Chiều cao dòng (px), 0 = mặc định của font.</summary>
        public float lineHeight;
        /// <summary>Giãn chữ, % cỡ chữ (1/100 em).</summary>
        public float letterSpacing;
        /// <summary>ORIGINAL | UPPER | LOWER | TITLE | SMALL_CAPS…</summary>
        public string textCase;
        public bool underline;
        public bool strikethrough;
        public bool outline;
        public Color outlineColor;
        public float outlineWidth;
        /// <summary>OUTSIDE | CENTER | INSIDE</summary>
        public string outlinePosition;
        public bool shadow;
        public Color shadowColor;
        /// <summary>Độ lệch bóng theo Figma (y dương = xuống dưới).</summary>
        public Vector2 shadowOffset;
        public float shadowBlur;
        /// <summary>Nhiều kiểu chữ trong 1 text (rỗng nếu chỉ 1 kiểu).</summary>
        public FigmaTextRun[] runs;
    }

    [Serializable]
    internal sealed class FigmaTextRun
    {
        public int start;
        public int end;
        public Color color;
        public float fontSize;
        public string fontFamily;
        public string fontStyle;
    }

    [Serializable]
    internal sealed class FigmaWarning
    {
        public string node;
        public string message;
    }
}
