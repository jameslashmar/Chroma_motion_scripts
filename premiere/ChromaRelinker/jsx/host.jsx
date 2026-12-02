/*
 * Chroma Relinker: Premiere Pro side (ExtendScript).
 * chromaRelinkScan()       → JSON list of offline items that have a media path
 * chromaRelinkApply(job)   → relinks job.items [{ id, newPath }], returns JSON { relinked, forced, failed }
 * The panel passes `job` as a JSON literal, which is valid ExtendScript, so nothing here parses JSON.
 */

function _crStr(s) {
    return '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"')
        .replace(/\r/g, '\\r').replace(/\n/g, '\\n').replace(/\t/g, '\\t') + '"';
}
function _crJson(v) {
    if (v === null || v === undefined) return 'null';
    if (typeof v === 'number' || typeof v === 'boolean') return String(v);
    if (typeof v === 'string') return _crStr(v);
    var parts = [], k;
    if (v instanceof Array) {
        for (k = 0; k < v.length; k++) parts.push(_crJson(v[k]));
        return '[' + parts.join(',') + ']';
    }
    for (k in v) if (v.hasOwnProperty(k)) parts.push(_crStr(k) + ':' + _crJson(v[k]));
    return '{' + parts.join(',') + '}';
}

// Calls fn(item, binPath) for every clip or file item in the project, in every bin.
function _crWalk(fn) {
    function walk(bin, binPath) {
        var kids = bin.children;
        for (var i = 0; i < kids.numItems; i++) {
            var it = kids[i];
            try {
                if (it.type === ProjectItemType.BIN) {
                    walk(it, binPath ? binPath + '/' + it.name : it.name);
                } else if (it.type === ProjectItemType.CLIP || it.type === ProjectItemType.FILE) {
                    fn(it, binPath);
                }
            } catch (e) { /* one odd item never stops the walk */ }
        }
    }
    walk(app.project.rootItem, '');
}

function chromaRelinkScan() {
    if (!app.project) return _crJson({ error: 'No project is open.' });
    var out = [];
    _crWalk(function (it, binPath) {
        if (!it.isOffline()) return;
        var p = '';
        try { p = it.getMediaPath(); } catch (e) {}
        if (!p) return;  // synthetic media (bars, mattes) and sequences have no path to relink
        var can = true;
        try { can = it.canChangeMediaPath(); } catch (e2) {}
        out.push({ id: it.nodeId, name: it.name, path: p, bin: binPath, canChange: can });
    });
    return _crJson({ project: app.project.name, items: out });
}

function chromaRelinkApply(job) {
    if (!app.project) return _crJson({ error: 'No project is open.' });
    var byId = {};
    _crWalk(function (it) { byId[it.nodeId] = it; });
    var relinked = 0, forced = [], failed = [];
    var items = (job && job.items) || [];
    for (var i = 0; i < items.length; i++) {
        var spec = items[i], it = byId[spec.id];
        var label = spec.name || spec.id;
        if (!it) { failed.push({ name: label, error: 'no longer in the project' }); continue; }
        try {
            if (!it.canChangeMediaPath()) {
                failed.push({ name: label, error: 'Premiere does not allow changing this item\'s media (merged clip, multicam or synthetic)' });
                continue;
            }
            var f = new File(spec.newPath);
            if (!f.exists) { failed.push({ name: label, error: 'file not found: ' + spec.newPath }); continue; }
            // First with Premiere's own checks; if it refuses (a re-export with another length,
            // frame rate or format), once more without them, and say so.
            if (it.changeMediaPath(f.fsName, false)) { relinked++; continue; }
            if (it.changeMediaPath(f.fsName, true)) { relinked++; forced.push(label); continue; }
            failed.push({ name: label, error: 'Premiere refused the file' });
        } catch (e) {
            failed.push({ name: label, error: e.toString() });
        }
    }
    return _crJson({ relinked: relinked, forced: forced, failed: failed });
}
