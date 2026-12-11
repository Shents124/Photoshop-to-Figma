using System;
using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UI;
using Object = UnityEngine.Object;
#if FIGMA_TMP
using TMPro;
#endif

namespace ZBase.FigmaToUnity.Editor
{
    public sealed class FigmaImportReport
    {
        public readonly List<string> Prefabs = new List<string>();
        /// <summary>Sprite dùng chung mới tạo lần này (để xem đã vào đúng thư mục con chưa).</summary>
        public readonly List<string> SharedSprites = new List<string>();
        public readonly List<string> Warnings = new List<string>();
        public int SpritesWritten;
        public int SpritesUnchanged;
        /// <summary>Sprite được đặt / cập nhật border 9-slice theo Figma.</summary>
        public int SlicedSprites;
        public int Texts;
        public int MaterialsCreated;
        public string TextComponent;
        public string Source;
    }

    /// <summary>Trạng thái của 1 lần import.</summary>
    internal sealed class ImportContext
    {
        public FigmaImportFolders Folders;
        public FigmaAssetIndex Index;
        public FigmaImportReport Report;
        public Dictionary<string, Sprite> Sprites;
        public readonly Dictionary<string, GameObject> Prefabs = new Dictionary<string, GameObject>();
        public bool UseTmp;

        FigmaToUnitySettings _settings;
        FigmaFonts _fonts;

        public FigmaToUnitySettings Settings => _settings ? _settings : _settings = FigmaPrefabImporter.LoadOrCreateSettings();
        public FigmaFonts Fonts => _fonts ?? (_fonts = new FigmaFonts(Settings, UseTmp));
        public bool UsedFonts => _fonts != null;

        public void Warn(string where, string message) => Report.Warnings.Add($"{where}: {message}");
    }

    /// <summary>
    /// Đọc file .unity.json (xuất từ plugin Figma) và dựng / cập nhật prefab uGUI.
    ///
    /// <para>Asset mới được tạo trong các thư mục chọn ở <see cref="FigmaImportFolders"/>:</para>
    /// <list type="bullet">
    /// <item>sprite/Screens/…         : ảnh riêng của màn (ảnh gốc từ Figma, không render lại).</item>
    /// <item>sprite dùng chung/&lt;nhóm&gt;/… : ảnh của component; chưa có nhóm -> _Unsorted/.
    ///   Ảnh mới được đặt kiểu Sprite; ảnh đã có giữ nguyên thiết lập (9-slice, nén…).</item>
    /// <item>prefab/Components/…      : component Figma phức tạp -> prefab, dùng lồng trong màn hình.</item>
    /// <item>prefab/Screens/…         : mỗi frame được chọn -> 1 prefab.</item>
    /// <item>material/…               : material preset viền / bóng cho TextMeshPro.</item>
    /// </list>
    /// <para>Asset đã import trước được tìm theo id (<see cref="FigmaAssetIndex"/>) dù đã bị chuyển thư mục.
    /// Bảng font (FigmaToUnitySettings) tìm theo kiểu asset, đặt ở đâu trong project cũng được.</para>
    ///
    /// <para>Import lại: prefab được mở và cập nhật tại chỗ. Object khớp theo <see cref="FigmaLayer.key"/>
    /// (tên layer); script / component dev đã gắn và object dev tự thêm (không có FigmaLayer) được giữ nguyên.
    /// Layer bị xoá trong Figma thì object tương ứng bị xoá.</para>
    /// </summary>
    public static class FigmaPrefabImporter
    {
        public const string Format = "figma-unity";
        public const int MaxVersion = 1;

        /// <summary>Mọi thứ trong 1 thư mục gốc: Prefabs/, Sprites/, Materials/.</summary>
        public static FigmaImportReport Import(string jsonPath, string outputRoot, FigmaTextMode textMode = FigmaTextMode.FromFile) =>
            Import(jsonPath, FigmaImportFolders.FromRoot(outputRoot), textMode);

