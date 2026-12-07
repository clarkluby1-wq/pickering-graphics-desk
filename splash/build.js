// Website splash that updates itself. Run by .github/workflows/splash.yml every night at 11:59 p.m.
// Finds the Panthers' next game (the first one not marked final), and only when it has changed
// (or the designs in src/ have changed) makes new pictures:
//   splash/splash.jpg     1600x900, shown by the club website's splash screen
//   splash/instagram.jpg  1080x1350 matching Instagram post
//   splash/go.html        where a click on the splash goes: Tickets for a home game, FloHockey for away
//   splash/next.json      what the pictures show (also used to tell whether anything changed)
// The designs are copies of next-game-splash.html / next-game-ig.html from Clark's PA Lineup Desk folder
// (tools/build-viewer.js copies them here each time it publishes).
// Local test: CHROME="C:/Program Files/Google/Chrome/Application/chrome.exe" node splash/build.js [YYYY-MM-DD]
const https = require('https'), fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto'), { execFileSync } = require('child_process');
const DIR = __dirname, SRC = path.join(DIR, 'src');
const CHROME = process.env.CHROME || 'google-chrome';
const base = 'https://lscluster.hockeytech.com/feed/index.php?key=77a0bd73d9d363d3&client_code=ojhl&lang=en&league_id=1&fmt=json&feed=modulekit';
const SITE = 'https://pickeringpanthers.ojhl.ca';
const PIC = '25';
// The league's schedule has some rinks under short names; write them out in full (add more as they come up).
const VENUES = { 'Sixteen Mile': 'Sixteen Mile Sports Complex' };
const get = u => new Promise((r, j) => https.get(u, res => { let b = ''; res.setEncoding('utf8'); res.on('data', d => b += d); res.on('end', () => { try { let t = b.trim(); if (t[0] === '(') t = t.slice(1, -1); r(JSON.parse(t)); } catch (e) { j(e); } }); }).on('error', j));
// "today" in Pickering, not in the cloud computer's time zone
const today = process.argv[2] || new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date());

