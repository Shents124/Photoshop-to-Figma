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
//
// ExtendScript (ES3): không dùng let/const, arrow function, Array.indexOf, String.trim.

#target photoshop

(function () {
    var sTID = stringIDToTypeID;
    var cTID = charIDToTypeID;
    var MAX_LIST = 15;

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
        converted: [],
        components: [],
        adjustments: [],
        groupKept: [],
        failed: []
    };

    try {
        var doc = src.duplicate(baseName + '_export', false);
        app.activeDocument = doc;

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

        jobs.push({ layer: layer, clipped: clipped, path: path, reasons: reasons, red: labelColor(d) === 'red' });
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
        text += section('Đã chuyển thành Smart Object', report.converted, limit);
        text += section('Trong đó là layer component (nhãn đỏ), kích thước đã gồm stroke/effect', report.components, limit);
        text += section('Adjustment layer: cần tự gộp vào layer bên dưới (Figma bỏ qua)', report.adjustments, limit);
        text += section('Group có Layer Style/mask/clipping nhưng chứa component (nhãn đỏ): giữ group, effect của group sẽ mất trong Figma', report.groupKept, limit);
        text += section('Lỗi', report.failed, limit);
        if (!report.converted.length && !report.failed.length) text += '\nKhông có layer nào cần chuyển.\n';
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
