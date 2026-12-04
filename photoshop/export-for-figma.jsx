// export-for-figma.jsx
// Chuẩn bị file PSD trước khi import vào Figma bằng plugin "Image to Components".
//
// Cách chạy: Photoshop -> File -> Scripts -> Browse... -> chọn file này (với file PSD đang mở).
//
// Script KHÔNG sửa file gốc: nhân bản document, xử lý, rồi lưu thành <tên>_export.psd cạnh file gốc.
//  - Layer có Layer Style (stroke, shadow...), layer mask hoặc vector mask  -> Convert to Smart Object
//    (pixel của Smart Object đã gồm effect nên plugin đọc được đúng như nhìn thấy).
//  - Layer + các clipping mask phía trên nó                                -> gộp chung 1 Smart Object.
//  - Layer gắn NHÃN MÀU ĐỎ = layer component: cũng được gộp effect như trên, vì ảnh component
//    artist cắt ra thường đã gồm stroke -> khung layer (gồm stroke) khớp kích thước ảnh component.
//    Nhãn đỏ được giữ lại để plugin báo nếu không tìm thấy component cùng tên.
//  - Layer có Fill Opacity < 100%                                          -> Convert to Smart Object.
//  - Group có Layer Style / mask / clipping:
//      + không chứa layer nhãn đỏ (hoặc chính group gắn nhãn đỏ)            -> cả group thành 1 Smart Object.
//      + chứa layer nhãn đỏ -> giữ group (để còn instance component), liệt kê trong báo cáo.
//  - Group khác: giữ nguyên cấu trúc + tên, chỉ xử lý layer bên trong.
//  - Adjustment layer: không tự xử lý được -> liệt kê trong báo cáo.
//  - Tên layer -> snake_case ("Btn Close" -> "btn_close", "Nút đóng" -> "nut_dong", bỏ " copy 2").
//    Tên mặc định ("Layer 1", "Group 2", "Shape 3", "Vector Smart Object"...) -> báo CẦN ĐẶT LẠI TÊN.
//    Text layer chưa đặt tên (Photoshop lấy nội dung làm tên) -> báo nên đặt tên. Trùng tên trong group -> báo.
//  - Text layer (TEXT_AS_TEXT = true): giữ là CHỮ nếu chỉ có effect Figma dựng lại được
//    (1 Stroke màu trơn, Drop Shadow, Outer/Inner Glow, Inner Shadow, Color Overlay) và không có
//    mask / clipping. Text có Bevel, Gradient/Pattern Overlay, Satin, stroke gradient... -> Smart Object (ảnh).
//
// ExtendScript (ES3): không dùng let/const, arrow function, Array.indexOf, String.trim.

#target photoshop

