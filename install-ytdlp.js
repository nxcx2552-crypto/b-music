// ดาวน์โหลด yt-dlp ตอน build (ไฟล์นี้รวมตัวช่วยของ YouTube มาแล้ว)
const fs = require('fs');
const path = require('path');

(async () => {
  const res = await fetch('https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux');
  if (!res.ok) throw new Error('ดาวน์โหลด yt-dlp ไม่สำเร็จ: HTTP ' + res.status);
  const file = path.join(__dirname, 'yt-dlp');
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  fs.chmodSync(file, 0o755);
  console.log('ติดตั้ง yt-dlp แล้ว');
})().catch(err => { console.error(err); process.exit(1); });
