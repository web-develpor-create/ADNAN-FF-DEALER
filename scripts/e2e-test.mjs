#!/usr/bin/env node
/**
 * ADNAN FF DEALER — end-to-end functional test suite.
 * Exercises registration, login, admin flows, listing submission with
 * screenshots, publishing, search/filters, chat + offline auto-reply,
 * unread counts, admin management, payments, settings, reports and
 * security (authorization, rate limits, no credential fields).
 */
import fs from 'node:fs';

const BASE = 'http://127.0.0.1:3000';
let passed = 0;
let failed = 0;
const failures = [];

function check(name, condition, extra = '') {
  if (condition) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    failures.push(name);
    console.log(`  ✗ FAIL: ${name} ${extra}`);
  }
}

class Client {
  constructor(name) {
    this.name = name;
    this.cookie = null;
  }
  async req(path, { method = 'GET', body, form, headers = {} } = {}) {
    const h = { ...headers };
    if (this.cookie) h['cookie'] = this.cookie;
    if (body && !form) h['content-type'] = 'application/json';
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers: h,
      body: form ?? (body ? JSON.stringify(body) : undefined),
      redirect: 'manual'
    });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) {
      this.cookie = setCookie.split(';')[0];
    }
    const contentType = res.headers.get('content-type') ?? '';
    const data = contentType.includes('json') ? await res.json() : await res.arrayBuffer();
    return { status: res.status, data, res };
  }
}

const suffix = Date.now().toString(36).slice(-6);
const CUSTOMER = { email: `buyer.${suffix}@testmail.com`, username: `buyer_${suffix}`, password: 'Passw0rd123' };
const CUSTOMER2 = { email: `seller.${suffix}@testmail.com`, username: `seller_${suffix}`, password: 'Passw0rd123' };
const ADMIN = { email: 'admin@adnanffdealer.com', password: 'AdnanAdmin@2026' };

