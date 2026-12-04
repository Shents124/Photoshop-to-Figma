using System.Collections.Generic;
using System.IO;
using System.Text.RegularExpressions;
using UnityEditor;
using UnityEngine;
#if FIGMA_TMP
using TMPro;
#endif

namespace ZBase.FigmaToUnity.Editor
{
    /// <summary>
    /// Font Figma (family + style) -> Font / TMP_FontAsset trong project. Thứ tự:
    /// 1. Bảng font trong FigmaToUnitySettings.
    /// 2. Asset trùng tên: "Roboto-Bold", "Roboto Bold", "Roboto-Bold SDF"… (bỏ dấu, hoa thường, đuôi SDF).
    /// 3. Cùng họ, kiểu Regular + in đậm / nghiêng giả lập.
    /// 4. Font mặc định (settings, rồi mặc định của Unity / TMP).
    /// Font không tìm được đúng được ghi vào <see cref="Substituted"/> và thêm vào bảng font để điền.
    /// </summary>
    internal sealed class FigmaFonts
    {
        readonly FigmaToUnitySettings _settings;
        readonly Dictionary<string, Font> _legacy;
#if FIGMA_TMP
        readonly Dictionary<string, TMP_FontAsset> _tmp;
#endif
        public readonly SortedDictionary<string, string> Substituted = new SortedDictionary<string, string>();

        public FigmaFonts(FigmaToUnitySettings settings, bool tmp)
        {
            _settings = settings;
#if FIGMA_TMP
            if (tmp)
            {
                _tmp = Index<TMP_FontAsset>("t:TMP_FontAsset");
                return;
            }
#endif
            _legacy = Index<Font>("t:Font");
        }

        static Dictionary<string, T> Index<T>(string filter) where T : Object
        {
            var map = new Dictionary<string, T>();
            foreach (var guid in AssetDatabase.FindAssets(filter))
            {
                var path = AssetDatabase.GUIDToAssetPath(guid);
                var asset = AssetDatabase.LoadAssetAtPath<T>(path);
                if (asset == null) continue;
                foreach (var name in new[] { asset.name, Path.GetFileNameWithoutExtension(path) })
                {
                    var key = AssetKey(name);
                    if (key.Length > 0 && !map.ContainsKey(key)) map[key] = asset;
                }
            }
            return map;
        }

        static string Norm(string s) => Regex.Replace((s ?? "").ToLowerInvariant(), "[^a-z0-9]", "");

        static string AssetKey(string name)
        {
            var key = Norm(name);
            return key.EndsWith("sdf") ? key.Substring(0, key.Length - 3) : key;
        }

        static bool IsRegular(string style)
        {
            var s = Norm(style);
            return s == "" || s == "regular" || s == "normal" || s == "book" || s == "roman";
        }

        static IEnumerable<string> Keys(string family, string style)
        {
            var f = Norm(family);
            yield return f + Norm(style);
            if (IsRegular(style))
            {
                yield return f;
                yield return f + "regular";
            }
        }

        internal static bool IsBold(string style)
        {
            var s = (style ?? "").ToLowerInvariant();
            return s.Contains("bold") || s.Contains("black") || s.Contains("heavy");
        }

        internal static bool IsItalic(string style)
        {
            var s = (style ?? "").ToLowerInvariant();
            return s.Contains("italic") || s.Contains("oblique");
        }

        FigmaFontMapping Mapping(string family, string style)
        {
            var id = $"{family}/{style}";
            foreach (var m in _settings.fonts)
                if (m != null && m.figmaFont == id) return m;
            return null;
        }

        static bool TryFind<T>(Dictionary<string, T> map, string family, string style, out T asset)
        {
            if (map != null)
                foreach (var key in Keys(family, style))
                    if (map.TryGetValue(key, out asset)) return true;
            asset = default;
            return false;
        }

        void Substitute(string family, string style, Object used) =>
            Substituted[$"{family}/{style}"] = used != null ? used.name : "(không có font)";

        public Font Legacy(string family, string style, out FontStyle faux)
        {
            faux = FontStyle.Normal;
            var mapped = Mapping(family, style);
            if (mapped != null && mapped.legacy != null) return mapped.legacy;
            if (TryFind(_legacy, family, style, out var font)) return font;

            var bold = IsBold(style);
            var italic = IsItalic(style);
            faux = bold && italic ? FontStyle.BoldAndItalic : bold ? FontStyle.Bold : italic ? FontStyle.Italic : FontStyle.Normal;
            if (!TryFind(_legacy, family, "Regular", out font))
                font = _settings.defaultLegacyFont != null ? _settings.defaultLegacyFont : BuiltinFont();
            Substitute(family, style, font);
            return font;
        }

        static Font BuiltinFont()
        {
            foreach (var name in new[] { "LegacyRuntime.ttf", "Arial.ttf" })
            {
                try
                {
                    var font = Resources.GetBuiltinResource<Font>(name);
                    if (font != null) return font;
                }
                catch (System.ArgumentException)
                {
                    // bản Unity khác tên font mặc định
                }
            }
            return null;
        }

#if FIGMA_TMP
        public TMP_FontAsset Tmp(string family, string style, out FontStyles faux)
        {
            faux = FontStyles.Normal;
            var mapped = Mapping(family, style);
            if (mapped != null && mapped.tmp is TMP_FontAsset m) return m;
            if (TryFind(_tmp, family, style, out var asset)) return asset;

            if (IsBold(style)) faux |= FontStyles.Bold;
            if (IsItalic(style)) faux |= FontStyles.Italic;
            if (!TryFind(_tmp, family, "Regular", out asset))
                asset = _settings.defaultTmpFont as TMP_FontAsset ?? DefaultTmpFont();
            Substitute(family, style, asset);
            return asset;
        }

        static TMP_FontAsset DefaultTmpFont()
        {
            // Đọc thẳng file settings: gọi TMP_Settings.instance khi chưa import "TMP Essential Resources" sẽ bật cửa sổ import.
            var settings = Resources.Load<TMP_Settings>("TMP Settings");
            return settings != null ? TMP_Settings.defaultFontAsset : null;
        }
#endif

        /// <summary>Thêm font chưa map vào bảng font (để dev điền asset), trả về cảnh báo.</summary>
        public List<string> ReportSubstitutions()
        {
            var warnings = new List<string>();
            var changed = false;
            foreach (var kv in Substituted)
            {
                var slash = kv.Key.IndexOf('/');
                if (Mapping(kv.Key.Substring(0, slash), kv.Key.Substring(slash + 1)) == null)
                {
                    _settings.fonts.Add(new FigmaFontMapping { figmaFont = kv.Key });
                    changed = true;
                }
                warnings.Add($"Font \"{kv.Key}\" chưa có trong project → dùng {kv.Value}. Điền font vào bảng font (FigmaToUnitySettings)");
            }
            if (changed) EditorUtility.SetDirty(_settings);
            return warnings;
        }
    }
}