        public static FigmaImportReport Import(string jsonPath, FigmaImportFolders folders, FigmaTextMode textMode = FigmaTextMode.FromFile)
        {
            var data = JsonUtility.FromJson<FigmaExport>(File.ReadAllText(jsonPath));
            if (data == null || data.format != Format)
                throw new InvalidDataException("Không phải file xuất từ plugin Figma (*.unity.json).");
            if (data.version > MaxVersion)
                throw new InvalidDataException($"File phiên bản {data.version}, importer chỉ hỗ trợ tới {MaxVersion}. Hãy cập nhật package.");

            var report = new FigmaImportReport { Source = data.source };
            var ctx = new ImportContext { Folders = folders.Normalized(), Index = new FigmaAssetIndex(), Report = report };
            if (data.warnings != null)
                foreach (var w in data.warnings) report.Warnings.Add($"[Figma] {w.node}: {w.message}");

            ctx.UseTmp = textMode == FigmaTextMode.TextMeshPro || (textMode == FigmaTextMode.FromFile && data.textMode != "legacy");
#if !FIGMA_TMP
            if (ctx.UseTmp && HasText(data))
                report.Warnings.Add("Project chưa cài TextMeshPro (com.unity.textmeshpro): dựng bằng Legacy Text");
            ctx.UseTmp = false;
#endif
            report.TextComponent = ctx.UseTmp ? "TextMeshPro" : "Legacy Text";

            ctx.Sprites = ImportSprites(data.sprites ?? Array.Empty<FigmaSprite>(), ctx);
            // Plugin xuất component trước, màn hình dùng component sau.
            foreach (var def in data.prefabs ?? Array.Empty<FigmaPrefab>())
            {
                try
                {
                    ctx.Prefabs[def.key] = BuildPrefab(def, ctx);
                }
                catch (Exception e)
                {
                    report.Warnings.Add($"{def.name}: không dựng được prefab: {e.Message}");
                    Debug.LogException(e);
                }
            }
            if (ctx.UsedFonts) report.Warnings.InsertRange(0, ctx.Fonts.ReportSubstitutions());
            AssetDatabase.SaveAssets();
            return report;
        }

        static bool HasText(FigmaExport data)
        {
            foreach (var p in data.prefabs ?? Array.Empty<FigmaPrefab>())
            foreach (var n in p.nodes ?? Array.Empty<FigmaNode>())
                if (n.kind == "text") return true;
            return false;
        }

        // ------------------------------------------------------------------ đường dẫn / asset

        internal static string NormalizeRoot(string root)
        {
            root = (root ?? "").Replace('\\', '/').Trim().TrimEnd('/');
            if (root != "Assets" && !root.StartsWith("Assets/", StringComparison.Ordinal))
                throw new ArgumentException("Thư mục xuất phải nằm trong Assets/ (ví dụ Assets/UI/Figma).");
            return root;
        }

        /// <summary>Chặn đường dẫn trong file JSON thoát ra ngoài thư mục xuất.</summary>
        internal static string SafeRelative(string path)
        {
            path = (path ?? "").Replace('\\', '/').Trim('/');
            if (path.Length == 0 || path.Contains(":") || Array.IndexOf(path.Split('/'), "..") >= 0)
                throw new InvalidDataException($"Đường dẫn không hợp lệ: \"{path}\"");
            return path;
        }

        internal static string SafeFileName(string name)
        {
            foreach (var c in Path.GetInvalidFileNameChars()) name = name.Replace(c, '_');
            return name.Replace('#', '_');
        }

        static string FullPath(string assetPath) =>
            Path.Combine(Directory.GetParent(Application.dataPath).FullName, assetPath);

        static void EnsureFolder(string assetPath) =>
            Directory.CreateDirectory(Path.GetDirectoryName(FullPath(assetPath)));

        /// <summary>Tạo thư mục qua AssetDatabase (cần trước AssetDatabase.CreateAsset).</summary>
        internal static void EnsureAssetFolder(string folder)
        {
            if (AssetDatabase.IsValidFolder(folder)) return;
            if (Directory.Exists(FullPath(folder)))
            {
                AssetDatabase.Refresh();
                if (AssetDatabase.IsValidFolder(folder)) return;
            }
            var slash = folder.LastIndexOf('/');
            EnsureAssetFolder(folder.Substring(0, slash));
            AssetDatabase.CreateFolder(folder.Substring(0, slash), folder.Substring(slash + 1));
        }

        internal const string DefaultSettingsPath = "Assets/Editor/FigmaToUnitySettings.asset";

