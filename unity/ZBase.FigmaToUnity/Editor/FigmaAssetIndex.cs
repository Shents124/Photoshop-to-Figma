using System;
using System.Collections.Generic;
using UnityEditor;

namespace ZBase.FigmaToUnity.Editor
{
    /// <summary>
    /// Thư mục cho asset MỚI. Asset đã import trước đó được tìm lại theo id (<see cref="FigmaAssetIndex"/>)
    /// dù đã bị chuyển sang thư mục khác, và được cập nhật tại chỗ.
    /// </summary>
    [Serializable]
    public sealed class FigmaImportFolders
    {
        /// <summary>Prefab: Screens/&lt;màn&gt;.prefab, Components/&lt;component&gt;.prefab.</summary>
        public string prefabs = "Assets/UI/Figma/Prefabs";

        /// <summary>Sprite riêng của màn: Screens/&lt;màn&gt;/&lt;layer&gt;.png.</summary>
        public string sprites = "Assets/UI/Figma/Sprites";

        /// <summary>
        /// Sprite dùng chung (component): &lt;nhóm&gt;/&lt;tên&gt;.png, nhóm lấy từ tên component / section trong Figma
        /// (khớp hoa thường với thư mục con có sẵn: button, icon_main…). Chưa có nhóm -> _Unsorted/.
        /// </summary>
        public string sharedSprites = "Assets/UI/Figma/Sprites/Shared";

        /// <summary>Material preset viền / bóng cho TextMeshPro.</summary>
        public string materials = "Assets/UI/Figma/Materials";

        public static FigmaImportFolders FromRoot(string root)
        {
            root = FigmaPrefabImporter.NormalizeRoot(root);
            return new FigmaImportFolders
            {
                prefabs = root + "/Prefabs",
                sprites = root + "/Sprites",
                sharedSprites = root + "/Sprites/Shared",
                materials = root + "/Materials",
            };
        }

        internal FigmaImportFolders Normalized() => new FigmaImportFolders
        {
            prefabs = FigmaPrefabImporter.NormalizeRoot(prefabs),
            sprites = FigmaPrefabImporter.NormalizeRoot(sprites),
            sharedSprites = FigmaPrefabImporter.NormalizeRoot(string.IsNullOrEmpty(sharedSprites) ? sprites + "/Shared" : sharedSprites),
            materials = FigmaPrefabImporter.NormalizeRoot(materials),
        };
    }

    /// <summary>
    /// Asset do importer sinh ra được đánh dấu bằng label "FigmaToUnity" và AssetImporter.userData = "figma:&lt;id&gt;"
    /// (lưu trong file .meta, đi theo asset khi di chuyển / đổi tên trong Unity).
    /// </summary>
    internal sealed class FigmaAssetIndex
    {
        public const string Label = "FigmaToUnity";
        const string Prefix = "figma:";
        readonly Dictionary<string, string> _byId = new Dictionary<string, string>();

        public FigmaAssetIndex()
        {
            foreach (var guid in AssetDatabase.FindAssets("l:" + Label))
            {
                var path = AssetDatabase.GUIDToAssetPath(guid);
                var id = IdOf(path);
                if (id != null && !_byId.ContainsKey(id)) _byId[id] = path;
            }
        }

        /// <summary>Id lưu trong asset, null nếu không phải asset do importer sinh ra.</summary>
        public static string IdOf(string path)
        {
            if (string.IsNullOrEmpty(path)) return null;
            var importer = AssetImporter.GetAtPath(path);
            var data = importer != null ? importer.userData : null;
            return data != null && data.StartsWith(Prefix, StringComparison.Ordinal) ? data.Substring(Prefix.Length) : null;
        }

        public string Find(string id) =>
            !string.IsNullOrEmpty(id) && _byId.TryGetValue(id, out var path) &&
            !string.IsNullOrEmpty(AssetDatabase.AssetPathToGUID(path)) ? path : null;

        /// <summary>Ghi id + label vào asset. Không ghi đè userData do tool khác đặt.</summary>
        public void Mark(string path, string id)
        {
            if (string.IsNullOrEmpty(id)) return;
            _byId[id] = path;
            var importer = AssetImporter.GetAtPath(path);
            if (importer == null) return;
            var data = Prefix + id;
            if (importer.userData != data &&
                (string.IsNullOrEmpty(importer.userData) || importer.userData.StartsWith(Prefix, StringComparison.Ordinal)))
            {
                importer.userData = data;
                AssetDatabase.WriteImportSettingsIfDirty(path);
            }
            var asset = AssetDatabase.LoadMainAssetAtPath(path);
            if (asset == null) return;
            var labels = AssetDatabase.GetLabels(asset);
            if (Array.IndexOf(labels, Label) >= 0) return;
            var list = new List<string>(labels) { Label };
            AssetDatabase.SetLabels(asset, list.ToArray());
        }
    }
}
