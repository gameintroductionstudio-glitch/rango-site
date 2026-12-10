'use strict';
// Rango server: no npm packages needed. Run: ADMIN_PASSWORD='your-strong-pass' node server.js
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const PORT = +process.env.PORT || 3000, HOST = process.env.HOST || '127.0.0.1';
const PASS = process.env.ADMIN_PASSWORD || '', SECRET = process.env.SECRET || crypto.randomBytes(32).toString('hex');
if (PASS.length < 8) { console.error('ADMIN_PASSWORD must be at least 8 characters.'); process.exit(1); }
const PUB = path.join(__dirname, 'public'), FILE = path.join(process.env.DATA_DIR || __dirname, 'data.json');

const seed = () => ({
  services: [
    ['روتوش پرتره حرفه‌ای', 'پوستی صاف‌تر از سپیده‌دم، بی‌آنکه از چهره‌تان چیزی کم شود.', '۲ تا ۳ روز', 350000],
    ['رنگ و نور', 'نور را آرام‌آرام برمی‌گردانیم سر جایش، تا عکس دوباره نفس بکشد.', '۱ تا ۲ روز', 220000],
    ['ترمیم عکس‌های کهنه', 'چین‌های زمان را صاف می‌کنیم و خاطره را تازه نگه می‌داریم.', '۴ تا ۶ روز', 480000],
    ['ترکیب هنری و طراحی جلد', 'چند تصویر پراکنده، یک قصه‌ی واحد؛ هنری که فقط مال شماست.', '۵ تا ۷ روز', 650000]
  ].map((x, i) => ({ id: 's' + (i + 1), title: x[0], desc: x[1], time: x[2], price: x[3], active: true })),
  orders: [],
  reviews: [
    ['مریم احمدی', 'روتوش پرتره حرفه‌ای', 5, 'عکس مادربزرگم رو چنان زنده کردن که اشکم درآمد. ممنونم!'],
    ['امیر کاظمی', 'رنگ و نور', 5, 'رنگ و نور عکس‌های سفرمون شد همون حس واقعی.']
  ].map((x, i) => ({ id: 'r' + (i + 1), at: Date.now(), name: x[0], service: x[1], rating: x[2], text: x[3], approved: true }))
});
let db;
try { db = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) { db = seed(); save(); }
function save() { fs.writeFileSync(FILE + '.tmp', JSON.stringify(db)); fs.renameSync(FILE + '.tmp', FILE); }

// ---- helpers
const sig = e => crypto.createHmac('sha256', SECRET).update(String(e)).digest('hex');
const mkToken = () => { const e = Date.now() + 12 * 36e5; return e + '.' + sig(e); };
const okToken = t => {
  const [e, g] = String(t || '').split('.');
  if (!e || !g || Date.now() > +e) return false;
  const a = Buffer.from(sig(e)), b = Buffer.from(g);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};
const sha = s => crypto.createHash('sha256').update(String(s)).digest();
const hits = new Map();
setInterval(() => hits.clear(), 36e5).unref();
const hit = (k, max, ms) => { const n = Date.now(), h = hits.get(k); if (!h || n - h.t > ms) { hits.set(k, { t: n, c: 1 }); return true; } return ++h.c <= max; };
const J = (r, c, o) => { r.writeHead(c, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); r.end(JSON.stringify(o)); };
const readBody = q => new Promise((ok, no) => {
  let b = '';
  q.on('data', d => { b += d; if (b.length > 2e5) { q.destroy(); no(new Error('big')); } });
  q.on('end', () => { try { ok(JSON.parse(b || '{}')); } catch (e) { no(e); } });
  q.on('error', no);
});
const en = s => String(s == null ? '' : s).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim();
const tx = (s, n) => String(s == null ? '' : s).trim().slice(0, n);
const STATUS = ['new', 'doing', 'done', 'canceled'];