        /// <summary>Bảng font: tìm theo kiểu asset trong cả project; chưa có thì tạo ở Assets/Editor.</summary>
        internal static FigmaToUnitySettings LoadOrCreateSettings()
        {
            foreach (var guid in AssetDatabase.FindAssets("t:" + nameof(FigmaToUnitySettings)))
            {
                var found = AssetDatabase.LoadAssetAtPath<FigmaToUnitySettings>(AssetDatabase.GUIDToAssetPath(guid));
                if (found != null) return found;
            }
            EnsureAssetFolder("Assets/Editor");
            var settings = ScriptableObject.CreateInstance<FigmaToUnitySettings>();
            AssetDatabase.CreateAsset(settings, DefaultSettingsPath);
            return settings;
        }

        // ------------------------------------------------------------------ sprite

        static Dictionary<string, Sprite> ImportSprites(FigmaSprite[] defs, ImportContext ctx)
        {
            var report = ctx.Report;
            var paths = new Dictionary<string, string>();
            var ids = new Dictionary<string, string>();
            var used = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            var created = new HashSet<string>();
            var borders = new Dictionary<string, Vector4>(); // asset -> border 9-slice từ Figma
            foreach (var s in defs)
            {
                // Sprite đã import trước (kể cả đã bị chuyển thư mục) -> ghi đè tại chỗ.
                // Chưa có -> thư mục Sprite (ảnh của màn) / Sprite dùng chung (ảnh của component), không ghi đè sprite khác.
                var id = string.IsNullOrEmpty(s.slot) ? s.key : s.slot;
                var shared = IsShared(s);
                var assetPath = ctx.Index.Find(id) ?? ctx.Index.Find(s.key);
                if (assetPath != null) used.Add(assetPath);
                else assetPath = FreePath(shared ? SharedPath(s.path, ctx.Folders.sharedSprites) : $"{ctx.Folders.sprites}/{SafeRelative(s.path)}", id, s.key, used);
                ids[assetPath] = id;
                var bytes = Convert.FromBase64String(s.base64 ?? "");
                var full = FullPath(assetPath);
                EnsureFolder(assetPath);
                var exists = File.Exists(full);
                if (exists && SameBytes(full, bytes))
                {
                    report.SpritesUnchanged++;
                }
                else
                {
                    File.WriteAllBytes(full, bytes);
                    report.SpritesWritten++;
                    if (!exists)
                    {
                        created.Add(assetPath);
                        if (shared) report.SharedSprites.Add(assetPath);
                    }
                }
                paths[s.key] = assetPath;
                if (s.border != Vector4.zero) borders[assetPath] = s.border;
            }
            AssetDatabase.Refresh();

            // Ảnh mới -> kiểu Sprite. Ảnh đã có: chỉ sửa nếu chưa phải Sprite, giữ nén / atlas dev đã chỉnh.
            // Border: component 9-slice trong Figma là nguồn (luôn ghi), còn lại giữ border dev tự đặt.
            AssetDatabase.StartAssetEditing();
            try
            {
                foreach (var assetPath in new HashSet<string>(paths.Values))
                {
                    if (!(AssetImporter.GetAtPath(assetPath) is TextureImporter ti)) continue;
                    var setType = created.Contains(assetPath) || ti.textureType != TextureImporterType.Sprite;
                    var hasBorder = borders.TryGetValue(assetPath, out var border);
                    var setBorder = hasBorder && (setType || ti.spriteBorder != border);
                    if (!setType && !setBorder) continue;
                    if (setType)
                    {
                        ti.textureType = TextureImporterType.Sprite;
                        ti.spriteImportMode = SpriteImportMode.Single;
                        ti.mipmapEnabled = false;
                        ti.alphaIsTransparency = true;
                    }
                    if (hasBorder)
                    {
                        ti.spriteBorder = border;
                        report.SlicedSprites++;
                    }
                    ti.SaveAndReimport();
                }
                foreach (var kv in ids) ctx.Index.Mark(kv.Key, kv.Value);
            }
            finally
            {
                AssetDatabase.StopAssetEditing();
            }

            var result = new Dictionary<string, Sprite>();
            foreach (var kv in paths)
            {
                var sprite = AssetDatabase.LoadAssetAtPath<Sprite>(kv.Value);
                if (sprite != null) result[kv.Key] = sprite;
                else report.Warnings.Add($"Không nạp được sprite {kv.Value}");
            }
            return result;
        }

        internal const string UnsortedFolder = "_Unsorted";

