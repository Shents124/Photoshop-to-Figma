using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;
using UnityEditor;
using UnityEngine;
using UnityEngine.UI;
using Object = UnityEngine.Object;
#if FIGMA_TMP
using TMPro;
#endif

namespace ZBase.FigmaToUnity.Editor
{
    /// <summary>Dựng chữ từ node text của Figma: UnityEngine.UI.Text (Legacy) hoặc TextMeshProUGUI.</summary>
    internal static class FigmaTextBuilder
    {
        // ------------------------------------------------------------------ Legacy Text

        public static void ApplyLegacy(GameObject go, FigmaText t, ImportContext ctx, string where)
        {
            var text = FigmaPrefabImporter.EnsureGraphic<Text>(go, ctx, where);
            if (text == null) return;
            var font = ctx.Fonts.Legacy(t.fontFamily, t.fontStyle, out var faux);
            text.font = font;
            text.fontStyle = faux;
            text.fontSize = Mathf.Max(1, Mathf.RoundToInt(t.fontSize));
            text.color = t.color;
            text.alignment = LegacyAnchor(t.alignH, t.alignV);
            text.horizontalOverflow = t.autoWidth ? HorizontalWrapMode.Overflow : HorizontalWrapMode.Wrap;
            text.verticalOverflow = VerticalWrapMode.Overflow;
            text.lineSpacing = t.lineHeight > 0 ? LegacyLineSpacing(font, t) : 1f;
            text.supportRichText = true;
            text.text = Content(t, true, ctx, where);

            if (Mathf.Abs(t.letterSpacing) >= 0.5f) ctx.Warn(where, "Legacy Text không có giãn chữ (letter spacing), bỏ qua");
            if (t.underline || t.strikethrough) ctx.Warn(where, "Legacy Text không có gạch chân / gạch ngang, bỏ qua");
            if (t.textCase != null && t.textCase.StartsWith("SMALL_CAPS", StringComparison.Ordinal))
                ctx.Warn(where, "Legacy Text không có small caps, bỏ qua");

            // Outline trước Shadow: bóng đổ phủ cả viền như trong Figma / Photoshop.
            SetEffect<Outline>(go, t.outline, o =>
            {
                var d = t.outlinePosition == "OUTSIDE" ? t.outlineWidth : t.outlineWidth * 0.5f;
                o.effectColor = t.outlineColor;
                o.effectDistance = new Vector2(d, -d);
            });
            SetEffect<Shadow>(go, t.shadow, s =>
            {
                s.effectColor = t.shadowColor;
                s.effectDistance = new Vector2(t.shadowOffset.x, -t.shadowOffset.y);
            });
        }

        static TextAnchor LegacyAnchor(string h, string v)
        {
            var col = h == "CENTER" ? 1 : h == "RIGHT" ? 2 : 0;
            var row = v == "CENTER" ? 1 : v == "BOTTOM" ? 2 : 0;
            return (TextAnchor)(row * 3 + col); // UpperLeft, UpperCenter, UpperRight, MiddleLeft…
        }

        /// <summary>lineSpacing của Legacy Text là hệ số nhân chiều cao dòng mặc định của font.</summary>
        static float LegacyLineSpacing(Font font, FigmaText t)
        {
            var ratio = font != null && font.fontSize > 0 && font.lineHeight > 0 ? (float)font.lineHeight / font.fontSize : 1.15f;
            return Mathf.Clamp(t.lineHeight / (t.fontSize * ratio), 0.3f, 3f);
        }

        /// <summary>Outline / Shadow (đúng kiểu, Outline cũng là Shadow nên không dùng GetComponent&lt;Shadow&gt;).</summary>
        static void SetEffect<T>(GameObject go, bool on, Action<T> apply) where T : Shadow
        {
            T found = null;
            foreach (var s in go.GetComponents<Shadow>())
            {
                if (s.GetType() != typeof(T)) continue;
                found = (T)s;
                break;
            }
            if (!on)
            {
                if (found != null) Object.DestroyImmediate(found);
                return;
            }
            if (found == null) found = go.AddComponent<T>();
            apply(found);
        }

        // ------------------------------------------------------------------ nội dung / rich text

        static bool HasRuns(FigmaText t) => t.runs != null && t.runs.Length > 1;

        static bool SameColor(Color a, Color b) =>
            Mathf.Abs(a.r - b.r) < 0.005f && Mathf.Abs(a.g - b.g) < 0.005f &&
            Mathf.Abs(a.b - b.b) < 0.005f && Mathf.Abs(a.a - b.a) < 0.005f;

