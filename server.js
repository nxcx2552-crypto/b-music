const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');
const { Readable } = require('stream');

const app = express();
app.set('trust proxy', 1);
app.use(cors());

const YTDLP = path.join(__dirname, 'yt-dlp');
const cache = new Map();
const isId = id => /^[a-zA-Z0-9_-]{11}$/.test(id);

const secretCookies = '/etc/secrets/cookies.txt';
const tmpCookies = '/tmp/cookies.txt';
const localCookies = path.join(__dirname, 'cookies.txt');

function getCookiesPath() {
  if (fs.existsSync(secretCookies)) {
    try {
      if (!fs.existsSync(tmpCookies)) {
        fs.copyFileSync(secretCookies, tmpCookies);
      }
      return tmpCookies;
    } catch (e) {
      return secretCookies;
    }
  }
  return fs.existsSync(localCookies) ? localCookies : null;
}

let queueChain = Promise.resolve();
function runQueued(fn) {
  const next = queueChain.then(fn, fn);
  queueChain = next.catch(() => {});
  return next;
}

function extract(id) {
  const hit = cache.get(id);
  if (hit && Date.now() - hit.time < 60 * 60 * 1000) return hit.promise;

  const promise = runQueued(() => new Promise((resolve, reject) => {
    const args = [
      '-f', 'bestaudio/best',
      '-g',
      '--no-playlist',
      '--no-warnings',
      '--no-check-certificates',
      '--extractor-args', 'youtube:player_client=android,ios,mweb'
    ];

    const cookiesPath = getCookiesPath();
    if (cookiesPath) args.push('--cookies', cookiesPath);
    args.push('https://www.youtube.com/watch?v=' + id);

    const t0 = Date.now();
    execFile(YTDLP, args, { timeout: 30000 }, (err, stdout, stderr) => {
      const url = String(stdout).trim().split('\n')[0];
      console.log(`yt-dlp ${id} finished in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
      if (!err && url) return resolve(url);

      console.error('AUDIO ERROR:', id, stderr || (err && err.message));
      cache.delete(id);
      const errText = String(stderr || (err && err.message) || 'No audio URL').trim();
      const lines = errText.split('\n').filter(l => l.startsWith('ERROR'));
      reject(new Error(lines.pop() || errText.slice(-300)));
    });
  }));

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

app.get('/api/debug', async (req, res) => {
  const id = String(req.query.id || 'dQw4w9WgXcQ').trim();
  const cookiesPath = getCookiesPath();
  const url = 'https://www.youtube.com/watch?v=' + id;

  const run = (label, extraArgs) => new Promise((resolve) => {
    const args = ['--list-formats', '--no-playlist', '--no-warnings', '--no-check-certificates', ...extraArgs, url];
    execFile(YTDLP, args, { timeout: 25000 }, (err, stdout, stderr) => {
      resolve(`=== ${label} ===\n${stdout}\n${stderr ? 'STDERR: ' + stderr : ''}\n${err ? 'ERR: ' + err.message : ''}\n`);
    });
  });

  const out1 = await run('NO COOKIES + android_vr', ['--extractor-args', 'youtube:player_client=android_vr']);
  const out2 = await run('WITH COOKIES + mweb', [...(cookiesPath ? ['--cookies', cookiesPath] : []), '--extractor-args', 'youtube:player_client=mweb']);
  res.type('text/plain').send(out1 + '\n' + out2);
});
  const cookiesPath = getCookiesPath();
  if (cookiesPath) args.push('--cookies', cookiesPath);
  args.push('https://www.youtube.com/watch?v=' + id);

  execFile(YTDLP, args, { timeout: 30000 }, (err, stdout, stderr) => {
    res.type('text/plain').send(
      `=== STDOUT ===\n${stdout}\n\n=== STDERR ===\n${stderr}\n\n=== ERR ===\n${err ? err.message : 'none'}`
    );
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`B Music Audio API running on port ${PORT} (cookies: ${!!getCookiesPath()})`));