        static bool IsShared(FigmaSprite s) =>
            s.scope == "shared" || (string.IsNullOrEmpty(s.scope) && !(s.path ?? "").StartsWith("Screens/", StringComparison.Ordinal));

        /// <summary>
        /// &lt;Sprite dùng chung&gt;/&lt;nhóm&gt;/&lt;file&gt;. Nhóm khớp hoa thường với thư mục con có sẵn
        /// (Figma "button" + Unity có "Button" -> dùng "Button"). Không có nhóm -> _Unsorted/.
        /// </summary>
        internal static string SharedPath(string path, string sharedRoot)
        {
            var rel = SafeRelative(path);
            if (rel.StartsWith("Shared/", StringComparison.OrdinalIgnoreCase)) rel = rel.Substring(7); // file xuất bản cũ
            var slash = rel.LastIndexOf('/');
            if (slash < 0) return $"{sharedRoot}/{UnsortedFolder}/{rel}";
            var folder = sharedRoot;
            foreach (var segment in rel.Substring(0, slash).Split('/'))
            {
                var match = segment;
                if (AssetDatabase.IsValidFolder(folder))
                {
                    foreach (var sub in AssetDatabase.GetSubFolders(folder))
                    {
                        var name = sub.Substring(sub.LastIndexOf('/') + 1);
                        if (string.Equals(name, segment, StringComparison.OrdinalIgnoreCase)) match = name;
                    }
                }
                folder += "/" + match;
            }
            return $"{folder}/{rel.Substring(slash + 1)}";
        }

        /// <summary>
        /// Đường dẫn trống cho sprite: bỏ qua đường dẫn đã dùng trong lần import này và file đang thuộc layer / component khác
        /// (id khác) -> thêm hậu tố _2, _3… File chưa đánh dấu id (bản cũ) vẫn được ghi đè như trước.
        /// </summary>
        static string FreePath(string path, string id, string key, HashSet<string> used)
        {
            var dot = path.LastIndexOf('.');
            var hasExt = dot > path.LastIndexOf('/');
            var stem = hasExt ? path.Substring(0, dot) : path;
            var ext = hasExt ? path.Substring(dot) : "";
            for (var n = 1; ; n++)
            {
                var candidate = n == 1 ? path : $"{stem}_{n}{ext}";
                if (used.Contains(candidate)) continue;
                var owner = FigmaAssetIndex.IdOf(candidate);
                if (owner != null && owner != id && owner != key) continue;
                used.Add(candidate);
                return candidate;
            }
        }

        static bool SameBytes(string file, byte[] bytes)
        {
            var info = new FileInfo(file);
            if (info.Length != bytes.Length) return false;
            var old = File.ReadAllBytes(file);
            for (var i = 0; i < old.Length; i++)
                if (old[i] != bytes[i]) return false;
            return true;
        }

        // ------------------------------------------------------------------ prefab

        static GameObject BuildPrefab(FigmaPrefab def, ImportContext ctx)
        {
            if (def.nodes == null || def.nodes.Length == 0) throw new InvalidDataException("Prefab không có node");
            // Prefab đã import trước (kể cả đã bị chuyển thư mục / đổi tên) -> cập nhật tại chỗ.
            var assetPath = ctx.Index.Find(def.key) ?? $"{ctx.Folders.prefabs}/{SafeRelative(def.path)}.prefab";
            var isNew = AssetDatabase.LoadAssetAtPath<GameObject>(assetPath) == null;
            if (isNew) CreateEmptyPrefab(assetPath, def.nodes[0].name);

            var contents = PrefabUtility.LoadPrefabContents(assetPath);
            try
            {
                var objects = new GameObject[def.nodes.Length];
                var used = new HashSet<GameObject>();
                var occurrences = new Dictionary<string, int>();
                var siblings = new Dictionary<int, int>();

                objects[0] = contents;
                used.Add(contents);
                Ensure<FigmaLayer>(contents).figmaId = def.nodes[0].id;
                Apply(contents, def.nodes[0], ctx, def.name);

                for (var i = 1; i < def.nodes.Length; i++)
                {
                    var node = def.nodes[i];
                    if (node.parent < 0 || node.parent >= i || objects[node.parent] == null) continue;
                    var parent = objects[node.parent].transform;
                    var key = MakeKey(occurrences, node.parent, node.name);
                    var go = FindChild(parent, key);

                    go = node.kind == "prefab"
                        ? EnsurePrefabInstance(go, parent, node, ctx, def.name)
                        : EnsurePlainObject(go, parent, node.name);

                    var layer = Ensure<FigmaLayer>(go);
                    layer.key = key;
                    layer.figmaId = node.id;

                    // Thứ tự vẽ: layer dưới trong Figma = con đứng trước trong Unity.
                    siblings.TryGetValue(node.parent, out var index);
                    go.transform.SetSiblingIndex(index);
                    siblings[node.parent] = index + 1;

                    Apply(go, node, ctx, def.name);
                    objects[i] = go;
                    used.Add(go);
                }

                RemoveStale(contents, used);
                var saved = PrefabUtility.SaveAsPrefabAsset(contents, assetPath, out var success);
                if (!success) throw new IOException($"Không lưu được {assetPath}");
                ctx.Index.Mark(assetPath, def.key);
                ctx.Report.Prefabs.Add((isNew ? "+ " : "↻ ") + assetPath);
                return saved;
            }
            finally
            {
                PrefabUtility.UnloadPrefabContents(contents);
            }
        }