// ---- API
async function api(q, r, p, m, ip) {
  if (m === 'GET' && p === '/api/services') return J(r, 200, db.services.filter(s => s.active !== false));
  if (m === 'GET' && p === '/api/reviews') return J(r, 200, db.reviews.filter(x => x.approved));
  if (m === 'POST' && p === '/api/orders') {
    if (!hit('p' + ip, 20, 36e5)) return J(r, 429, { error: 'rate' });
    const b = await readBody(q);
    const o = { id: crypto.randomUUID(), at: Date.now(), status: 'new', service: tx(b.service, 80), name: tx(b.name, 80), phone: en(b.phone), email: tx(b.email, 120), link: tx(b.link, 300), file: tx(b.file, 120), note: tx(b.note, 1000) };
    if (o.name.length < 3 || !/^09\d{9}$/.test(o.phone)) return J(r, 400, { error: 'invalid' });
    db.orders.unshift(o); save();
    return J(r, 201, { ok: true, code: o.id.slice(0, 6).toUpperCase() });
  }
  if (m === 'POST' && p === '/api/reviews') {
    if (!hit('p' + ip, 20, 36e5)) return J(r, 429, { error: 'rate' });
    const b = await readBody(q);
    const v = { id: crypto.randomUUID(), at: Date.now(), name: tx(b.name, 60), service: tx(b.service, 80), rating: Math.min(5, Math.max(1, Math.round(+b.rating) || 5)), text: tx(b.text, 600), approved: false };
    if (v.name.length < 2 || v.text.length < 8) return J(r, 400, { error: 'invalid' });
    db.reviews.unshift(v); save();
    return J(r, 201, { ok: true });
  }
  if (m === 'POST' && p === '/api/login') {
    if (!hit('l' + ip, 10, 6e5)) return J(r, 429, { error: 'rate' });
    const b = await readBody(q);
    if (crypto.timingSafeEqual(sha(b.password), sha(PASS))) return J(r, 200, { token: mkToken() });
    return J(r, 401, { error: 'bad' });
  }
  if (p.startsWith('/api/admin/')) {
    const t = (q.headers.authorization || '').replace(/^Bearer /, '');
    if (!okToken(t)) return J(r, 401, { error: 'auth' });
    const [, , , coll, id] = p.split('/');
    if (m === 'GET' && coll === 'data') return J(r, 200, db);
    if (m === 'PUT' && coll === 'services') {
      const a = await readBody(q);
      if (!Array.isArray(a)) return J(r, 400, { error: 'invalid' });
      db.services = a.slice(0, 50).map((x, i) => ({ id: tx(x.id, 40) || 's' + Date.now() + i, title: tx(x.title, 80), desc: tx(x.desc, 400), time: tx(x.time, 40), price: Math.max(0, +en(x.price) || 0), active: x.active !== false }));
      save(); return J(r, 200, { ok: true });
    }
    if (m === 'PATCH' && coll === 'orders') {
      const b = await readBody(q), o = db.orders.find(x => x.id === id);
      if (!o || !STATUS.includes(b.status)) return J(r, 400, { error: 'invalid' });
      o.status = b.status; save(); return J(r, 200, { ok: true });
    }
    if (m === 'PATCH' && coll === 'reviews') {
      const b = await readBody(q), v = db.reviews.find(x => x.id === id);
      if (!v) return J(r, 400, { error: 'invalid' });
      v.approved = !!b.approved; save(); return J(r, 200, { ok: true });
    }
    if (m === 'DELETE' && (coll === 'orders' || coll === 'reviews')) {
      db[coll] = db[coll].filter(x => x.id !== id); save(); return J(r, 200, { ok: true });
    }
  }
  return J(r, 404, { error: 'not found' });
}

// ---- static files
const MT = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.json': 'application/json' };
function serve(r, p) {
  let f = path.normalize(decodeURIComponent(p));
  if (f === '/admin') { r.writeHead(301, { Location: '/admin/' }); return r.end(); }
  if (f.endsWith('/')) f += 'index.html';
  const fp = path.join(PUB, f);
  if (!fp.startsWith(PUB + path.sep)) { r.writeHead(403); return r.end(); }
  fs.readFile(fp, (e, d) => {
    if (e) { r.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return r.end('پیدا نشد'); }
    const h = { 'Content-Type': MT[path.extname(fp)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin' };
    if (/\.(woff2|png|jpg|webp|svg|ico)$/.test(fp)) h['Cache-Control'] = 'public, max-age=2592000';
    r.writeHead(200, h); r.end(d);
  });
}

http.createServer(async (q, r) => {
  const p = new URL(q.url, 'http://x').pathname;
  const ip = HOST === '127.0.0.1' ? (q.headers['x-real-ip'] || q.socket.remoteAddress) : q.socket.remoteAddress;
  try {
    if (p.startsWith('/api/')) return await api(q, r, p, q.method, ip);
    if (q.method !== 'GET' && q.method !== 'HEAD') { r.writeHead(405); return r.end(); }
    serve(r, p);
  } catch (e) { if (!r.headersSent) J(r, 400, { error: 'bad request' }); }
}).listen(PORT, HOST, () => console.log(`Rango running on http://${HOST}:${PORT}  (admin: /admin/)`));