(function () {
    var sTID = stringIDToTypeID;
    var cTID = charIDToTypeID;
    var MAX_LIST = 15;
    // false = mọi text có effect / fill opacity đều gộp thành ảnh như bản cũ.
    var TEXT_AS_TEXT = true;
    var TEXT_FX_OK = {
        frameFX: 1, frameFXMulti: 1, dropShadow: 1, dropShadowMulti: 1, outerGlow: 1,
        innerShadow: 1, innerShadowMulti: 1, innerGlow: 1, solidFill: 1, solidFillMulti: 1
    };
    var FX_NAMES = {
        bevelEmboss: 'Bevel', chromeFX: 'Satin', gradientFill: 'Gradient Overlay',
        gradientFillMulti: 'Gradient Overlay', patternFill: 'Pattern Overlay'
    };

    // <naming> Quy tắc tên layer: snake_case. CÙNG thuật toán với src/common/naming.js (test/naming.test.mjs so 2 bản).
    var VI_FROM = '\u00e0\u00e1\u1ea1\u1ea3\u00e3\u00e2\u1ea7\u1ea5\u1ead\u1ea9\u1eab\u0103\u1eb1\u1eaf\u1eb7\u1eb3\u1eb5\u00e8\u00e9\u1eb9\u1ebb\u1ebd\u00ea\u1ec1\u1ebf\u1ec7\u1ec3\u1ec5\u00ec\u00ed\u1ecb\u1ec9\u0129\u00f2\u00f3\u1ecd\u1ecf\u00f5\u00f4\u1ed3\u1ed1\u1ed9\u1ed5\u1ed7\u01a1\u1edd\u1edb\u1ee3\u1edf\u1ee1\u00f9\u00fa\u1ee5\u1ee7\u0169\u01b0\u1eeb\u1ee9\u1ef1\u1eed\u1eef\u1ef3\u00fd\u1ef5\u1ef7\u1ef9\u0111\u00c0\u00c1\u1ea0\u1ea2\u00c3\u00c2\u1ea6\u1ea4\u1eac\u1ea8\u1eaa\u0102\u1eb0\u1eae\u1eb6\u1eb2\u1eb4\u00c8\u00c9\u1eb8\u1eba\u1ebc\u00ca\u1ec0\u1ebe\u1ec6\u1ec2\u1ec4\u00cc\u00cd\u1eca\u1ec8\u0128\u00d2\u00d3\u1ecc\u1ece\u00d5\u00d4\u1ed2\u1ed0\u1ed8\u1ed4\u1ed6\u01a0\u1edc\u1eda\u1ee2\u1ede\u1ee0\u00d9\u00da\u1ee4\u1ee6\u0168\u01af\u1eea\u1ee8\u1ef0\u1eec\u1eee\u1ef2\u00dd\u1ef4\u1ef6\u1ef8\u0110';
    var VI_TO = 'aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyydAAAAAAAAAAAAAAAAAEEEEEEEEEEEIIIIIOOOOOOOOOOOOOOOOOUUUUUUUUUUUYYYYYD';

    function stripVietnamese(s) {
        var out = '';
        for (var i = 0; i < s.length; i++) {
            var c = s.charAt(i);
            var k = VI_FROM.indexOf(c);
            out += k >= 0 ? VI_TO.charAt(k) : c;
        }
        return out;
    }

    function snakeCase(name) {
        var s = stripVietnamese(String(name || '').replace(/(\s+copy(\s+\d+)?)+$/i, ''));
        s = s.replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2');
        return s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    }

    function snakePath(name) {
        var parts = String(name || '').split('/');
        var out = [];
        for (var i = 0; i < parts.length; i++) {
            var p = snakeCase(parts[i]);
            if (p) out.push(p);
        }
        return out.join('/');
    }

    var DEFAULT_NAME = /^((layer|group|shape|rectangle|rounded_rectangle|ellipse|polygon|line|star|path|frame|color_fill|gradient_fill|pattern_fill|lop|nhom|hinh)_\d+|vector_smart_object(_\d+)?)$/;

    function isDefaultName(name) {
        return DEFAULT_NAME.test(snakeCase(name));
    }

    function isAutoTextName(name, text) {
        var n = String(name || '').replace(/^\s+|\s+$/g, '');
        var t = String(text || '').replace(/[\r\n\u0003]+/g, ' ').replace(/^\s+|\s+$/g, '');
        return n.length > 0 && (n === t || (n.length >= 30 && t.indexOf(n) === 0));
    }
    // </naming>


    if (!app.documents.length) {
        alert('Hãy mở file PSD cần export trước.');
        return;
    }

    var src = app.activeDocument;
    var baseName = src.name.replace(/\.[^.]+$/, '');

    var folder;
    try {
        folder = src.path;
    } catch (e) {
        folder = Folder.selectDialog('File chưa được lưu. Chọn thư mục để lưu file export');
        if (!folder) return;
    }
    var outFile = new File(folder.fsName + '/' + baseName + '_export.psd');
    var reportFile = new File(folder.fsName + '/' + baseName + '_export_report.txt');
    if (outFile.exists && !confirm('File ' + outFile.name + ' đã tồn tại. Ghi đè?')) return;

    var saved = false;
    var oldDialogs = app.displayDialogs;
    var oldCompat = app.preferences.maximizeCompatibility;
    app.displayDialogs = DialogModes.NO;

    var report = {
        defaultNames: [],
        textNames: [],
        renamed: [],
        duplicates: [],
        converted: [],
        textKept: [],
        components: [],
        adjustments: [],
        groupKept: [],
        failed: []
    };

    try {
        var doc = src.duplicate(baseName + '_export', false);
        app.activeDocument = doc;
        renameAll(doc, '');

        var jobs = [];
        collect(doc, '', jobs);
        for (var i = 0; i < jobs.length; i++) runJob(doc, jobs[i]);

        // Maximize compatibility -> PSD có ảnh composite để plugin tạo layer "_PSD preview".
        app.preferences.maximizeCompatibility = QueryStateType.ALWAYS;
        var opts = new PhotoshopSaveOptions();
        opts.layers = true;
        opts.embedColorProfile = true;
        doc.saveAs(outFile, opts, false, Extension.LOWERCASE);
        saved = true;
    } catch (e) {
        report.failed.push('Lỗi chung: ' + e.message + (e.line ? ' (dòng ' + e.line + ')' : ''));
    } finally {
        app.preferences.maximizeCompatibility = oldCompat;
        app.displayDialogs = oldDialogs;
    }

    showReport();

    // -----------------------------------------------------------------------
    // Tên layer -> snake_case (chỉ trên bản export, file gốc giữ nguyên)
    // -----------------------------------------------------------------------

    function renameAll(container, parentPath) {
        var layers = container.layers;
        var seen = {};
        for (var i = 0; i < layers.length; i++) {
            var layer = layers[i];
            var old = layer.name;
            var oldPath = parentPath ? parentPath + '/' + old : old;
            if (!snakePath(old) || isDefaultName(old)) {
                report.defaultNames.push(oldPath);
            } else if (kindName(layer) === 'LayerKind.TEXT' && isAutoTextName(old, textOf(layer))) {
                report.textNames.push(oldPath);
            }
            var name = snakePath(old) || 'layer';
            if (name !== old && !layer.isBackgroundLayer) {
                try {
                    layer.name = name;
                    report.renamed.push(oldPath + '  →  ' + name);
                } catch (e) {
                    report.failed.push(oldPath + ': không đổi được tên (' + e.message + ')');
                    name = old;
                }
            }
            var key = '#' + name;
            seen[key] = (seen[key] || 0) + 1;
            if (seen[key] === 2) report.duplicates.push((parentPath ? parentPath + '/' : '') + name);
            if (layer.typename === 'LayerSet') renameAll(layer, parentPath ? parentPath + '/' + name : name);
        }
    }

    function textOf(layer) {
        try {
            return layer.textItem.contents;
        } catch (e) {
            return '';
        }
    }

    // -----------------------------------------------------------------------
    // Duyệt layer
    // -----------------------------------------------------------------------

    /** Duyệt từ dưới lên để gom clipping mask (nằm phía trên layer gốc). */
    function collect(container, parentPath, jobs) {
        var layers = container.layers;
        var i = layers.length - 1;
        while (i >= 0) {
            var layer = layers[i];
            var path = parentPath ? parentPath + '/' + layer.name : layer.name;

            var clipped = [];
            var j = i - 1;
            while (j >= 0 && isClipped(layers[j])) {
                clipped.push(layers[j]);
                j--;
            }

            handle(layer, clipped, path, jobs);
            i = j;
        }
    }

    function handle(layer, clipped, path, jobs) {
        var d = layerDesc(layer.id);

        if (layer.typename === 'LayerSet') {
            var groupReasons = [];
            if (hasEffects(d)) groupReasons.push('effect');
            if (getBool(d, 'hasUserMask', false) && getBool(d, 'userMaskEnabled', true)) groupReasons.push('mask');
            if (getBool(d, 'hasVectorMask', false)) groupReasons.push('vector mask');
            if (clipped.length) groupReasons.push(clipped.length + ' clipping');

            if (groupReasons.length) {
                var groupRed = labelColor(d) === 'red';
                var redInside = findRedInside(layer, path);
                // Group nhãn đỏ = cả group là 1 component; group không chứa component -> gộp được.
                if (groupRed || !redInside) {
                    groupReasons.unshift('group');
                    jobs.push({ layer: layer, clipped: clipped, path: path, reasons: groupReasons, red: groupRed });
                    return;
                }
                report.groupKept.push(path + ' (' + groupReasons.join(', ') + '; chứa component ' + redInside + ')');
            }
            collect(layer, path, jobs);
            return;
        }

        if (layer.isBackgroundLayer) return;

        if (isAdjustment(layer)) {
            report.adjustments.push(path);
            return;
        }

        var reasons = [];
        if (hasEffects(d)) reasons.push('effect');
        if (getBool(d, 'hasUserMask', false) && getBool(d, 'userMaskEnabled', true)) reasons.push('mask');
        if (getBool(d, 'hasVectorMask', false) && !isFillLayer(layer)) reasons.push('vector mask');
        if (clipped.length) reasons.push(clipped.length + ' clipping');
        var fill = fillOpacityOf(layer);
        if (fill < 100) reasons.push('fill ' + Math.round(fill) + '%');
        if (!reasons.length) return;

        // Text chỉ có effect / fill opacity mà Figma dựng lại được -> giữ là chữ.
        if (TEXT_AS_TEXT && kindName(layer) === 'LayerKind.TEXT' && onlyEffectOrFill(reasons)) {
            var lost = unsupportedTextEffects(d);
            if (!lost.length) {
                report.textKept.push(path + ' (' + reasons.join(', ') + ')');
                return;
            }
            reasons.push('text có ' + lost.join(', '));
        }

        jobs.push({ layer: layer, clipped: clipped, path: path, reasons: reasons, red: labelColor(d) === 'red' });
    }

    function onlyEffectOrFill(reasons) {
        for (var i = 0; i < reasons.length; i++) {
            if (reasons[i] !== 'effect' && reasons[i].indexOf('fill ') !== 0) return false;
        }
        return true;
    }

    /** Effect đang bật của text mà Figma không dựng lại được (rỗng = giữ được là chữ). */
    function unsupportedTextEffects(desc) {
        var out = [];
        var k = sTID('layerEffects');
        if (!desc.hasKey(k) || !getBool(desc, 'layerFXVisible', true)) return out;
        var fx = desc.getObjectValue(k);
        var strokeSingle = 0;
        var strokeMulti = 0;
        for (var i = 0; i < fx.count; i++) {
            var key = fx.getKey(i);
            var name = typeIDToStringID(key);
            var type = fx.getType(key);
            var items = [];
            if (type === DescValueType.OBJECTTYPE) {
                items.push(fx.getObjectValue(key));
            } else if (type === DescValueType.LISTTYPE) {
                var list = fx.getList(key);
                for (var j = 0; j < list.count; j++) {
                    if (list.getType(j) === DescValueType.OBJECTTYPE) items.push(list.getObjectValue(j));
                }
            }
            for (var n = 0; n < items.length; n++) {
                if (!isEnabled(items[n])) continue;
                if (!TEXT_FX_OK[name]) {
                    out.push(FX_NAMES[name] || name);
                } else if (name === 'frameFX' || name === 'frameFXMulti') {
                    if (name === 'frameFX') strokeSingle++; else strokeMulti++;
                    if (paintType(items[n]) !== 'solidColor') out.push('stroke gradient/pattern');
                }
            }
        }
        // Photoshop có thể ghi cả frameFX lẫn frameFXMulti cho cùng 1 stroke.
        if ((strokeMulti || strokeSingle) > 1) out.push('nhiều stroke');
        return out;
    }

    function paintType(obj) {
        var k = sTID('paintType');
        if (!obj.hasKey(k)) return 'solidColor';
        try {
            return typeIDToStringID(obj.getEnumerationValue(k));
        } catch (e) {
            return 'solidColor';
        }
    }

    /** Đường dẫn layer nhãn đỏ đầu tiên bên trong group, '' nếu không có. */
    function findRedInside(container, parentPath) {
        var layers = container.layers;
        for (var i = 0; i < layers.length; i++) {
            var path = parentPath + '/' + layers[i].name;
            try {
                if (labelColor(layerDesc(layers[i].id)) === 'red') return path;
            } catch (e) {}
            if (layers[i].typename === 'LayerSet') {
                var found = findRedInside(layers[i], path);
                if (found) return found;
            }
        }
        return '';
    }

    function fillOpacityOf(layer) {
        try {
            return layer.fillOpacity;
        } catch (e) {
            return 100;
        }
    }

    function runJob(doc, job) {
        try {
            var layer = job.layer;
            var name = layer.name;
            var wasVisible = layer.visible;
            if (layer.allLocked) layer.allLocked = false;
            if (!wasVisible) layer.visible = true;

            selectLayer(layer.id, false);
            for (var k = 0; k < job.clipped.length; k++) selectLayer(job.clipped[k].id, true);
            executeAction(sTID('newPlacedLayer'), undefined, DialogModes.NO);

            var so = doc.activeLayer;
            so.name = name;
            if (!wasVisible) so.visible = false;
            if (job.red) setLabelColor(so.id, 'red'); // giữ nhãn component cho plugin
            report.converted.push(job.path + ' (' + job.reasons.join(', ') + ')');
            if (job.red) report.components.push(job.path);
        } catch (e) {
            report.failed.push(job.path + ': ' + e.message);
        }
    }

    // -----------------------------------------------------------------------
    // Action Manager helpers
    // -----------------------------------------------------------------------

    function layerDesc(id) {
        var ref = new ActionReference();
        ref.putIdentifier(cTID('Lyr '), id);
        return executeActionGet(ref);
    }

    function selectLayer(id, add) {
        var desc = new ActionDescriptor();
        var ref = new ActionReference();
        ref.putIdentifier(cTID('Lyr '), id);
        desc.putReference(cTID('null'), ref);
        if (add) {
            desc.putEnumerated(sTID('selectionModifier'), sTID('selectionModifierType'), sTID('addToSelection'));
        }
        desc.putBoolean(cTID('MkVs'), false);
        executeAction(cTID('slct'), desc, DialogModes.NO);
    }

    function getBool(desc, key, fallback) {
        var k = sTID(key);
        return desc.hasKey(k) ? desc.getBoolean(k) : fallback;
    }

    function labelColor(desc) {
        var k = sTID('color');
        if (!desc.hasKey(k)) return 'none';
        try {
            return typeIDToStringID(desc.getEnumerationValue(k));
        } catch (e) {
            return 'none';
        }
    }

    function setLabelColor(id, color) {
        try {
            var desc = new ActionDescriptor();
            var ref = new ActionReference();
            ref.putIdentifier(cTID('Lyr '), id);
            desc.putReference(cTID('null'), ref);
            var props = new ActionDescriptor();
            props.putEnumerated(sTID('color'), sTID('color'), sTID(color));
            desc.putObject(cTID('T   '), cTID('Lyr '), props);
            executeAction(cTID('setd'), desc, DialogModes.NO);
        } catch (e) {}
    }

    function isEnabled(obj) {
        var k = sTID('enabled');
        return obj.hasKey(k) ? obj.getBoolean(k) : true;
    }

    /** Có ít nhất 1 Layer Style đang bật. */
    function hasEffects(desc) {
        var k = sTID('layerEffects');
        if (!desc.hasKey(k)) return false;
        if (!getBool(desc, 'layerFXVisible', true)) return false;
        var fx = desc.getObjectValue(k);
        for (var i = 0; i < fx.count; i++) {
            var key = fx.getKey(i);
            var type = fx.getType(key);
            if (type === DescValueType.OBJECTTYPE) {
                if (isEnabled(fx.getObjectValue(key))) return true;
            } else if (type === DescValueType.LISTTYPE) {
                var list = fx.getList(key);
                for (var j = 0; j < list.count; j++) {
                    if (list.getType(j) === DescValueType.OBJECTTYPE && isEnabled(list.getObjectValue(j))) return true;
                }
            }
        }
        return false;
    }

    function isClipped(layer) {
        try {
            return getBool(layerDesc(layer.id), 'group', false);
        } catch (e) {
            return false;
        }
    }

    function kindName(layer) {
        try {
            return String(layer.kind);
        } catch (e) {
            return '';
        }
    }

    function isFillLayer(layer) {
        var k = kindName(layer);
        return k === 'LayerKind.SOLIDFILL' || k === 'LayerKind.GRADIENTFILL' || k === 'LayerKind.PATTERNFILL';
    }

    function isAdjustment(layer) {
        var k = kindName(layer);
        if (!k) return false;
        var content = {
            'LayerKind.NORMAL': 1, 'LayerKind.TEXT': 1, 'LayerKind.SMARTOBJECT': 1,
            'LayerKind.SOLIDFILL': 1, 'LayerKind.GRADIENTFILL': 1, 'LayerKind.PATTERNFILL': 1,
            'LayerKind.VIDEO': 1, 'LayerKind.LAYER3D': 1
        };
        return !content[k];
    }

    // -----------------------------------------------------------------------
    // Báo cáo
    // -----------------------------------------------------------------------

    function section(title, items, limit) {
        if (!items.length) return '';
        var out = '\n' + title + ' (' + items.length + '):\n';
        var n = limit ? Math.min(items.length, limit) : items.length;
        for (var i = 0; i < n; i++) out += '  - ' + items[i] + '\n';
        if (n < items.length) out += '  ... và ' + (items.length - n) + ' layer khác (xem file báo cáo)\n';
        return out;
    }

    function buildReport(limit) {
        var text = 'Export for Figma: ' + src.name + '\n';
        text += saved ? 'Đã lưu: ' + outFile.fsName + '\n' : 'CHƯA lưu được file export.\n';
        text += section('CẦN ĐẶT LẠI TÊN (tên mặc định của Photoshop, đặt snake_case vd btn_close)', report.defaultNames, limit);
        text += section('Text layer đang lấy nội dung chữ làm tên (nên đặt tên riêng, vd txt_title)', report.textNames, limit);
        text += section('Trùng tên trong cùng group (Unity khó phân biệt)', report.duplicates, limit);
        text += section('Đã đổi tên sang snake_case (trong file export; sửa file gốc nếu muốn giữ)', report.renamed, limit);
        text += section('Đã chuyển thành Smart Object', report.converted, limit);
        text += section('Text giữ là chữ (Figma dựng lại stroke / shadow / overlay)', report.textKept, limit);
        text += section('Trong đó là layer component (nhãn đỏ), kích thước đã gồm stroke/effect', report.components, limit);
        text += section('Adjustment layer: cần tự gộp vào layer bên dưới (Figma bỏ qua)', report.adjustments, limit);
        text += section('Group có Layer Style/mask/clipping nhưng chứa component (nhãn đỏ): giữ group, effect của group sẽ mất trong Figma', report.groupKept, limit);
        text += section('Lỗi', report.failed, limit);
        if (!report.converted.length && !report.textKept.length && !report.failed.length && !report.renamed.length) {
            text += '\nKhông có layer nào cần chuyển.\n';
        }
        return text;
    }

    function showReport() {
        try {
            reportFile.encoding = 'UTF-8';
            reportFile.open('w');
            reportFile.write(buildReport(0));
            reportFile.close();
        } catch (e) {}
        alert(buildReport(MAX_LIST));
    }
})();
