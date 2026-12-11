using System;
using System.IO;
using UnityEditor;
using UnityEngine;

namespace ZBase.FigmaToUnity.Editor
{
    /// <summary>
    /// Tools → Figma → Unity: chọn file .unity.json xuất từ plugin Figma để dựng / cập nhật prefab.
    /// Lựa chọn (thư mục, file, kiểu text) lưu riêng cho từng project và từng người (UserSettings/, không commit).
    /// </summary>
    public sealed class FigmaToUnityWindow : EditorWindow
    {
        const string Prefix = "ZBase.FigmaToUnity.";
        const string LegacyRootPref = "ZBase.FigmaToUnity.OutputRoot"; // EditorPrefs của bản cũ (dùng chung mọi project)

        FigmaImportFolders _folders;
        string _lastFile;
        FigmaTextMode _textMode;
        FigmaImportReport _report;
        Vector2 _scroll;

        [MenuItem("Tools/Figma → Unity")]
        static void Open() => GetWindow<FigmaToUnityWindow>("Figma → Unity");

        static string Get(string key, string fallback)
        {
            var value = EditorUserSettings.GetConfigValue(Prefix + key);
            return string.IsNullOrEmpty(value) ? fallback : value;
        }

        static void Set(string key, string value) => EditorUserSettings.SetConfigValue(Prefix + key, value);

        void OnEnable()
        {
            var defaults = EditorPrefs.HasKey(LegacyRootPref)
                ? FigmaImportFolders.FromRoot(EditorPrefs.GetString(LegacyRootPref))
                : new FigmaImportFolders();
            _folders = new FigmaImportFolders
            {
                prefabs = Get("Prefabs", defaults.prefabs),
                sprites = Get("Sprites", defaults.sprites),
                sharedSprites = Get("SharedSprites", defaults.sharedSprites),
                materials = Get("Materials", defaults.materials),
            };
            _lastFile = Get("LastFile", "");
            Enum.TryParse(Get("TextMode", nameof(FigmaTextMode.FromFile)), out _textMode);
        }

        void OnGUI()
        {
            EditorGUILayout.LabelField("Thư mục cho asset mới", EditorStyles.boldLabel);
            _folders.prefabs = FolderField("Prefab", _folders.prefabs);
            _folders.sprites = FolderField("Sprite", _folders.sprites);
            _folders.sharedSprites = FolderField("Sprite dùng chung", _folders.sharedSprites);
            _folders.materials = FolderField("Material (TMP)", _folders.materials);
            EditorGUILayout.HelpBox(
                "Prefab: Screens/<màn>, Components/<component>.  Sprite: Screens/<màn>/<layer>.\n" +
                "Sprite dùng chung: <nhóm>/<tên> — nhóm lấy từ tên component (button/btn_close) hoặc section trên page Shared " +
                "của Figma, khớp thư mục con có sẵn; chưa có nhóm → _Unsorted/.\n" +
                "Asset đã import trước được nhận ra theo id (label FigmaToUnity) dù đã bị chuyển thư mục / đổi tên " +
                "→ cập nhật tại chỗ, không tạo bản mới; thư mục ở trên chỉ dùng cho asset mới.\n" +
                "Import lại giữ script, component, object bạn tự thêm. Đổi tên layer trong Figma = object mới.",
                MessageType.None);

            EditorGUILayout.Space();
            EditorGUILayout.LabelField("Text", EditorStyles.boldLabel);
            using (new EditorGUILayout.HorizontalScope())
            {
                _textMode = (FigmaTextMode)EditorGUILayout.Popup((int)_textMode,
                    new[] { "Theo lựa chọn khi xuất từ Figma", "TextMeshPro", "Legacy Text" });
                if (GUILayout.Button("Bảng font…", GUILayout.Width(90))) SelectSettings();
            }
#if !FIGMA_TMP
            if (_textMode != FigmaTextMode.LegacyText)
                EditorGUILayout.HelpBox("Project chưa có TextMeshPro: text sẽ dựng bằng Legacy Text.", MessageType.Info);
#endif
            EditorGUILayout.Space();

            if (GUILayout.Button("Import file .unity.json…", GUILayout.Height(28)))
            {
                var dir = File.Exists(_lastFile) ? Path.GetDirectoryName(_lastFile) : "";
                var path = EditorUtility.OpenFilePanel("Chọn file xuất từ Figma", dir, "json");
                if (!string.IsNullOrEmpty(path)) Run(path);
            }
            using (new EditorGUI.DisabledScope(!File.Exists(_lastFile)))
            {
                var label = File.Exists(_lastFile) ? $"Import lại: {Path.GetFileName(_lastFile)}" : "Import lại";
                if (GUILayout.Button(label)) Run(_lastFile);
            }

            if (_report != null) DrawReport();
        }

