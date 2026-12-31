'use strict';

// Checks that the browser bundles rebuilt by `make browserify` behave exactly
// like lib/ on the merge-key and !!omap inputs the sealed fixes target, so the
// shipped dist/ files carry whatever lib/ carries. The mocha suite only covers
// lib/; this script covers dist/.

var assert = require('assert');
var path = require('path');

function repeat(str, count) {
  var out = '';
  for (var i = 0; i < count; i++) out += str;
  return out;
}

function mergeChain(count) {
  var lines = [ 'a0: &a0 { k0: 0 }' ];
  for (var i = 1; i < count; i++) {
    lines.push('a' + i + ': &a' + i + ' { <<: *a' + (i - 1) + ', k' + i + ': ' + i + ' }');
  }
  lines.push('b: *a' + (count - 1));
  return lines.join('\n') + '\n';
}

function repeatedAliases(keys, aliases) {
  var pairs = [];
  for (var i = 0; i < keys; i++) pairs.push('k' + i + ': 0');
  var refs = [];
  for (var j = 0; j < aliases; j++) refs.push('*a');
  return 'a: &a { ' + pairs.join(', ') + ' }\nb: { <<: [ ' + refs.join(', ') + ' ] }\n';
}

function emptySources(sources, targets) {
  var items = [];
  for (var i = 0; i < sources; i++) items.push('{}');
  return 'arr: &arr [' + items.join(',') + ']\ntargets:\n' + repeat('  - <<: *arr\n', targets);
}

function omap(count) {
  var lines = [ '--- !!omap' ];
  for (var i = 0; i < count; i++) lines.push('- k' + i + ': ' + i);
  return lines.join('\n') + '\n';
}

var cases = [
  [ 'plain merge', 'a: &a { x: 1 }\nb: { <<: *a, y: 2 }\n' ],
  [ 'merge chain 200', mergeChain(200) ],                          // CVE-2026-59869
  [ 'merge chain 200 unlimited', mergeChain(200), { maxTotalMergeKeys: -1 } ],
  [ 'repeated aliases 200x100', repeatedAliases(200, 100) ],       // CVE-2026-53550
  [ 'empty sources 100x200', emptySources(100, 200) ],             // CVE-2026-84375
  [ 'empty sources 101x1', emptySources(101, 1) ],
  [ 'duplicate omap key', '--- !!omap\n- a: 1\n- a: 2\n' ],        // GHSA-5p4m-2wfm-xmqj
  [ 'omap 20000 entries', omap(20000) ]
];

function outcome(yaml, src, opts) {
  try {
    return { value: JSON.stringify(yaml.load(src, opts)) };
  } catch (err) {
    return { error: String(err && err.message).split('\n')[0] };
  }
}

var lib = require(path.resolve('index.js'));

assert.deepStrictEqual(lib.load(cases[0][1]).b, { x: 1, y: 2 });

[ 'dist/js-yaml.js', 'dist/js-yaml.min.js' ].forEach(function (file) {
  var bundle = require(path.resolve(file));

  cases.forEach(function (c) {
    var expected = outcome(lib, c[1], c[2]);
    var actual = outcome(bundle, c[1], c[2]);
    assert.deepStrictEqual(actual, expected, file + ': "' + c[0] + '" differs from lib/');
    console.log(file + ': ' + c[0] + ' matches lib/ (' +
      (expected.error ? 'throws: ' + expected.error : 'loads') + ')');
  });

  console.log(file + ': ok');
});
