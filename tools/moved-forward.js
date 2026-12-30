// ADR 0027: inlined at the top of the old address's page (moved.html) by tools/build-single.mjs --moved. It opens the
// game's new address at once, with the save stored here in the fragment (js/transfer.js's MFTS1 code), which browsers
// never send to a server. Nothing here is changed or removed. If the save can't be packed, it does nothing and the page
// below (js/moved.js) shows what is stored and how to bring it.
(function () {
  var to = document.querySelector('meta[name="mft-moved-to"]').content;
  // A deploy preview hands over to a studio preview, so the whole move can be tried before it is live.
  var asked = new URLSearchParams(location.search).get('to') || '';
  if (/^deploy-preview-\d+--/.test(location.hostname) && /^https:\/\/deploy-preview-\d+--ets-games\.netlify\.app\/play\/monster-fusion-tycoon\/$/.test(asked)) to = asked;
  var on = function (hash) { location.replace(to + location.search + hash); };
  var raw = null;
  try { raw = localStorage.getItem('mft_save'); } catch (e) { /* storage blocked: nothing to bring */ }
  if (raw === null || location.hash) { on(location.hash); return; } // a shared creature (#c=) keeps its own fragment
  try {
    var bytes = new TextEncoder().encode('{"exportedAt":' + Date.now() + ',"save":' + JSON.stringify(JSON.parse(raw)) + '}');
    new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer().then(function (buf) {
      var b = new Uint8Array(buf), bin = '', h = 0x811c9dc5;
      for (var i = 0; i < b.length; i++) bin += String.fromCharCode(b[i]);
      var code = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      for (i = 0; i < code.length; i++) { h ^= code.charCodeAt(i); h = Math.imul(h, 0x01000193); }
      on('#import=MFTS1.' + code + '.' + (h >>> 0).toString(36));
    });
  } catch (e) { /* damaged, or a browser without CompressionStream: the page below helps */ }
})();