        /// <summary>Tạo prefab rỗng (dựng trong preview scene để không đụng tới scene đang mở).</summary>
        static void CreateEmptyPrefab(string assetPath, string name)
        {
            EnsureFolder(assetPath);
            var scene = EditorSceneManager.NewPreviewScene();
            try
            {
                var go = new GameObject(name, typeof(RectTransform));
                SceneManager.MoveGameObjectToScene(go, scene);
                go.layer = UiLayer;
                PrefabUtility.SaveAsPrefabAsset(go, assetPath, out var success);
                if (!success) throw new IOException($"Không tạo được {assetPath}");
            }
            finally
            {
                EditorSceneManager.ClosePreviewScene(scene);
            }
        }

        static int UiLayer
        {
            get
            {
                var layer = LayerMask.NameToLayer("UI");
                return layer < 0 ? 0 : layer;
            }
        }

        static string MakeKey(Dictionary<string, int> occurrences, int parent, string name)
        {
            var id = parent + "\n" + name;
            occurrences.TryGetValue(id, out var n);
            occurrences[id] = n + 1;
            return n == 0 ? name : $"{name}#{n + 1}";
        }

        static GameObject FindChild(Transform parent, string key)
        {
            for (var i = 0; i < parent.childCount; i++)
            {
                var child = parent.GetChild(i);
                if (child.TryGetComponent<FigmaLayer>(out var layer) && layer.key == key) return child.gameObject;
            }
            return null;
        }

        static GameObject CreateChild(Transform parent, string name)
        {
            var go = new GameObject(name, typeof(RectTransform));
            go.layer = UiLayer;
            go.transform.SetParent(parent, false);
            return go;
        }

        static GameObject EnsurePlainObject(GameObject go, Transform parent, string name)
        {
            // Trước là prefab lồng, giờ là layer thường -> tạo lại.
            if (go != null && PrefabUtility.IsOutermostPrefabInstanceRoot(go))
            {
                Object.DestroyImmediate(go);
                go = null;
            }
            return go != null ? go : CreateChild(parent, name);
        }

        static GameObject EnsurePrefabInstance(GameObject go, Transform parent, FigmaNode node, ImportContext ctx, string prefabName)
        {
            if (!ctx.Prefabs.TryGetValue(node.prefab ?? "", out var asset) || asset == null)
            {
                ctx.Warn($"{prefabName}/{node.name}", "thiếu prefab component, tạo object rỗng");
                return EnsurePlainObject(go, parent, node.name);
            }
            if (go != null && PrefabUtility.IsOutermostPrefabInstanceRoot(go) &&
                PrefabUtility.GetCorrespondingObjectFromSource(go) == asset)
                return go;
            if (go != null) Object.DestroyImmediate(go);
            var instance = (GameObject)PrefabUtility.InstantiatePrefab(asset, parent);
            instance.name = node.name;
            return instance;
        }

        /// <summary>Xoá object do Figma sinh ra (có FigmaLayer) mà lần này không còn trong Figma.</summary>
        static void RemoveStale(GameObject root, HashSet<GameObject> used)
        {
            foreach (var layer in root.GetComponentsInChildren<FigmaLayer>(true))
            {
                if (layer == null) continue; // đã bị xoá cùng cha
                var go = layer.gameObject;
                if (used.Contains(go)) continue;
                // Bên trong prefab lồng: do prefab component tự quản lý.
                if (PrefabUtility.IsPartOfPrefabInstance(go) && !PrefabUtility.IsOutermostPrefabInstanceRoot(go)) continue;
                Object.DestroyImmediate(go);
            }
        }

