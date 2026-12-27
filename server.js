const express = require('express');
const cors = require('cors');
const { execFile } = require('child_process');

const app = express();
app.use(cors());

app.get('/', (req, res) => {
  res.json({ ok: true, service: 'B Music Audio Stream API' });
});

app.get('/api/audio', (req, res) => {
  const videoId = String(req.query.id || '').trim();
  if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
    return res.status(400).json({ error: 'Invalid videoId' });
  }

  const url = `https://www.youtube.com/watch?v=${videoId}`;
  execFile('yt-dlp', ['-f', 'bestaudio', '-g', '--no-playlist', url], { timeout: 20000 }, (err, stdout, stderr) => {
    if (err || !stdout) {
      return res.status(500).json({ error: 'Failed to extract audio stream' });
    }
    const audioUrl = stdout.trim().split('\n')[0];
    res.json({ audioUrl });
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`B Music Audio API running on port ${PORT}`));