(async () => {
  const seasons = (await get(base + '&view=seasons')).SiteKit.Seasons.filter(s => s.career === '1');
  const season = seasons.find(s => s.start_date <= today) || seasons[0];
  const sid = season.season_id;
  const [games, teams] = await Promise.all([
    get(base + `&view=schedule&team_id=${PIC}&season_id=${sid}`).then(d => d.SiteKit.Schedule || []),
    get(base + '&view=teamsbyseason&season_id=' + sid).then(d => d.SiteKit.Teamsbyseason || []),
  ]);
  const team = id => { const t = teams.find(x => String(x.id) === String(id)) || {}; return { id: String(id), name: t.name || '', code: t.code || '', logo: t.team_logo_url || '' }; };
  // A game stays on the splash until the league marks it final (so it's up all game day, and switches after the horn).
  const upcoming = games.filter(g => g.final !== '1' && g.date_played >= today)
    .sort((a, b) => (a.date_played + a.schedule_time).localeCompare(b.date_played + b.schedule_time));
  const card = g => g && {
    id: g.game_id, date: g.date_played, time: g.schedule_time, timeTbd: g.time_tbd === '1', iso: g.GameDateISO8601,
    home: String(g.home_team) === PIC, venue: VENUES[g.venue_name] || g.venue_name || '',
    away: team(g.visiting_team), homeTeam: team(g.home_team),
  };
  const next = card(upcoming[0]);
  if (!next) { console.log('No upcoming games after ' + today + '; leaving the splash as it is.'); return; }
  const nextHome = next.home ? null : card(upcoming.find(g => String(g.home_team) === PIC));

  // Anything that changes the pictures: the two games, and the design files.
  const designs = ['next-game-splash.html', 'next-game-ig.html', 'next-game-logo.js', 'website/current-header.png', 'graphics-archive/pickering-panthers-logo-3000.png', 'graphics-archive/ojhl-logo-white.png'];
  const hash = crypto.createHash('sha1'); designs.forEach(f => hash.update(fs.readFileSync(path.join(SRC, f))));
  const key = JSON.stringify({ next, nextHome, design: hash.digest('hex') });
  const old = fs.existsSync(path.join(DIR, 'next.json')) ? JSON.parse(fs.readFileSync(path.join(DIR, 'next.json'), 'utf8')) : {};
  const line = c => `${c.date} ${c.time.slice(0, 5)} ${c.away.code} @ ${c.homeTeam.code}`;
  if (old.key === key && fs.existsSync(path.join(DIR, 'splash.jpg')) && !process.env.FORCE) { console.log('No change: ' + line(next)); return; }

  fs.writeFileSync(path.join(SRC, 'graphics-out/next-game-data.js'), 'window.NG_DATA = ' + JSON.stringify({ fetched: new Date().toISOString(), today, season: season.season_name, next, nextHome }) + ';\n');
  const shot = (page, w, h, out) => {
    const png = path.join(DIR, out + '.png');
    // --disable-web-security (with its own profile folder) lets next-game-logo.js read the league logo's pixels to cut away its white box
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'splash-chrome-'));
    execFileSync(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files',
      '--disable-web-security', '--user-data-dir=' + profile,
      '--force-device-scale-factor=2', `--window-size=${w},${h}`, '--virtual-time-budget=10000', '--screenshot=' + png,
      'file://' + (process.platform === 'win32' ? '/' : '') + path.join(SRC, page).replace(/\\/g, '/')], { stdio: 'ignore' });
    if (!fs.existsSync(png)) throw new Error('Chrome made no picture for ' + page);
    // shrink the double-size picture to the real size and save as JPG
    const jpg = path.join(DIR, out + '.jpg');
    if (process.platform === 'win32') {
      execFileSync('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Drawing; $i=[System.Drawing.Image]::FromFile('${png}'); $b=New-Object System.Drawing.Bitmap ${w},${h}; $g=[System.Drawing.Graphics]::FromImage($b); $g.InterpolationMode='HighQualityBicubic'; $g.PixelOffsetMode='HighQuality'; $g.DrawImage($i,0,0,${w},${h}); $e=[System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders()|?{$_.MimeType -eq 'image/jpeg'}; $p=New-Object System.Drawing.Imaging.EncoderParameters 1; $p.Param[0]=New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality,[long]90); $b.Save('${jpg}',$e,$p); $g.Dispose(); $b.Dispose(); $i.Dispose()`]);
    } else {
      execFileSync('convert', [png, '-filter', 'Lanczos', '-resize', `${w}x${h}!`, '-quality', '90', jpg]);
    }
    fs.unlinkSync(png);
  };
  shot('next-game-splash.html', 1600, 900, 'splash');
  shot('next-game-ig.html', 1080, 1350, 'instagram');

  const target = next.home ? SITE + '/buy-tickets' : 'https://flosports.link/ojhl';
  fs.writeFileSync(path.join(DIR, 'go.html'), `<!doctype html><html><head><meta charset="utf-8"><title>Pickering Panthers</title>
<meta http-equiv="refresh" content="0;url=${target}"><script>location.replace(${JSON.stringify(target)});</script></head>
<body><a href="${target}">${next.home ? 'Get tickets' : 'Watch live on FloHockey'}</a></body></html>\n`);
  const summary = (next.home ? `vs ${next.away.name}` : `at ${next.homeTeam.name}`) + `, ${next.date} ${next.time.slice(0, 5)}` + (nextHome ? ` (next home: ${nextHome.away.name}, ${nextHome.date})` : '');
  fs.writeFileSync(path.join(DIR, 'next.json'), JSON.stringify({ updated: new Date().toISOString(), today, showing: summary, click: target, next, nextHome, key }, null, 1) + '\n');
  fs.writeFileSync(path.join(DIR, 'last-change.txt'), summary + '\n');
  console.log('New splash: ' + summary);
})().catch(e => { console.error(e.stack || e.message); process.exit(1); });