        static T Ensure<T>(GameObject go) where T : Component =>
            go.TryGetComponent<T>(out var c) ? c : go.AddComponent<T>();

        /// <summary>
        /// Lấy / thêm Graphic kiểu T. Object chỉ có 1 Graphic: Graphic do importer tạo (Image / Text / TMP) được thay,
        /// Graphic dev tự đổi (RawImage…) thì giữ nguyên và bỏ qua.
        /// </summary>
        internal static T EnsureGraphic<T>(GameObject go, ImportContext ctx, string where) where T : Graphic
        {
            if (go.TryGetComponent<T>(out var existing)) return existing;
            if (go.TryGetComponent<Graphic>(out var other))
            {
                if (!IsGeneratedGraphic(other))
                {
                    ctx.Warn(where, $"đã có {other.GetType().Name}, không thay bằng {typeof(T).Name}");
                    return null;
                }
                var wasText = !(other is Image);
                Object.DestroyImmediate(other);
                // Text -> ảnh: bỏ Outline / Shadow của chữ.
                if (wasText && typeof(T) == typeof(Image))
                    foreach (var s in go.GetComponents<Shadow>()) Object.DestroyImmediate(s);
            }
            var graphic = go.AddComponent<T>();
            graphic.raycastTarget = false; // bật lại cho nút bấm khi cần
            return graphic;
        }

        static bool IsGeneratedGraphic(Graphic g) =>
            g is Image || g is Text
#if FIGMA_TMP
            || g is TMP_Text
#endif
            ;

        // ------------------------------------------------------------------ thuộc tính

        static void Apply(GameObject go, FigmaNode node, ImportContext ctx, string prefabName)
        {
            go.name = node.name;
            go.SetActive(node.active);

            var rt = go.transform as RectTransform;
            if (rt == null) rt = go.AddComponent<RectTransform>();
            rt.pivot = new Vector2(0.5f, 0.5f);
            rt.anchorMin = node.anchorMin;
            rt.anchorMax = node.anchorMax;
            rt.offsetMin = node.offsetMin;
            rt.offsetMax = node.offsetMax;
            rt.localRotation = Quaternion.Euler(0f, 0f, node.rotation);
            rt.localScale = new Vector3(node.scale.x == 0f ? 1f : node.scale.x, node.scale.y == 0f ? 1f : node.scale.y, 1f);

            var where = $"{prefabName}/{node.name}";
            if (node.kind == "text" && node.text != null)
            {
#if FIGMA_TMP
                if (ctx.UseTmp) FigmaTextBuilder.ApplyTmp(go, node.text, ctx, where);
                else
#endif
                    FigmaTextBuilder.ApplyLegacy(go, node.text, ctx, where);
                ctx.Report.Texts++;
            }
            else if (node.image)
            {
                ApplyImage(go, node, ctx, where);
            }

            if (node.alpha < 0.999f)
            {
                Ensure<CanvasGroup>(go).alpha = Mathf.Clamp01(node.alpha);
            }
            else if (go.TryGetComponent<CanvasGroup>(out var group))
            {
                group.alpha = 1f;
            }

            if (node.mask) Ensure<RectMask2D>(go);
        }

        static void ApplyImage(GameObject go, FigmaNode node, ImportContext ctx, string where)
        {
            var created = !go.TryGetComponent<Image>(out _);
            var image = EnsureGraphic<Image>(go, ctx, where);
            if (image == null) return;
            if (created) image.type = Image.Type.Simple;

            Sprite sprite = null;
            if (!string.IsNullOrEmpty(node.sprite) && !ctx.Sprites.TryGetValue(node.sprite, out sprite))
                ctx.Warn(where, "thiếu sprite");
            image.sprite = sprite;
            image.color = node.color;
            // Sprite đã đặt 9-slice -> Sliced. Giữ nguyên Tiled / Filled nếu dev đã chọn.
            if (sprite != null && sprite.border != Vector4.zero && image.type == Image.Type.Simple)
                image.type = Image.Type.Sliced;
        }
    }
}