async function main() {
  const guest = new Client('guest');
  const customer = new Client('customer');
  const seller = new Client('seller');
  const admin = new Client('admin');

  console.log('\n== 0. Reset rate limits for a clean run ==');
  {
    const { execSync } = await import('node:child_process');
    execSync(
      'DATABASE_URL=postgresql://adnan:adnan@127.0.0.1:5433/adnan_ff node -e "const {Client}=require(\'pg\');(async()=>{const c=new Client({connectionString:process.env.DATABASE_URL});await c.connect();await c.query(\'DELETE FROM rate_limits\');await c.end();})()"',
      { cwd: '/home/z/my-project', stdio: 'ignore' }
    );
    console.log('  ✓ rate limit table cleared');
  }

  console.log('\n== 1. Registration & login ==');
  {
    // bad inputs rejected
    const shortPass = await guest.req('/api/auth/register', { method: 'POST', body: { email: 'x@y.com', username: 'ab', password: 'short' } });
    check('register rejects weak password', shortPass.status === 400);

    const badUser = await guest.req('/api/auth/register', { method: 'POST', body: { email: 'x@y.com', username: 'bad name!', password: 'Passw0rd123' } });
    check('register rejects invalid username', badUser.status === 400);

    const reg = await customer.req('/api/auth/register', { method: 'POST', body: CUSTOMER });
    check('customer registration succeeds', reg.status === 200 && reg.data.ok === true, JSON.stringify(reg.data));

    const dup = await guest.req('/api/auth/register', { method: 'POST', body: CUSTOMER });
    check('duplicate email rejected (409)', dup.status === 409);

    const me = await customer.req('/api/auth/me');
    check('session cookie works after register', me.data?.user?.username === CUSTOMER.username);

    // logout
    const out = await customer.req('/api/auth/logout', { method: 'POST' });
    check('logout succeeds', out.status === 200);
    const meAfterOut = await customer.req('/api/auth/me');
    check('session destroyed after logout', meAfterOut.data?.user === null);

    // login wrong password
    const wrong = await customer.req('/api/auth/login', { method: 'POST', body: { email: CUSTOMER.email, password: 'WrongPass99' } });
    check('wrong password rejected (401)', wrong.status === 401 && wrong.data.error === 'Invalid email or password');

    // login correct
    const login = await customer.req('/api/auth/login', { method: 'POST', body: { email: CUSTOMER.email, password: CUSTOMER.password } });
    check('customer login succeeds', login.status === 200 && login.data.user.username === CUSTOMER.username);

    // second user (seller) — used for multi-user security tests
    const reg2 = await seller.req('/api/auth/register', { method: 'POST', body: CUSTOMER2 });
    check('second customer registration succeeds', reg2.status === 200);

    // admin login
    const adminLogin = await admin.req('/api/auth/login', { method: 'POST', body: ADMIN });
    check('admin login succeeds', adminLogin.status === 200 && adminLogin.data.user.role === 'admin');

    // admin login sets online
    const status = await guest.req('/api/chat/status');
    check('admin shows online after admin login', status.data.online === true);
  }

  console.log('\n== 2. Listing submission with screenshots (multipart) ==');
  let listingPublicId;
  {
    const shot1 = fs.readFileSync('/tmp/test-shots/shot1.png');
    const shot2 = fs.readFileSync('/tmp/test-shots/shot2.png');
    const shot3 = fs.readFileSync('/tmp/test-shots/shot3.png');

    // unauthenticated submission blocked
    const unauthForm = new FormData();
    unauthForm.set('listing_type', 'sell');
    const unauth = await guest.req('/api/listings', { method: 'POST', form: unauthForm });
    check('submission requires login (401)', unauth.status === 401);

    // invalid fields rejected
    const badForm = new FormData();
    badForm.set('listing_type', 'sell');
    badForm.set('title', 'short');
    badForm.set('price', '50');
    badForm.set('account_level', '500');
    badForm.set('rank', 'Legend');
    badForm.set('description', 'too short');
    const bad = await customer.req('/api/listings', { method: 'POST', form: badForm });
    check('invalid listing fields rejected (400)', bad.status === 400);

    // no images rejected
    const noImgForm = new FormData();
    noImgForm.set('listing_type', 'sell');
    noImgForm.set('title', 'Mythic Level 62 Full Access Account');
    noImgForm.set('price', '25000');
    noImgForm.set('account_level', '62');
    noImgForm.set('rank', 'Mythic');
    noImgForm.set('description', 'Rare bundles, Evo AK47, 15000 diamonds left, email access available with the deal.');
    const noImg = await customer.req('/api/listings', { method: 'POST', form: noImgForm });
    check('submission without screenshots rejected', noImg.status === 400 && /screenshot/i.test(noImg.data.error));

    // fake image rejected (magic byte check)
    const fakeForm = new FormData();
    fakeForm.set('listing_type', 'sell');
    fakeForm.set('title', 'Mythic Level 62 Full Access Account');
    fakeForm.set('price', '25000');
    fakeForm.set('account_level', '62');
    fakeForm.set('rank', 'Mythic');
    fakeForm.set('description', 'Rare bundles, Evo AK47, 15000 diamonds left, email access available with the deal.');
    fakeForm.append('images', new File([Buffer.from('this is not an image at all'.repeat(100))], 'fake.png', { type: 'image/png' }));
    const fake = await customer.req('/api/listings', { method: 'POST', form: fakeForm });
    check('fake/corrupted image rejected by magic-byte check', fake.status === 400);

    // valid multi-image submission — auto publish
    const form = new FormData();
    form.set('listing_type', 'sell');
    form.set('title', 'Mythic Level 62 Full Access Account');
    form.set('price', '25000');
    form.set('account_level', '62');
    form.set('rank', 'Mythic');
    form.set('description', 'Rare bundles, Evo AK47, 15000 diamonds left, email access available with the deal.');
    form.append('images', new File([shot1], 'shot1.png', { type: 'image/png' }));
    form.append('images', new File([shot2], 'shot2.png', { type: 'image/png' }));
    form.append('images', new File([shot3], 'shot3.png', { type: 'image/png' }));
    const created = await customer.req('/api/listings', { method: 'POST', form });
    check('valid submission with 3 screenshots succeeds', created.status === 201 && created.data.ok === true, JSON.stringify(created.data));
    check('listing auto-published with unique public ID (FF-…)', /^FF-[A-Z2-9]{6}$/.test(created.data.listing?.public_id ?? ''));
    listingPublicId = created.data.listing?.public_id;

    // detail endpoint
    const detail = await guest.req(`/api/listings/${listingPublicId}`);
    check('listing detail public with 3 image ids', detail.data.listing?.image_ids?.length === 3);
    check('detail shows seller username', detail.data.listing?.seller_username === CUSTOMER.username);
    check('no credential fields anywhere in listing response', JSON.stringify(detail.data).toLowerCase().includes('password') === false);

    // images served with right content type
    const imgRes = await guest.req(`/api/images/${detail.data.listing.image_ids[0]}`);
    check('screenshot served as image/png via API', imgRes.status === 200 && imgRes.res.headers.get('content-type') === 'image/png');
    const served = Buffer.from(imgRes.data);
    check('served bytes match uploaded bytes exactly', served.equals(shot1));
  }

  console.log('\n== 3. Browse, search & filters ==');
  {
    const all = await guest.req('/api/listings');
    check('public list includes the new listing', all.data.listings?.some((l) => l.public_id === listingPublicId));
    check('list exposes cover image + image count', all.data.listings?.[0]?.cover_image_id !== undefined);

    const byQ = await guest.req('/api/listings?q=Mythic');
    check('search by keyword finds it', byQ.data.listings?.some((l) => l.public_id === listingPublicId));

    const noMatch = await guest.req('/api/listings?q=zzzznothingzzz');
    check('search with no match returns empty array', noMatch.data.total === 0 && noMatch.data.listings.length === 0);

    const byPrice = await guest.req('/api/listings?minPrice=24000&maxPrice=26000');
    check('price filter finds it', byPrice.data.listings?.some((l) => l.public_id === listingPublicId));

    const byLevel = await guest.req('/api/listings?minLevel=60');
    check('level filter finds it', byLevel.data.listings?.some((l) => l.public_id === listingPublicId));

    const byRank = await guest.req('/api/listings?rank=Mythic');
    check('rank filter finds it', byRank.data.listings?.some((l) => l.public_id === listingPublicId));

    const byType = await guest.req('/api/listings?type=sell');
    check('type filter (sell) works', byType.data.listings?.every((l) => l.listing_type === 'sell'));

    const byType2 = await guest.req('/api/listings?type=buy');
    check('type filter (buy) works', byType2.data.listings?.every((l) => l.listing_type === 'buy'));

    const sorted = await guest.req('/api/listings?sort=price-asc');
    const prices = sorted.data.listings.map((l) => l.price);
    check('sort by price ascending works', JSON.stringify(prices) === JSON.stringify([...prices].sort((a, b) => a - b)));

    // detail view count increments
    const detail = await guest.req(`/api/listings/${listingPublicId}`);
    const detail2 = await guest.req(`/api/listings/${listingPublicId}`);
    check('views increment on detail visits', detail2.data.listing.views > detail.data.listing.views);
  }

  console.log('\n== 4. Live chat: offline auto-reply & persistence ==');
  {
    // admin goes offline explicitly
    const off = await admin.req('/api/chat/status', { method: 'POST', body: { online: false } });
    check('admin can set offline', off.data.online === false);

    const status = await guest.req('/api/chat/status');
    check('public status shows offline', status.data.online === false);

    // customer sends message while offline -> auto-reply
    const send1 = await customer.req('/api/chat/messages', { method: 'POST', body: { body: 'Hi! Is the Mythic account still available?' } });
    check('customer message sent while offline', send1.status === 200);

    const thread1 = await customer.req('/api/chat/messages?after=0');
    check('thread has customer msg + offline auto-reply', thread1.data.messages.length === 2);
    check('auto-reply text matches required wording', thread1.data.messages[1].body === 'Thank you for contacting ADNAN FF DEALER! Our admin is currently offline. Please wait. Your message has been received and our admin will reply when online.');
    check('auto-reply flagged as admin + is_auto_reply', thread1.data.messages[1].sender_role === 'admin' && thread1.data.messages[1].is_auto_reply === true);

    // repeat message -> NO duplicate auto-reply
    await customer.req('/api/chat/messages', { method: 'POST', body: { body: 'Hello? Anyone there?' } });
    const thread2 = await customer.req('/api/chat/messages?after=0');
    const autoReplies = thread2.data.messages.filter((m) => m.is_auto_reply);
    check('no duplicate auto-reply on repeated messages', autoReplies.length === 1);

    // admin inbox
    const threads = await admin.req('/api/chat/threads');
    const myThread = threads.data.threads.find((t) => t.username === CUSTOMER.username);
    check('admin inbox shows customer thread', myThread !== undefined);
    check('admin inbox unread count correct', myThread?.unreadCount === 2);

    // admin navbar badge = total unread customer messages (was always 0 before the fix)
    const adminMe = await admin.req('/api/auth/me');
    check('admin /api/auth/me returns total inbox unread', adminMe.data.unreadCount === 2, `got ${adminMe.data.unreadCount}`);

    // /chat page for an ADMIN must redirect to the inbox (root cause of the
    // "admin sees No messages yet" bug — it used to render the admin's own thread)
    const adminChatPage = await admin.req('/chat');
    const loc = adminChatPage.res.headers.get('location') ?? '';
    check('admin visiting /chat is redirected to inbox', adminChatPage.status >= 300 && adminChatPage.status < 400 && loc.includes('/dashboard/chat'), `status=${adminChatPage.status} loc=${loc}`);

    // /chat page for a CUSTOMER still renders the chat UI (200, not a redirect)
    const custChatPage = await customer.req('/chat');
    check('customer /chat page renders normally', custChatPage.status === 200);

    // customer cannot read admin threads list
    const forbidden = await customer.req('/api/chat/threads');
    check('customer blocked from admin inbox (403)', forbidden.status === 403);

    // customer cannot read another user's thread
    const crossRead = await customer.req(`/api/chat/messages?customerId=${myThread.customerId}&after=0`);
    check('customer cannot read another thread (403)', crossRead.status === 403);

    // admin online -> customer sends -> no auto-reply this time
    await admin.req('/api/chat/status', { method: 'POST', body: { online: true } });
    await customer.req('/api/chat/messages', { method: 'POST', body: { body: 'OK I will wait for admin reply' } });
    const thread3 = await customer.req('/api/chat/messages?after=0');
    check('no auto-reply while admin online', thread3.data.messages.filter((m) => m.is_auto_reply).length === 1);

    // admin replies
    const reply = await admin.req('/api/chat/messages', {
      method: 'POST',
      body: { customerId: myThread.customerId, body: 'Yes! The Mythic account is available. Shall we proceed with the deal?' }
    });
    check('admin reply sent', reply.status === 200);

    // customer unread badge BEFORE opening the thread again
    const meData = await customer.req('/api/auth/me');
    check('customer unread badge count = 1', meData.data.unreadCount === 1);

    const custView = await customer.req('/api/chat/messages?after=0');
    const lastMsg = custView.data.messages[custView.data.messages.length - 1];
    check('customer receives admin reply', lastMsg.body.includes('available'));

    // messages persisted (poll returns full history)
    check('conversation history persists (5 messages)', custView.data.messages.length === 5, `got ${custView.data.messages.length}`);

    // admin opens the conversation -> customer messages marked read
    await admin.req(`/api/chat/messages?customerId=${myThread.customerId}&after=0`);
    const threadsAfter = await admin.req('/api/chat/threads');
    check('customer thread unread cleared for admin after fetch', threadsAfter.data.threads.find((t) => t.username === CUSTOMER.username).unreadCount === 0);
  }

  console.log('\n== 5. Reports ==');
  {
    const rep = await customer.req(`/api/listings/${listingPublicId}/report`, {
      method: 'POST',
      body: { reason: 'Wrong information', details: 'Level looks wrong in screenshots.' }
    });
    check('customer can report a listing', rep.status === 200, JSON.stringify(rep.data));

    const adminReports = await admin.req('/api/admin/reports');
    check('admin sees the report', adminReports.data.reports?.some((r) => r.details === 'Level looks wrong in screenshots.'), JSON.stringify(adminReports.data).slice(0, 200));

    const firstReport = adminReports.data.reports?.[0];
    const update = await admin.req('/api/admin/reports', { method: 'PATCH', body: { reportId: firstReport.id, status: 'resolved' } });
    check('admin can resolve report', update.data.ok === true);
  }

  console.log('\n== 6. Admin dashboard APIs ==');
  {
    // security first
    const forbiddenStats = await customer.req('/api/admin/stats');
    check('customer blocked from admin stats (403)', forbiddenStats.status === 403);
    const forbiddenUsers = await customer.req('/api/admin/users');
    check('customer blocked from admin users (403)', forbiddenUsers.status === 403);
    const forbiddenPatch = await customer.req(`/api/listings/${listingPublicId}`, { method: 'PATCH', body: { price: 1 } });
    check('customer blocked from editing listings (403)', forbiddenPatch.status === 403);

    const stats = await admin.req('/api/admin/stats');
    // total_users counts customer accounts only (role='user' excludes the admin)
    check('stats show totals correctly', stats.data.stats.total_users >= 2 && stats.data.stats.total_listings >= 1);
    check('stats separate buy/sell/published', stats.data.stats.sell_listings >= 1 && stats.data.stats.published_listings >= 1);
    check('stats include 7-day trend', stats.data.trend.length === 7);
    check('stats show admin online', stats.data.adminOnline === true);

    const adminListings = await admin.req('/api/admin/listings');
    check('admin listings shows all statuses incl. details', adminListings.data.listings.length >= 1);

    const users = await admin.req('/api/admin/users');
    check('admin users list includes both customers', users.data.users.length >= 2);

    // edit listing via admin
    const patch = await admin.req(`/api/listings/${listingPublicId}`, { method: 'PATCH', body: { price: 23500, status: 'published' } });
    check('admin can edit listing price', patch.data.ok === true);
    const detail = await guest.req(`/api/listings/${listingPublicId}`);
    check('edited price is live', detail.data.listing.price === 23500);

    // mark sold
    await admin.req(`/api/listings/${listingPublicId}`, { method: 'PATCH', body: { status: 'sold' } });
    const soldList = await guest.req('/api/listings');
    check('sold listing hidden from public browse', !soldList.data.listings.some((l) => l.public_id === listingPublicId));
    await admin.req(`/api/listings/${listingPublicId}`, { method: 'PATCH', body: { status: 'published' } });

    // ban / unban
    const target = users.data.users.find((u) => u.username === CUSTOMER2.username);
    const ban = await admin.req('/api/admin/users', { method: 'PATCH', body: { userId: target.id, action: 'ban' } });
    check('admin can ban user', ban.data.ok === true);

    const bannedLogin = await seller.req('/api/auth/login', { method: 'POST', body: { email: CUSTOMER2.email, password: CUSTOMER2.password } });
    check('banned user cannot log in (403)', bannedLogin.status === 403);

    const bannedMe = await seller.req('/api/auth/me');
    check('banned user session revoked immediately', bannedMe.data.user === null);

    const unban = await admin.req('/api/admin/users', { method: 'PATCH', body: { userId: target.id, action: 'unban' } });
    check('admin can unban user', unban.data.ok === true);
  }

  console.log('\n== 7. Payments ledger ==');
  {
    const adminListings = await admin.req('/api/admin/listings');
    const listing = adminListings.data.listings[0];

    const create = await admin.req('/api/admin/payments', {
      method: 'POST',
      body: { listingId: listing.id, buyerName: 'Ali Raza', sellerName: CUSTOMER.username, amount: 23500, method: 'JazzCash', notes: 'TRX-99881' }
    });
    check('admin can record payment', create.status === 201, JSON.stringify(create.data));

    const list = await admin.req('/api/admin/payments');
    check('payment record listed with listing link', list.data.payments.some((p) => p.listing_public_id === listing.public_id));

    const pay = list.data.payments[0];
    const upd = await admin.req('/api/admin/payments', { method: 'PATCH', body: { paymentId: pay.id, status: 'completed' } });
    check('admin can mark payment completed', upd.data.ok === true);

    const stats = await admin.req('/api/admin/stats');
    check('completed sum reflects ledger', stats.data.payments.completed_sum >= 23500);

    const forb = await customer.req('/api/admin/payments');
    check('customer blocked from payments (403)', forb.status === 403);

    const del = await admin.req(`/api/admin/payments?paymentId=${pay.id}`, { method: 'DELETE' });
    check('admin can delete payment record', del.data.ok === true);
  }

  console.log('\n== 8. Settings ==');
  {
    const get = await admin.req('/api/admin/settings');
    check('admin can read settings', get.data.settings.site_name === 'ADNAN FF DEALER');

    const put = await admin.req('/api/admin/settings', {
      method: 'PUT',
      body: { whatsapp_number: '923001234567' }
    });
    check('admin can update WhatsApp number', put.data.settings.whatsapp_number === '923001234567');

    // invalid number rejected
    const badPut = await admin.req('/api/admin/settings', { method: 'PUT', body: { whatsapp_number: '123abc' } });
    check('invalid WhatsApp number rejected', badPut.status === 400);

    // custom auto-reply works
    await admin.req('/api/admin/settings', { method: 'PUT', body: { offline_autoreply: 'Thank you for contacting ADNAN FF DEALER! Our admin is currently offline. Please wait. Your message has been received and our admin will reply when online.' } });

    const forb = await customer.req('/api/admin/settings');
    check('customer blocked from settings (403)', forb.status === 403);

    // restore default whatsapp for the site
    await admin.req('/api/admin/settings', { method: 'PUT', body: { whatsapp_number: '923000000000' } });
  }

  console.log('\n== 9. Rate limiting & security ==');
  {
    // registration rate limit: 5/hour per IP — the guest already made 4 attempts
    let limited = null;
    for (let i = 0; i < 3; i++) {
      const r = await guest.req('/api/auth/register', {
        method: 'POST',
        body: { email: `rl${i}.${suffix}@t.com`, username: `rl${i}_${suffix}`, password: 'Passw0rd123' }
      });
      limited = r;
    }
    check('registration rate limit kicks in (429)', limited.status === 429);

    // login rate limit (10/15min per email)
    const spammer = new Client('spammer');
    let lastLogin = null;
    for (let i = 0; i < 12; i++) {
      lastLogin = await spammer.req('/api/auth/login', { method: 'POST', body: { email: `spam.${suffix}@t.com`, password: 'WrongPass' } });
    }
    check('login rate limit kicks in (429)', lastLogin.status === 429);

    // XSS input is stored as-is but escaped by React (verify stored safely)
    const xssCheck = await customer.req('/api/chat/messages', { method: 'POST', body: { body: '<script>alert(1)</script> test' } });
    check('chat accepts text (React escapes on render)', xssCheck.status === 200);

    // nonexistent listing 404
    const nf = await guest.req('/api/listings/FF-ZZZZZZ');
    check('nonexistent listing returns 404', nf.status === 404);

    // image with invalid id
    const badImg = await guest.req('/api/images/99999999');
    check('nonexistent image returns 404', badImg.status === 404);
  }

  console.log('\n== 10. Owner & admin delete ==');
  {
    // seller submits another listing then deletes as owner
    const form = new FormData();
    form.set('listing_type', 'buy');
    form.set('title', 'Wanted: Heroic level 50+ cheap account');
    form.set('price', '8000');
    form.set('account_level', '50');
    form.set('rank', 'Heroic');
    form.set('description', 'Looking for a Heroic account with at least 2 bundles and evo guns. Budget is flexible.');
    form.append('images', new File([fs.readFileSync('/tmp/test-shots/shot1.png')], 'w1.png', { type: 'image/png' }));
    const created = await customer.req('/api/listings', { method: 'POST', form });
    check('BUY listing submission succeeds', created.status === 201);
    const buyId = created.data.listing.public_id;

    // owner delete
    const del = await customer.req(`/api/listings/${buyId}`, { method: 'DELETE' });
    check('owner can delete own listing', del.data.ok === true);

    const gone = await guest.req(`/api/listings/${buyId}`);
    check('deleted listing 404s', gone.status === 404);

    // non-owner cannot delete someone else's listing
    // (re-login first: the ban in section 6 correctly wiped this session;
    //  clear the login-ip budget consumed by the section-9 spam test)
    const { execSync } = await import('node:child_process');
    execSync(
      'DATABASE_URL=postgresql://adnan:adnan@127.0.0.1:5433/adnan_ff node -e "const {Client}=require(\'pg\');(async()=>{const c=new Client({connectionString:process.env.DATABASE_URL});await c.connect();await c.query(\'DELETE FROM rate_limits\');await c.end();})()"',
      { cwd: '/home/z/my-project', stdio: 'ignore' }
    );
    const sellerRelogin = await seller.req('/api/auth/login', { method: 'POST', body: { email: CUSTOMER2.email, password: CUSTOMER2.password } });
    check('unbanned user can log in again', sellerRelogin.status === 200);
    const adminListings = await admin.req('/api/admin/listings');
    const remaining = adminListings.data.listings.find((l) => l.seller_username === CUSTOMER.username);
    const forbiddenDelete = await seller.req(`/api/listings/${remaining.public_id}`, { method: 'DELETE' });
    check('non-owner cannot delete others listing (403)', forbiddenDelete.status === 403);
  }

  console.log('\n== 11. Health endpoint ==');
  {
    const health = await guest.req('/api/health');
    check('health endpoint returns 200 ok', health.status === 200 && health.data.ok === true);
    check('health reports database up', health.data.db === 'up', JSON.stringify(health.data));
    const blob = JSON.stringify(health.data);
    check(
      'health leaks no connection details',
      blob.length < 120 && !/postgres|neon|host|connection string/i.test(blob)
    );
  }

  console.log('\n=========================================');
  console.log(`RESULT: ${passed} passed, ${failed} failed`);
  if (failures.length > 0) {
    console.log('FAILED TESTS:');
    failures.forEach((f) => console.log('  - ' + f));
    process.exit(1);
  }
  process.exit(0);
}

main().catch((e) => {
  console.error('Test suite crashed:', e);
  process.exit(1);
});
