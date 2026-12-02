/*
 * Chroma Relinker: matching. Pure functions, no Premiere or disk access, so Node can test them
 * (see test/match.test.js).
 *
 * A cut-down version of Gulp's relinker. For each missing item, the tiers below are tried in
 * order and the first one with any hits wins:
 *   1. exact     the same file name
 *   2. ci        the same file name, ignoring case
 *   3. sequence  the same image sequence (prefix + extension) when the frame numbers changed;
 *                the proposal is the sequence's first frame
 *   4. stem      the same name with another media extension (a re-export as .mov instead of .mp4)
 * When several files tie, one whose parent folder has the same name as the old parent folder
 * wins. Any tie that's left is "ambiguous": the first is proposed and every option is offered.
 */
(function (factory) {
    // Both, not either: a CEP panel with Node enabled (--enable-nodejs --mixed-context) has a
    // `module` object in the page too, so "module else window" never reached the window and the
    // panel failed with "RelinkMatch is not defined" (2026-12-02).
    var api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (typeof window !== 'undefined') window.RelinkMatch = api;
}(function () {
    'use strict';

    function set(list) { var o = {}; list.forEach(function (x) { o[x] = true; }); return o; }

    // Still formats that come as numbered sequences.
    var SEQ_EXTS = set(['exr', 'dpx', 'cin', 'tif', 'tiff', 'png', 'jpg', 'jpeg', 'tga', 'bmp', 'psd',
        'dng', 'gif', 'webp', 'heic', 'avif', 'sgi', 'rgb', 'iff', 'hdr']);
    // Formats a "same name, other extension" re-export can be. Sidecars (.txt, .json, .xml) are
    // never proposed by stem; they still match by full name.
    var MEDIA_EXTS = set(Object.keys(SEQ_EXTS).concat(['mov', 'mp4', 'm4v', 'mxf', 'avi', 'mkv', 'webm',
        'mts', 'm2ts', 'mpg', 'mpeg', 'wmv', 'r3d', 'braw', 'ari', 'crm', 'wav', 'aif', 'aiff', 'mp3',
        'm4a', 'aac', 'flac', 'ogg', 'ai', 'eps', 'svg', 'prproj', 'aep', 'mogrt']));

    function baseName(p) { return String(p || '').split(/[\\/]/).pop(); }
    function parentName(p) {
        var parts = String(p || '').split(/[\\/]/).filter(Boolean);
        return parts.length > 1 ? parts[parts.length - 2] : '';
    }
    function dirOf(p) { return String(p || '').replace(/[\\/][^\\/]*$/, ''); }
    function extOf(name) { var m = /\.([^.]+)$/.exec(name); return m ? m[1].toLowerCase() : ''; }
    function stemOf(name) { return name.replace(/\.[^.]+$/, ''); }

    // `shot_v002.1001.exr` → { prefix: 'shot_v002.', ext: 'exr', frame: 1001 }; null if not a frame.
    function seqKey(name) {
        var m = /^(.*?)(\d+)\.([^.]+)$/.exec(name);
        if (!m || !SEQ_EXTS[m[3].toLowerCase()]) return null;
        return { prefix: m[1].toLowerCase(), ext: m[3].toLowerCase(), frame: parseInt(m[2], 10) };
    }

    function push(map, key, val) { (map[key] = map[key] || []).push(val); }

    /** files: [{ path }] from the folder scan. Builds the lookup tables matchOne uses. */
    function buildIndex(files) {
        var byName = {}, byStem = {}, seqGroups = {}, byKey = {};
        files.forEach(function (f) {
            var name = baseName(f.path);
            var rec = { path: f.path, name: name };
            push(byName, name.toLowerCase(), rec);
            if (MEDIA_EXTS[extOf(name)]) push(byStem, stemOf(name).toLowerCase(), rec);
            var k = seqKey(name);
            if (k) {
                // One group per folder: the same prefix in two folders is two sequences.
                var gid = dirOf(f.path).toLowerCase() + '|' + k.prefix + '|' + k.ext;
                if (!seqGroups[gid]) {
                    seqGroups[gid] = { first: rec, frame: k.frame, count: 0 };
                    push(byKey, k.prefix + '|' + k.ext, seqGroups[gid]);
                }
                var g = seqGroups[gid];
                g.count++;
                if (k.frame < g.frame) { g.first = rec; g.frame = k.frame; }
            }
        });
        return { byName: byName, byStem: byStem, bySeq: byKey, fileCount: files.length };
    }

    /** missing: { path, name }. Returns { matched, newPath, how, ambiguous, alternates }. */
    function matchOne(missing, index) {
        var name = baseName(missing.path) || String(missing.name || '');
        var lower = name.toLowerCase();
        var hits = [], how = '';

        var sameName = index.byName[lower] || [];
        hits = sameName.filter(function (f) { return f.name === name; });
        how = 'exact';
        if (!hits.length) { hits = sameName; how = 'ci'; }
        if (!hits.length) {
            var k = seqKey(name);
            var groups = k ? (index.bySeq[k.prefix + '|' + k.ext] || []) : [];
            // A lone numbered still is a file, not a sequence; it would have matched by name.
            hits = groups.filter(function (g) { return g.count > 1; }).map(function (g) { return g.first; });
            how = 'sequence';
        }
        if (!hits.length && MEDIA_EXTS[extOf(name)]) {
            hits = (index.byStem[stemOf(name).toLowerCase()] || []).slice();
            how = 'stem';
        }
        if (!hits.length) return { matched: false, newPath: null, how: '', ambiguous: false, alternates: [] };

        if (hits.length > 1) {
            var oldParent = parentName(missing.path).toLowerCase();
            var preferred = hits.filter(function (h) { return parentName(h.path).toLowerCase() === oldParent; });
            if (preferred.length === 1) hits = preferred;
        }
        return {
            matched: true,
            newPath: hits[0].path,
            how: how,
            ambiguous: hits.length > 1,
            alternates: hits.map(function (h) { return h.path; })
        };
    }

    function matchAll(missingItems, files) {
        var index = buildIndex(files);
        return missingItems.map(function (m) {
            var r = matchOne(m, index);
            r.id = m.id; r.name = m.name; r.oldPath = m.path;
            return r;
        });
    }

    return { matchAll: matchAll, matchOne: matchOne, buildIndex: buildIndex, seqKey: seqKey };
}));
