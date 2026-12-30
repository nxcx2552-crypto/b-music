const express = require('express');
const cors = require('cors');
const path = require('path');
const { spawn } = require('child_process');

const app = express();
app.set('trust proxy', 1);
app.use(cors());

const YTDLP = path.join(__dirname, 'yt-dlp');
const isId = id => /^[a-zA-Z0-9_-]{11}$/.test(id);

app.get('/', (req, res) => {
  res.json({
    ok: true,
    service: 'B Music Audio Stream API (Direct yt-dlp pipe)'
  });
});

app.get('/api/audio', (req, res) => {
  const id = String(req.query.id || '').trim();
  if (!isId(id)) return res.status(400).json({ error: 'Invalid videoId' });
  res.json({ audioUrl: `${req.protocol}://${req.get('host')}/api/stream?id=${id}` });
});

// ให้ yt-dlp ดึงและสตรีมเสียงออกมาตรงๆ (-o -) เพื่อไม่ให้โดน YouTube บล็อก 403 / 502
app.get('/api/stream', (req, res) => {
  const id = String(req.query.id || '').trim();
  if (!isId(id)) return res.status(400).end();

  const args = [
    '-f', '18/bestaudio/best',
    '-o', '-',
    '--no-playlist',
    '--no-warnings',
    '--no-check-certificates',
    '--extractor-args', 'youtube:player_client=android_vr,ios',
    'https://www.youtube.com/watch?v=' + id
  ];

  res.setHeader('Content-Type', 'video/mp4');
  res.setHeader('Cache-Control', 'no-cache');

  const proc = spawn(YTDLP, args);

  proc.stdout.pipe(res);

  proc.stderr.on('data', (chunk) => {
    console.error('YTDLP STDERR:', chunk.toString());
  });

  proc.on('error', (err) => {
    console.error('SPAWN ERROR:', err.message);
    if (!res.headersSent) res.status(502).send(err.message);
  });

  req.on('close', () => {
    if (!proc.killed) proc.kill('SIGKILL');
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`B Music Audio API running on port ${PORT}`));