        static string FolderField(string label, string value)
        {
            using (new EditorGUILayout.HorizontalScope())
            {
                value = EditorGUILayout.TextField(label, value);
                if (GUILayout.Button("…", GUILayout.Width(28)))
                {
                    var picked = PickFolder(label, value);
                    if (picked != null)
                    {
                        value = picked;
                        GUI.FocusControl(null); // để TextField hiện giá trị mới
                    }
                }
            }
            return value;
        }

        static string PickFolder(string title, string current)
        {
            var projectRoot = Directory.GetParent(Application.dataPath).FullName.Replace('\\', '/');
            var start = Directory.Exists(Path.Combine(projectRoot, current)) ? Path.Combine(projectRoot, current) : Application.dataPath;
            var picked = EditorUtility.OpenFolderPanel($"Thư mục {title}", start, "");
            if (string.IsNullOrEmpty(picked)) return null;
            picked = picked.Replace('\\', '/');
            if (picked.Equals(projectRoot + "/Assets", StringComparison.OrdinalIgnoreCase)) return "Assets";
            if (!picked.StartsWith(projectRoot + "/Assets/", StringComparison.OrdinalIgnoreCase))
            {
                EditorUtility.DisplayDialog("Figma → Unity", "Thư mục phải nằm trong Assets/ của project.", "OK");
                return null;
            }
            return picked.Substring(projectRoot.Length + 1);
        }

        void DrawReport()
        {
            EditorGUILayout.Space();
            EditorGUILayout.LabelField(
                $"{_report.Source}: {_report.Prefabs.Count} prefab, sprite {_report.SpritesWritten} ghi mới / {_report.SpritesUnchanged} không đổi, " +
                $"{_report.Texts} text ({_report.TextComponent})" +
                (_report.SlicedSprites > 0 ? $", {_report.SlicedSprites} sprite 9-slice đặt border" : "") +
                (_report.MaterialsCreated > 0 ? $", {_report.MaterialsCreated} material mới" : ""),
                EditorStyles.wordWrappedLabel);
            _scroll = EditorGUILayout.BeginScrollView(_scroll);
            foreach (var p in _report.Prefabs)
            {
                var assetPath = p.Substring(2);
                if (GUILayout.Button(p, EditorStyles.label))
                    EditorGUIUtility.PingObject(AssetDatabase.LoadAssetAtPath<GameObject>(assetPath));
            }
            if (_report.SharedSprites.Count > 0)
            {
                EditorGUILayout.Space();
                EditorGUILayout.LabelField($"Sprite dùng chung mới ({_report.SharedSprites.Count})", EditorStyles.boldLabel);
                foreach (var path in _report.SharedSprites)
                {
                    var unsorted = path.Contains("/" + FigmaPrefabImporter.UnsortedFolder + "/");
                    var label = unsorted ? path + "   ← chưa có nhóm: đặt nhóm trong Figma hoặc kéo vào thư mục con" : path;
                    if (GUILayout.Button(label, EditorStyles.label))
                        EditorGUIUtility.PingObject(AssetDatabase.LoadMainAssetAtPath(path));
                }
            }
            if (_report.Warnings.Count > 0)
            {
                EditorGUILayout.Space();
                EditorGUILayout.LabelField($"Cảnh báo ({_report.Warnings.Count})", EditorStyles.boldLabel);
                foreach (var w in _report.Warnings) EditorGUILayout.LabelField(w, EditorStyles.wordWrappedMiniLabel);
            }
            EditorGUILayout.EndScrollView();
        }

        void SelectSettings()
        {
            var settings = FigmaPrefabImporter.LoadOrCreateSettings();
            Selection.activeObject = settings;
            EditorGUIUtility.PingObject(settings);
        }

        void Run(string path)
        {
            try
            {
                var folders = _folders.Normalized(); // báo lỗi sớm nếu thư mục nằm ngoài Assets/
                Set("Prefabs", folders.prefabs);
                Set("Sprites", folders.sprites);
                Set("SharedSprites", folders.sharedSprites);
                Set("Materials", folders.materials);
                Set("LastFile", path);
                Set("TextMode", _textMode.ToString());
                _lastFile = path;

                EditorUtility.DisplayProgressBar("Figma → Unity", $"Đang import {Path.GetFileName(path)}…", 0.5f);
                _report = FigmaPrefabImporter.Import(path, folders, _textMode);
                foreach (var w in _report.Warnings) Debug.LogWarning($"[Figma → Unity] {w}");
            }
            catch (Exception e)
            {
                _report = null;
                Debug.LogException(e);
                EditorUtility.DisplayDialog("Figma → Unity", e.Message, "OK");
            }
            finally
            {
                EditorUtility.ClearProgressBar();
            }
        }
    }
}
