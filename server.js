const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { URL } = require('url');

const PORT = 5000;
const HOST = '0.0.0.0';
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const CONFIG_PATH = path.join(DATA_DIR, 'config.json');
const TOKEN_PATH = path.join(DATA_DIR, 'admin-token');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.jsx': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.ogg': 'video/ogg',
  '.mov': 'video/quicktime',
  '.txt': 'text/plain; charset=utf-8',
};

// ---------- Config + admin token ----------
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

function readConfig() {
  try { return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')); }
  catch { return { feedUrl: '' }; }
}
function writeConfig(cfg) {
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2));
}

let ADMIN_TOKEN = process.env.ADMIN_TOKEN;
if (!ADMIN_TOKEN) {
  if (fs.existsSync(TOKEN_PATH)) {
    ADMIN_TOKEN = fs.readFileSync(TOKEN_PATH, 'utf8').trim();
  } else {
    ADMIN_TOKEN = crypto.randomBytes(18).toString('base64url');
    fs.writeFileSync(TOKEN_PATH, ADMIN_TOKEN);
  }
}
console.log('Admin token (use at /admin):', ADMIN_TOKEN);

// ---------- Tiny RSS / Atom parser ----------
function decodeEntities(s = '') {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n, 10)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&amp;/g, '&');
}
function stripHtml(s = '') {
  return decodeEntities(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}
function pickTag(block, tag) {
  const re = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'i');
  const m = block.match(re);
  return m ? decodeEntities(m[1]).trim() : '';
}
function pickAttr(block, tag, attr) {
  const re = new RegExp(`<${tag}\\b[^>]*\\b${attr}=["']([^"']+)["'][^>]*>`, 'i');
  const m = block.match(re);
  return m ? m[1] : '';
}
function findFirstImage(block, htmlBlob) {
  // 1) media:content url, media:thumbnail url, enclosure url
  let url = pickAttr(block, 'media:content', 'url')
    || pickAttr(block, 'media:thumbnail', 'url')
    || pickAttr(block, 'enclosure', 'url');
  if (url) return url;
  // 2) <img src> in description/content
  const m = (htmlBlob || '').match(/<img\b[^>]*\bsrc=["']([^"']+)["']/i);
  return m ? m[1] : '';
}

function parseFeed(xml) {
  const out = { title: '', link: '', items: [] };
  // Channel title (RSS) or feed title (Atom)
  out.title = stripHtml(pickTag(xml, 'title'));

  const isAtom = /<feed\b/i.test(xml) && !/<rss\b/i.test(xml);
  const itemTag = isAtom ? 'entry' : 'item';
  const itemRe = new RegExp(`<${itemTag}\\b[^>]*>([\\s\\S]*?)</${itemTag}>`, 'gi');
  let m;
  while ((m = itemRe.exec(xml)) !== null) {
    const block = m[1];
    const title = stripHtml(pickTag(block, 'title'));

    let link = '';
    if (isAtom) {
      link = pickAttr(block, 'link', 'href') || pickTag(block, 'id');
    } else {
      link = pickTag(block, 'link');
      if (!link) link = pickAttr(block, 'link', 'href');
    }

    const descHtml = pickTag(block, 'content:encoded')
      || pickTag(block, 'description')
      || pickTag(block, 'summary')
      || pickTag(block, 'content');
    const description = stripHtml(descHtml);

    const pubDate = pickTag(block, 'pubDate')
      || pickTag(block, 'updated')
      || pickTag(block, 'published')
      || pickTag(block, 'dc:date');

    const author = stripHtml(
      pickTag(block, 'dc:creator')
      || pickTag(block, 'author')
      || pickTag(pickTag(block, 'author'), 'name')
    );

    const category = stripHtml(pickTag(block, 'category'));
    const image = findFirstImage(block, descHtml);

    out.items.push({
      title, link: link.trim(), description, pubDate, author, category, image,
    });
  }
  return out;
}