        /// <summary>
        /// Chữ + rich text cho đoạn khác kiểu (màu, cỡ, đậm, nghiêng). Legacy không có textCase -> đổi hoa/thường sẵn;
        /// TMP giữ nguyên chữ gốc và dùng FontStyles.UpperCase (tốt cho dịch đa ngôn ngữ).
        /// </summary>
        internal static string Content(FigmaText t, bool legacy, ImportContext ctx, string where)
        {
            var chars = t.characters ?? "";
            string Case(string s) =>
                !legacy ? s : t.textCase == "UPPER" ? s.ToUpperInvariant() : t.textCase == "LOWER" ? s.ToLowerInvariant() : s;
            if (!HasRuns(t)) return Case(chars);

            var sb = new StringBuilder();
            var warnedFamily = false;
            var tags = new List<string>();
            foreach (var r in t.runs)
            {
                var start = Mathf.Clamp(r.start, 0, chars.Length);
                var end = Mathf.Clamp(r.end, start, chars.Length);
                if (end == start) continue;
                tags.Clear();
                if (!SameColor(r.color, t.color)) tags.Add("color=#" + ColorUtility.ToHtmlStringRGBA(r.color));
                if (Mathf.Abs(r.fontSize - t.fontSize) >= 0.5f)
                    tags.Add("size=" + Mathf.RoundToInt(r.fontSize).ToString(CultureInfo.InvariantCulture));
                if (FigmaFonts.IsBold(r.fontStyle) && !FigmaFonts.IsBold(t.fontStyle)) tags.Add("b");
                if (FigmaFonts.IsItalic(r.fontStyle) && !FigmaFonts.IsItalic(t.fontStyle)) tags.Add("i");
                if (r.fontFamily != t.fontFamily && !warnedFamily)
                {
                    ctx.Warn(where, $"Nhiều font trong 1 text ({r.fontFamily}): dùng font chính {t.fontFamily}");
                    warnedFamily = true;
                }
                foreach (var tag in tags) sb.Append('<').Append(tag).Append('>');
                sb.Append(Case(chars.Substring(start, end - start)));
                for (var i = tags.Count - 1; i >= 0; i--) sb.Append("</").Append(tags[i].Split('=')[0]).Append('>');
            }
            return sb.ToString();
        }

#if FIGMA_TMP
        // ------------------------------------------------------------------ TextMeshPro

        public static void ApplyTmp(GameObject go, FigmaText t, ImportContext ctx, string where)
        {
            var tmp = FigmaPrefabImporter.EnsureGraphic<TextMeshProUGUI>(go, ctx, where);
            if (tmp == null) return;
            // Viền / bóng của TMP nằm ở material: bỏ Outline / Shadow còn lại từ lần dựng Legacy.
            SetEffect<Outline>(go, false, null);
            SetEffect<Shadow>(go, false, null);
            var font = ctx.Fonts.Tmp(t.fontFamily, t.fontStyle, out var style);
            // Chỉ gán khi đổi font: gán font sẽ reset material, làm mất preset dev đã chọn.
            if (font != null && tmp.font != font) tmp.font = font;
            tmp.fontSize = t.fontSize;

            switch (t.textCase)
            {
                case "UPPER": style |= FontStyles.UpperCase; break;
                case "LOWER": style |= FontStyles.LowerCase; break;
                case "SMALL_CAPS":
                case "SMALL_CAPS_FORCED": style |= FontStyles.SmallCaps; break;
            }
            if (t.underline) style |= FontStyles.Underline;
            if (t.strikethrough) style |= FontStyles.Strikethrough;
            tmp.fontStyle = style;
            tmp.color = t.color;
            tmp.alignment = TmpAlignment(t.alignH, t.alignV);
#pragma warning disable 0618 // ugui 2.x khuyên dùng textWrappingMode; thuộc tính cũ vẫn chạy trên cả TMP 3.x
            tmp.enableWordWrapping = !t.autoWidth;
#pragma warning restore 0618
            tmp.overflowMode = TextOverflowModes.Overflow;
            tmp.characterSpacing = t.letterSpacing;
            var f = tmp.font;
            tmp.lineSpacing = t.lineHeight > 0 && f != null && f.faceInfo.pointSize > 0
                ? (t.lineHeight / t.fontSize - f.faceInfo.lineHeight / f.faceInfo.pointSize) * 100f
                : 0f;
            tmp.richText = true;
            tmp.text = Content(t, false, ctx, where);

            var preset = TmpPreset(f, t, ctx, where);
            if (preset != null) tmp.fontSharedMaterial = preset;
            else if (f != null && IsGeneratedPreset(tmp.fontSharedMaterial)) tmp.fontSharedMaterial = f.material;
        }

        static TextAlignmentOptions TmpAlignment(string h, string v)
        {
            var top = v == "TOP";
            var bottom = v == "BOTTOM";
            switch (h)
            {
                case "CENTER":
                    return top ? TextAlignmentOptions.Top : bottom ? TextAlignmentOptions.Bottom : TextAlignmentOptions.Center;
                case "RIGHT":
                    return top ? TextAlignmentOptions.TopRight : bottom ? TextAlignmentOptions.BottomRight : TextAlignmentOptions.Right;
                case "JUSTIFIED":
                    return top ? TextAlignmentOptions.TopJustified : bottom ? TextAlignmentOptions.BottomJustified : TextAlignmentOptions.Justified;
                default:
                    return top ? TextAlignmentOptions.TopLeft : bottom ? TextAlignmentOptions.BottomLeft : TextAlignmentOptions.Left;
            }
        }

