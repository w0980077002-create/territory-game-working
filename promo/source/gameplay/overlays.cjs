const { chromium } = require('playwright'); const fs = require('fs');
(async () => { const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
  p.on('pageerror', e => console.log('ERR', e.message));
  await p.goto('http://localhost:8765/overlays.html?lang=' + (process.argv[4]||'ru')); await p.evaluate(() => window.ready);
  for (const k of (process.argv[3]||'header,hook,end').split(',')) { const d = await p.evaluate(k => makeOverlay(k), k); fs.writeFileSync(process.argv[2] + '/ov_' + k + '.png', Buffer.from(d.split(',')[1], 'base64')); }
  await b.close(); })();