// ---------- HTTP helpers ----------
function fetchUrl(urlStr, redirects = 3) {
  return new Promise((resolve, reject) => {
    let url;
    try { url = new URL(urlStr); } catch (e) { return reject(new Error('Invalid URL')); }
    if (!/^https?:$/.test(url.protocol)) return reject(new Error('Only http(s) allowed'));
    const lib = url.protocol === 'https:' ? https : http;
    const req = lib.get(url, {
      headers: {
        'User-Agent': 'SPSG-RSS-Reader/1.0 (+https://southeasternus.org)',
        'Accept': 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5',
      },
      timeout: 12000,
    }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && redirects > 0) {
        const next = new URL(res.headers.location, url).toString();
        res.resume();
        return fetchUrl(next, redirects - 1).then(resolve, reject);
      }
      if (res.statusCode < 200 || res.statusCode >= 300) {
        res.resume();
        return reject(new Error(`Upstream returned ${res.statusCode}`));
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    });
    req.on('timeout', () => { req.destroy(new Error('Upstream timeout')); });
    req.on('error', reject);
  });
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => {
      chunks.push(c);
      if (Buffer.concat(chunks).length > 64 * 1024) {
        req.destroy(); reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function getAuthToken(req) {
  const h = req.headers['authorization'] || '';
  if (h.toLowerCase().startsWith('bearer ')) return h.slice(7).trim();
  const u = new URL(req.url, `http://${req.headers.host}`);
  return u.searchParams.get('token') || '';
}

// ---------- Feed cache ----------
const feedCache = new Map(); // key: url -> { ts, data }
const CACHE_MS = 5 * 60 * 1000;

async function getFeed(url, force = false) {
  const cached = feedCache.get(url);
  if (!force && cached && Date.now() - cached.ts < CACHE_MS) return cached.data;
  const xml = await fetchUrl(url);
  const data = parseFeed(xml);
  feedCache.set(url, { ts: Date.now(), data });
  return data;
}

// ---------- Routing ----------
async function handleApi(req, res, urlObj) {
  const route = urlObj.pathname;

  if (route === '/api/feed' && req.method === 'GET') {
    const cfg = readConfig();
    const url = urlObj.searchParams.get('url') || cfg.feedUrl;
    if (!url) return sendJson(res, 400, { error: 'No feed URL configured.' });
    try {
      const data = await getFeed(url, urlObj.searchParams.get('refresh') === '1');
      return sendJson(res, 200, { feedUrl: url, ...data });
    } catch (e) {
      return sendJson(res, 502, { error: 'Failed to fetch feed', detail: String(e.message || e) });
    }
  }

  if (route === '/api/config' && req.method === 'GET') {
    return sendJson(res, 200, readConfig());
  }

  if (route === '/api/config' && req.method === 'PUT') {
    if (getAuthToken(req) !== ADMIN_TOKEN) {
      return sendJson(res, 401, { error: 'Unauthorized' });
    }
    try {
      const body = await readBody(req);
      const data = JSON.parse(body || '{}');
      const feedUrl = String(data.feedUrl || '').trim();
      if (!feedUrl) return sendJson(res, 400, { error: 'feedUrl is required' });
      try { new URL(feedUrl); } catch { return sendJson(res, 400, { error: 'Invalid URL' }); }
      writeConfig({ feedUrl });
      feedCache.clear();
      return sendJson(res, 200, { ok: true, feedUrl });
    } catch (e) {
      return sendJson(res, 400, { error: 'Bad request', detail: String(e.message || e) });
    }
  }

  return sendJson(res, 404, { error: 'Not found' });
}

const server = http.createServer(async (req, res) => {
  try {
    const urlObj = new URL(req.url, `http://${req.headers.host}`);
    if (urlObj.pathname.startsWith('/api/')) {
      return handleApi(req, res, urlObj);
    }

    let urlPath = decodeURIComponent(urlObj.pathname);
    if (urlPath === '/') urlPath = '/index.html';

    const filePath = path.normalize(path.join(ROOT, urlPath));
    if (!filePath.startsWith(ROOT)) {
      res.writeHead(403); return res.end('Forbidden');
    }

    fs.stat(filePath, (err, stat) => {
      if (err || !stat.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        return res.end('Not found');
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      });
      fs.createReadStream(filePath).pipe(res);
    });
  } catch (e) {
    res.writeHead(500); res.end('Server error');
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Static server running at http://${HOST}:${PORT}`);
});
