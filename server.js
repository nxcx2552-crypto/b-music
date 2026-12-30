const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');
const { Readable } = require('stream');

const app = express();
app.set('trust proxy', 1); // ให้ได้ลิงก์ https เมื่ออยู่บน Render
app.use(cors());

const YTDLP = path.join(__dirname, 'yt-dlp');
const cache = new Map(); // videoId -> { time, promise }
const isId = id => /^[a-zA-Z0-9_-]{11}$/.test(id);

// ก๊อปปี้ cookies จาก /etc/secrets (Read-Only) ไปไว้ที่ /tmp (เขียนได้)
function getCookiesPath() {
  const secretPath = '/etc/secrets/cookies.txt';
  const tmpPath = '/tmp/cookies.txt';
  const localPath = path.join(__dirname, 'cookies.txt');

  if (fs.existsSync(secretPath)) {
    try {
      if (!fs.existsSync(tmpPath)) {
        fs.copyFileSync(secretPath, tmpPath);
      }
      return tmpPath;
    } catch (e) {
      return secretPath;
    }
  }
  return fs.existsSync(localPath) ? localPath : null;
}

function extract(id) {
  const hit = cache.get(id);
  if (hit && Date.now() - hit.time < 60 * 60 * 1000) return hit.promise;

  const promise = new Promise((resolve, reject) => {
   const args = [
  '-f', 'bestaudio[ext=m4a]/bestaudio',
  '-g',
  '--no-playlist',
  '--no-warnings',
  '--no-check-certificates',
  '--extractor-args', 'youtube:player_client=android,web'
];

    const cookiesPath = getCookiesPath();
    if (cookiesPath) {
      args.push('--cookies', cookiesPath);
    }

    args.push('https://www.youtube.com/watch?v=' + id);

    execFile(YTDLP, args, { timeout: 60000 }, (err, stdout, stderr) => {
      const url = String(stdout).trim().split('\n')[0];
      if (!err && url) return resolve(url);
      console.error('AUDIO ERROR:', id, stderr || (err && err.message));
      cache.delete(id);
      const errText = String(stderr || (err && err.message) || 'No audio URL').trim();
      const lines = errText.split('\n').filter(l => l.startsWith('ERROR'));
      reject(new Error(lines.pop() || errText.slice(-300)));
    });
  });
  cache.set(id, { time: Date.now(), promise });
  return promise;
}

app.get('/', (req, res) => {
  res.json({
    ok: true,
    service: 'B Music Audio Stream API',
    cookiesLoaded: !!getCookiesPath()
  });
});

app.get('/api/audio', async (req, res) => {
  const id = String(req.query.id || '').trim();
  if (!isId(id)) return res.status(400).json({ error: 'Invalid videoId' });
  try {
    await extract(id);
    res.json({ audioUrl: `${req.protocol}://${req.get('host')}/api/stream?id=${id}` });
  } catch (err) {
    res.status(500).json({ error: err.message.slice(0, 400) });
  }
});

// ส่งเสียงผ่านเซิร์ฟเวอร์ เพราะลิงก์ของ YouTube มักผูกกับ IP ที่ขอ
app.get('/api/stream', async (req, res) => {
  const id = String(req.query.id || '').trim();
  if (!isId(id)) return res.status(400).end();
  const abort = new AbortController();
  res.on('close', () => abort.abort());
  try {
    const url = await extract(id);
    const headers = req.headers.range ? { Range: req.headers.range } : {};
    const upstream = await fetch(url, { headers, signal: abort.signal });
    if (!upstream.ok) {
      cache.delete(id);
      console.error('STREAM ERROR:', id, 'HTTP', upstream.status);
      return res.status(502).end();
    }
    res.status(upstream.status);
    for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
      const v = upstream.headers.get(h);
      if (v) res.set(h, v);
    }
    Readable.fromWeb(upstream.body).on('error', () => res.destroy()).pipe(res);
  } catch (err) {
    if (!abort.signal.aborted) console.error('STREAM ERROR:', id, err.message);
    if (!res.headersSent) res.status(502).end();
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`B Music Audio API running on port ${PORT} (cookies: ${!!getCookiesPath()})`));
