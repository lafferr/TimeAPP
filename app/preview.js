'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const androidManifest = fs.readFileSync(path.join(__dirname, 'android', 'AndroidManifest.xml'), 'utf8');
const version = androidManifest.match(/\bversionName="([0-9][\w.+-]*)"/)?.[1] || '';
const files = { '/': ['index.html', 'text/html'], '/index.html': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'], '/icon.svg': ['icon.svg', 'image/svg+xml'], '/manifest.webmanifest': ['manifest.webmanifest', 'application/manifest+json'] };
files['/photos.js'] = ['photos.js', 'text/javascript'];
files['/lunar-months.js'] = ['lunar-months.js', 'text/javascript'];
const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
  const entry = Object.hasOwn(files, pathname) ? files[pathname] : null;
  if (!entry || req.method !== 'GET') { res.writeHead(404); res.end('Not found'); return; }
  fs.readFile(path.join(__dirname, entry[0]), (err, data) => {
    if (err) { res.writeHead(500); res.end('Unable to load file'); return; }
    res.writeHead(200, { 'Content-Type': `${entry[1]}; charset=utf-8`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    if (entry[0] === 'index.html') {
      res.end(data.toString('utf8').replace('<body>', `<body data-preview-version="${version}">`));
    } else {
      res.end(data);
    }
  });
});
server.on('error', err => { console.error(`预览启动失败：${err.message}`); process.exitCode = 1; });
server.listen(37841, '127.0.0.1', () => console.log('预览地址：http://127.0.0.1:37841/'));
