/* Chroma Relinker: panel. Scans the project for offline media, searches a folder, relinks. */
(function () {
    'use strict';

    var req = (typeof require === 'function') ? require : (window.cep_node && window.cep_node.require);
    var fs = req('fs');
    var nodePath = req('path');

    var MAX_FILES = 50000;
    // Recycle bins (Windows, and Synology's #recycle on NAS shares) would offer deleted copies as matches;
    // @eaDir is Synology's thumbnail cache.
    var SKIP_DIRS = { '$recycle.bin': 1, '#recycle': 1, '@eadir': 1, 'system volume information': 1, 'node_modules': 1, '.git': 1 };

    var $ = function (id) { return document.getElementById(id); };
    var missing = [];     // [{ id, name, path, bin, canChange }]
    var rows = [];        // matchAll() rows plus { checked }
    var root = null;
    var busy = false;

    // ── Premiere bridge ───────────────────────────────────────────────────────────
    function host(script) {
        return new Promise(function (resolve, reject) {
            window.__adobe_cep__.evalScript(script, function (res) {
                if (res === 'EvalScript error.' || res === undefined) return reject(new Error('Premiere script error'));
                try { resolve(JSON.parse(res)); } catch (e) { reject(new Error('Unexpected reply: ' + String(res).slice(0, 200))); }
            });
        });
    }
    function pick(chooseFolder, title, start) {
        var r = window.cep.fs.showOpenDialogEx(false, chooseFolder, title, start || '');
        return (r && !r.err && r.data && r.data.length) ? r.data[0] : null;
    }

    // ── Log and helpers ──────────────────────────────────────────────────────────
    function log(msg, cls) {
        var d = document.createElement('div');
        if (cls) d.className = cls;
        d.textContent = msg;
        $('log').appendChild(d);
        $('log').scrollTop = 1e9;
    }
    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }
    function setBusy(b) {
        busy = b;
        $('scanBtn').disabled = b;
        $('rootBtn').disabled = b || !missing.length;
        updateRelinkBtn();
    }

    // ── Folder scan (async, so the panel stays responsive) ───────────────────────
    function scanFolder(start, maxDepth) {
        var files = [], stack = [{ dir: start, depth: 0 }], visited = 0;
        return new Promise(function (resolve) {
            function step() {
                var t0 = Date.now();
                while (stack.length && files.length < MAX_FILES && Date.now() - t0 < 40) {
                    var cur = stack.pop(), ents;
                    visited++;
                    try { ents = fs.readdirSync(cur.dir, { withFileTypes: true }); } catch (e) { continue; }
                    for (var i = 0; i < ents.length; i++) {
                        var e = ents[i], name = e.name;
                        if (name.charAt(0) === '.') continue;
                        var full = nodePath.join(cur.dir, name);
                        if (e.isDirectory()) {
                            if (!SKIP_DIRS[name.toLowerCase()] && cur.depth < maxDepth) stack.push({ dir: full, depth: cur.depth + 1 });
                        } else if (e.isFile() || e.isSymbolicLink()) {
                            files.push({ path: full });
                        }
                    }
                }
                $('rootLabel').textContent = 'Searching ' + start + ' … ' + files.length + ' files in ' + visited + ' folders';
                if (stack.length && files.length < MAX_FILES) setTimeout(step, 0);
                else resolve({ files: files, capped: files.length >= MAX_FILES });
            }
            step();
        });
    }

    // ── Render ──────────────────────────────────────────────────────────────────
    function summary() {
        if (!missing.length) return 'Nothing is offline in this project.';
        var matched = rows.filter(function (r) { return r.matched; }).length;
        var amb = rows.filter(function (r) { return r.ambiguous; }).length;
        return missing.length + ' offline · ' + matched + ' matched · ' + (missing.length - matched) + ' unmatched'
            + (amb ? ' · ' + amb + ' to choose' : '');
    }
    function render() {
        $('summary').textContent = root ? summary() : (missing.length
            ? missing.length + ' offline item' + (missing.length === 1 ? '' : 's') + ': choose a search folder'
            : summary());
        var html = '';
        rows.forEach(function (r, i) {
            html += '<div class="row">';
            html += '<input type="checkbox" class="rc" data-i="' + i + '"' + (r.checked ? ' checked' : '')
                  + (r.newPath && r.canChange ? '' : ' disabled') + '>';
            html += '<div class="info"><div class="name" title="' + esc(r.oldPath) + '">' + esc(r.name)
                  + (r.how && r.how !== 'exact' ? '<span class="tag">' + esc(r.how) + '</span>' : '') + '</div>';
            html += '<div class="old" title="' + esc(r.oldPath) + '">' + esc(r.oldPath) + '</div>';
            if (!r.canChange) {
                html += '<div class="new none">Premiere does not allow relinking this item</div>';
            } else if (r.ambiguous && !r.manual) {
                html += '<select class="rp" data-i="' + i + '">' + r.alternates.map(function (p) {
                    return '<option' + (p === r.newPath ? ' selected' : '') + ' value="' + esc(p) + '">' + esc(p) + '</option>';
                }).join('') + '</select>';
            } else if (r.newPath) {
                html += '<div class="new' + (r.how === 'stem' || r.manual ? ' warn' : '') + '">→ ' + esc(r.newPath) + '</div>';
            } else if (root) {
                html += '<div class="new none">no match found</div>';
            }
            html += '</div>';
            if (r.canChange) html += '<button class="btn small rf" data-i="' + i + '" title="Pick the replacement yourself; it can have another name">Choose file…</button>';
            html += '</div>';
        });
        $('list').innerHTML = html;
        Array.prototype.forEach.call(document.querySelectorAll('.rc'), function (cb) {
            cb.addEventListener('change', function () { rows[+cb.dataset.i].checked = cb.checked; updateRelinkBtn(); });
        });
        Array.prototype.forEach.call(document.querySelectorAll('.rp'), function (sel) {
            sel.addEventListener('change', function () { rows[+sel.dataset.i].newPath = sel.value; });
        });
        Array.prototype.forEach.call(document.querySelectorAll('.rf'), function (b) {
            b.addEventListener('click', function () { chooseFile(+b.dataset.i); });
        });
        updateRelinkBtn();
    }
    function updateRelinkBtn() {
        var n = rows.filter(function (r) { return r.checked && r.newPath; }).length;
        $('relinkBtn').textContent = 'Relink ' + n + ' item' + (n === 1 ? '' : 's');
        $('relinkBtn').disabled = busy || n === 0;
    }

    // ── Actions ─────────────────────────────────────────────────────────────────
    function scanProject() {
        setBusy(true);
        return host('chromaRelinkScan()').then(function (res) {
            if (res.error) throw new Error(res.error);
            missing = res.items;
            rows = missing.map(function (m) {
                return { id: m.id, name: m.name, oldPath: m.path, canChange: m.canChange,
                         matched: false, newPath: null, alternates: [], checked: false };
            });
            if (root && missing.length) return matchRoot();
        }).catch(function (e) {
            log('Scan failed: ' + e.message, 'err');
        }).then(function () { setBusy(false); render(); });
    }

    function matchRoot() {
        var depth = Math.max(1, Math.min(30, parseInt($('depth').value, 10) || 12));
        return scanFolder(root, depth).then(function (res) {
            var matched = window.RelinkMatch.matchAll(missing, res.files);
            rows = matched.map(function (r, i) {
                r.canChange = missing[i].canChange;
                r.checked = !!(r.matched && r.canChange);
                return r;
            });
            $('rootLabel').textContent = 'Searched ' + root + ' (' + res.files.length + ' files'
                + (res.capped ? ', stopped early: very large folder' : '') + ')';
            if (res.capped) log('Stopped after ' + MAX_FILES + ' files. Pick a folder closer to the media, or lower the depth.', 'warn');
        });
    }

    function chooseRoot() {
        var start = root || (missing[0] ? nodePath.dirname(missing[0].path) : '');
        var p = pick(true, 'Where the files are now', start);
        if (!p) return;
        root = p;
        setBusy(true);
        matchRoot().catch(function (e) { log('Search failed: ' + e.message, 'err'); })
            .then(function () { setBusy(false); render(); });
    }

    function chooseFile(i) {
        var r = rows[i];
        var p = pick(false, 'Replacement for ' + r.name, root || nodePath.dirname(r.oldPath));
        if (!p) return;
        r.newPath = p; r.matched = true; r.manual = true; r.ambiguous = false; r.how = 'chosen'; r.checked = true;
        render();
    }

    function relink() {
        var items = rows.filter(function (r) { return r.checked && r.newPath; })
            .map(function (r) { return { id: r.id, name: r.name, newPath: r.newPath }; });
        if (!items.length) return;
        setBusy(true);
        log('Relinking ' + items.length + ' item' + (items.length === 1 ? '' : 's') + '…');
        host('chromaRelinkApply(' + JSON.stringify({ items: items }) + ')').then(function (res) {
            if (res.error) throw new Error(res.error);
            if (res.relinked) log('✓ Relinked ' + res.relinked + ' item' + (res.relinked === 1 ? '' : 's') + '.', 'ok');
            res.forced.forEach(function (n) { log('! ' + n + ': Premiere flagged a different format or length; relinked anyway. Check it in the timeline.', 'warn'); });
            res.failed.forEach(function (f) { log('✗ ' + f.name + ': ' + f.error, 'err'); });
        }).catch(function (e) {
            log('Relink failed: ' + e.message, 'err');
        }).then(function () { setBusy(false); return scanProject(); });
    }

    $('scanBtn').addEventListener('click', scanProject);
    $('rootBtn').addEventListener('click', chooseRoot);
    $('relinkBtn').addEventListener('click', relink);
    $('allBox').addEventListener('change', function () {
        var on = $('allBox').checked;
        rows.forEach(function (r) { r.checked = on && !!r.newPath && r.canChange; });
        render();
    });

    scanProject();
}());