        static bool IsGeneratedPreset(Material mat) =>
            mat != null && (FigmaAssetIndex.IdOf(AssetDatabase.GetAssetPath(mat)) ?? "").StartsWith("mat:", StringComparison.Ordinal);

        /// <summary>
        /// Viền / bóng của TMP nằm ở material -> tạo material preset dùng chung (Materials/), mỗi tổ hợp font + viền + bóng
        /// một file. Đã có thì dùng lại và không ghi đè (giữ chỉnh tay của dev).
        /// Độ dày quy đổi từ px theo SDF của font asset: ước lượng, nên kiểm tra bằng mắt.
        /// </summary>
        static Material TmpPreset(TMP_FontAsset font, FigmaText t, ImportContext ctx, string where)
        {
            if (!t.outline && !t.shadow) return null;
            var baseMat = font != null ? font.material : null;
            if (baseMat == null) return null;
            if (!baseMat.HasProperty("_OutlineWidth") || !baseMat.HasProperty("_UnderlayColor"))
            {
                ctx.Warn(where, $"Shader của {font.name} không có outline / underlay: bỏ qua viền, bóng");
                return null;
            }

            // Số px (canvas) ứng với 1 đơn vị khoảng cách SDF ở cỡ chữ này.
            var gradientScale = baseMat.HasProperty("_GradientScale") ? baseMat.GetFloat("_GradientScale") : font.atlasPadding + 1;
            var k = gradientScale * t.fontSize / Mathf.Max(1f, font.faceInfo.pointSize);
            float width = 0, dilate = 0;
            var clamped = false;
            if (t.outline)
            {
                // Viền TMP nằm giữa mép chữ; dilate đẩy mép chữ ra/vào để viền nằm ngoài / trong như Figma.
                var w = t.outlineWidth / k;
                width = Mathf.Clamp01(w);
                dilate = t.outlinePosition == "OUTSIDE" ? width : t.outlinePosition == "INSIDE" ? -width : 0f;
                clamped |= w > 1f || (t.outlinePosition != "CENTER" && 2f * width > 1f);
            }
            float offX = 0, offY = 0, softness = 0;
            if (t.shadow)
            {
                var x = t.shadowOffset.x / k;
                var y = -t.shadowOffset.y / k; // Figma: y dương = xuống; TMP: y dương = lên
                offX = Mathf.Clamp(x, -1f, 1f);
                offY = Mathf.Clamp(y, -1f, 1f);
                softness = Mathf.Clamp01(t.shadowBlur / k);
                clamped |= Mathf.Abs(x) > 1f || Mathf.Abs(y) > 1f;
            }
            if (clamped)
                ctx.Warn(where,
                    $"Viền / bóng quá lớn so với padding SDF của {font.name} ở cỡ {t.fontSize:0.#}: TMP vẽ mỏng / gần hơn thiết kế. " +
                    "Tạo font asset với Padding lớn hơn, hoặc chỉnh material preset đã tạo (thư mục Material)");

            var key = string.Format(CultureInfo.InvariantCulture,
                "{0} o{1}_{2:0.##}_{3:0.##} s{4}_{5:0.##}_{6:0.##}_{7:0.##}",
                font.name,
                t.outline ? ColorUtility.ToHtmlStringRGBA(t.outlineColor) : "-", width, dilate,
                t.shadow ? ColorUtility.ToHtmlStringRGBA(t.shadowColor) : "-", offX, offY, softness);
            var id = "mat:" + key;
            var path = ctx.Index.Find(id) ?? $"{ctx.Folders.materials}/{FigmaPrefabImporter.SafeFileName(key)}.mat";
            var existing = AssetDatabase.LoadAssetAtPath<Material>(path);
            if (existing != null)
            {
                ctx.Index.Mark(path, id);
                return existing;
            }

            var mat = new Material(baseMat) { name = key };
            if (t.outline)
            {
                mat.EnableKeyword("OUTLINE_ON");
                mat.SetFloat("_OutlineWidth", width);
                mat.SetColor("_OutlineColor", t.outlineColor);
                mat.SetFloat("_FaceDilate", dilate);
            }
            if (t.shadow)
            {
                mat.EnableKeyword("UNDERLAY_ON");
                mat.SetColor("_UnderlayColor", t.shadowColor);
                mat.SetFloat("_UnderlayOffsetX", offX);
                mat.SetFloat("_UnderlayOffsetY", offY);
                mat.SetFloat("_UnderlaySoftness", softness);
                mat.SetFloat("_UnderlayDilate", Mathf.Clamp(width + dilate, -1f, 1f)); // bóng gồm cả viền
            }
            ShaderUtilities.UpdateShaderRatios(mat);
            FigmaPrefabImporter.EnsureAssetFolder(path.Substring(0, path.LastIndexOf('/')));
            AssetDatabase.CreateAsset(mat, path);
            ctx.Index.Mark(path, id);
            ctx.Report.MaterialsCreated++;
            return mat;
        }
#endif
    }
}
