// node premiere/ChromaRelinker/test/match.test.js
'use strict';
const assert = require('assert');
const M = require('../js/match.js');

const files = [
    'D:/proj/renders/shotA/shotA_v003.1001.exr',
    'D:/proj/renders/shotA/shotA_v003.1002.exr',
    'D:/proj/renders/shotA/shotA_v003.1003.exr',
    'D:/proj/footage/Interview_01.mov',
    'D:/proj/footage/B-Roll/drone.MP4',
    'D:/proj/footage/old/drone.MP4',
    'D:/proj/footage/B-Roll/drone.txt',
    'D:/proj/music/track.wav',
    'D:/proj/stills/logo_2024.png',
].map(path => ({ path }));

function m(path) { return M.matchAll([{ id: '1', name: path.split('/').pop(), path }], files)[0]; }
let n = 0;
function t(name, fn) { fn(); n++; console.log('ok', name); }

t('exact name', () => {
    const r = m('X:/gone/footage/Interview_01.mov');
    assert.strictEqual(r.newPath, 'D:/proj/footage/Interview_01.mov');
    assert.strictEqual(r.how, 'exact');
});
t('case-insensitive', () => {
    const r = m('X:/gone/TRACK.WAV');
    assert.strictEqual(r.newPath, 'D:/proj/music/track.wav');
    assert.strictEqual(r.how, 'ci');
});
t('sequence with new frame numbers → first frame', () => {
    const r = m('X:/gone/shotA/shotA_v003.0001.exr');
    assert.strictEqual(r.newPath, 'D:/proj/renders/shotA/shotA_v003.1001.exr');
    assert.strictEqual(r.how, 'sequence');
});
t('same frame name matches exactly', () => {
    assert.strictEqual(m('X:/gone/shotA_v003.1002.exr').how, 'exact');
});
t('re-export with another container', () => {
    const r = m('X:/gone/Interview_01.mp4');
    assert.strictEqual(r.newPath, 'D:/proj/footage/Interview_01.mov');
    assert.strictEqual(r.how, 'stem');
});
t('sidecar never proposed by stem', () => {
    const r = M.matchAll([{ id: '1', name: 'drone.mxf', path: 'X:/x/zzz/drone.mxf' }],
        [{ path: 'D:/a/drone.txt' }])[0];
    assert.strictEqual(r.matched, false);
});
t('tie broken by old parent folder name', () => {
    const r = m('X:/gone/B-Roll/drone.MP4');
    assert.strictEqual(r.newPath, 'D:/proj/footage/B-Roll/drone.MP4');
    assert.strictEqual(r.ambiguous, false);
});
t('unbroken tie is ambiguous with alternates', () => {
    const r = m('X:/gone/elsewhere/drone.MP4');
    assert.strictEqual(r.ambiguous, true);
    assert.strictEqual(r.alternates.length, 2);
});
t('lone numbered still is not a sequence', () => {
    const r = m('X:/gone/logo_2023.png');
    assert.strictEqual(r.matched, false);
});
t('no match', () => {
    assert.strictEqual(m('X:/gone/nothing.mov').matched, false);
});
t('windows backslash paths', () => {
    const r = M.matchAll([{ id: '1', name: 'a', path: 'X:\\gone\\Interview_01.mov' }],
        [{ path: 'D:\\proj\\footage\\Interview_01.mov' }])[0];
    assert.strictEqual(r.newPath, 'D:\\proj\\footage\\Interview_01.mov');
});
console.log(n + ' tests passed');
