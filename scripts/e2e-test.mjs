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
  let customerThreadId; // set in section 4, reused by section 13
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
    // Message 0 is the automated SELL notification inserted when this
    // customer's listing was published in section 2 (receipt, already read);
    // then the customer message and the offline auto-reply.
    check('thread has sell notification + customer msg + offline auto-reply', thread1.data.messages.length === 3);
    check('auto-reply text matches required wording', thread1.data.messages[2].body === 'Thank you for contacting ADNAN FF DEALER! Our admin is currently offline. Please wait. Your message has been received and our admin will reply when online.');
    check('auto-reply flagged as admin + is_auto_reply', thread1.data.messages[2].sender_role === 'admin' && thread1.data.messages[2].is_auto_reply === true);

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
    customerThreadId = myThread.customerId;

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
    // 6 = sell notification + 2 customer msgs + auto-reply + customer msg + admin reply
    check('conversation history persists (6 messages)', custView.data.messages.length === 6, `got ${custView.data.messages.length}`);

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

  console.log('\n== 8b. Admin payment settings (JazzCash / EasyPaisa / holder) ==');
  {
    const pageHtmlBefore = await fetch(`${BASE}/listings/${listingPublicId}`).then((r) => r.text());
    check('payment numbers hidden on listing page while unset', !pageHtmlBefore.includes('03001234567') && !pageHtmlBefore.includes('03458765432'));

    const payPut = await admin.req('/api/admin/settings', {
      method: 'PUT',
      body: { jazzcash_number: '03001234567', easypaisa_number: '03458765432', account_holder_name: 'Adnan Khan' }
    });
    check(
      'admin can set JazzCash + EasyPaisa + holder name',
      payPut.status === 200 &&
        payPut.data.settings.jazzcash_number === '03001234567' &&
        payPut.data.settings.easypaisa_number === '03458765432' &&
        payPut.data.settings.account_holder_name === 'Adnan Khan',
      JSON.stringify(payPut.data)
    );

    const badJazz = await admin.req('/api/admin/settings', { method: 'PUT', body: { jazzcash_number: 'abc123' } });
    check('invalid JazzCash number rejected (400)', badJazz.status === 400);
    const badEP = await admin.req('/api/admin/settings', { method: 'PUT', body: { easypaisa_number: '+92 300 1234567' } });
    check('EasyPaisa number with +/spaces rejected (400)', badEP.status === 400);
    const forbSettings = await customer.req('/api/admin/settings', { method: 'PUT', body: { jazzcash_number: '03000000000' } });
    check('customer cannot modify payment settings (403)', forbSettings.status === 403);

    // Updated numbers appear automatically on public pages (guest view)
    const listingHtml = await fetch(`${BASE}/listings/${listingPublicId}`).then((r) => r.text());
    check('JazzCash number visible on listing page', listingHtml.includes('03001234567'));
    check('EasyPaisa number visible on listing page', listingHtml.includes('03458765432'));
    check('account holder name visible on listing page', listingHtml.includes('Adnan Khan'));

    const homeHtml = await fetch(`${BASE}/`).then((r) => r.text());
    check('payment numbers visible in footer on home page', homeHtml.includes('03001234567') && homeHtml.includes('03458765432'));

    // chat page (customer signed in) shows the payment strip
    const chatRes = await fetch(`${BASE}/chat`, { headers: { cookie: customer.cookie } });
    const chatText = await chatRes.text();
    check(
      'signed-in customer sees payment strip in live chat',
      chatRes.status === 200 && chatText.includes('03001234567') && chatText.includes('03458765432'),
      `status=${chatRes.status}`
    );

    // clearing hides the sections again
    const clearPut = await admin.req('/api/admin/settings', {
      method: 'PUT',
      body: { jazzcash_number: '', easypaisa_number: '', account_holder_name: '' }
    });
    check('admin can clear payment numbers', clearPut.status === 200 && clearPut.data.settings.jazzcash_number === '');
    const listingHtmlCleared = await fetch(`${BASE}/listings/${listingPublicId}`).then((r) => r.text());
    check('payment numbers hidden again after clearing', !listingHtmlCleared.includes('03001234567'));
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

  console.log('\n== 12. Payment screenshots in chat (secure upload + verification) ==');
  {
    const shot1 = fs.readFileSync('/tmp/test-shots/shot1.png');

    // unauthenticated upload blocked
    const unauthForm = new FormData();
    unauthForm.append('image', new File([shot1], 'proof.png', { type: 'image/png' }));
    const unauthUpload = await guest.req('/api/chat/messages', { method: 'POST', form: unauthForm });
    check('payment upload requires login (401)', unauthUpload.status === 401);

    // fake image rejected by magic bytes
    const fakeForm = new FormData();
    fakeForm.append('image', new File([Buffer.from('not-an-image-payload'.repeat(200))], 'fake.png', { type: 'image/png' }));
    const fake = await customer.req('/api/chat/messages', { method: 'POST', form: fakeForm });
    check('fake screenshot rejected by magic-byte check', fake.status === 400 && /JPG|PNG|WebP/i.test(fake.data.error));

    // corrupted/tiny file rejected
    const tinyForm = new FormData();
    tinyForm.append('image', new File([Buffer.alloc(500, 1)], 'tiny.png', { type: 'image/png' }));
    const tiny = await customer.req('/api/chat/messages', { method: 'POST', form: tinyForm });
    check('tiny/corrupted screenshot rejected', tiny.status === 400);

    // oversized rejected (413)
    const bigForm = new FormData();
    bigForm.append('image', new File([Buffer.alloc(5 * 1024 * 1024 + 1024, 7)], 'big.png', { type: 'image/png' }));
    const big = await customer.req('/api/chat/messages', { method: 'POST', form: bigForm });
    check('oversized screenshot rejected (413)', big.status === 413, JSON.stringify(big.data));

    // unknown listing reference rejected
    const badRefForm = new FormData();
    badRefForm.append('image', new File([shot1], 'proof.png', { type: 'image/png' }));
    badRefForm.append('listingRef', 'FF-NOPE99');
    const badRef = await customer.req('/api/chat/messages', { method: 'POST', form: badRefForm });
    check('unknown listing reference rejected (400)', badRef.status === 400);

    // admins do not upload payment screenshots
    const adminForm = new FormData();
    adminForm.append('image', new File([shot1], 'proof.png', { type: 'image/png' }));
    const adminUpload = await admin.req('/api/chat/messages', { method: 'POST', form: adminForm });
    check('admin upload attempts rejected (403)', adminUpload.status === 403);

    // valid upload with caption + real listing reference
    const payForm = new FormData();
    payForm.append('image', new File([shot1], 'jazzcash-proof.png', { type: 'image/png' }));
    payForm.append('body', 'Paid via JazzCash, transaction receipt attached');
    payForm.append('listingRef', listingPublicId ?? '');
    const pay = await customer.req('/api/chat/messages', { method: 'POST', form: payForm });
    check('customer payment screenshot upload succeeds', pay.status === 200 && pay.data.attachmentId > 0, JSON.stringify(pay.data));
    check('upload does NOT auto-verify (pending state)', pay.data.paymentStatus === 'pending');
    const attId = pay.data.attachmentId;

    // admin unread payment badge (before the admin reads the thread)
    const adminMe = await admin.req('/api/auth/me');
    check('admin badge shows unread payment screenshots', adminMe.data.unreadPayments >= 1, JSON.stringify({ p: adminMe.data.unreadPayments }));

    // admin inbox thread flags the payment
    const threads = await admin.req('/api/chat/threads');
    const custThread = threads.data.threads.find((t) => t.username === CUSTOMER.username);
    check(
      'admin inbox shows payment screenshot flag',
      custThread && custThread.unreadPayments >= 1 && /\[Screenshot\]/.test(custThread.lastMessage.body),
      JSON.stringify(custThread?.lastMessage)
    );

    // private byte delivery: owner yes, others no
    const ownFetch = await customer.req(`/api/chat/attachments/${attId}`);
    check('customer can fetch own screenshot (image bytes)', ownFetch.status === 200 && ownFetch.res.headers.get('content-type') === 'image/png');
    check('private attachments are never cacheable (no-store)', /no-store/.test(ownFetch.res.headers.get('cache-control') ?? ''));

    const otherFetch = await seller.req(`/api/chat/attachments/${attId}`);
    check('other customers denied access (403)', otherFetch.status === 403);

    const guestFetch = await guest.req(`/api/chat/attachments/${attId}`);
    check('unauthenticated image access denied (401)', guestFetch.status === 401);

    // admin opens it; bytes are intact
    const adminFetch = await admin.req(`/api/chat/attachments/${attId}`);
    const fetched = Buffer.from(adminFetch.data);
    check('admin can open the screenshot; bytes intact', adminFetch.status === 200 && fetched.equals(shot1));

    // metadata visible inside the conversation
    const conv = await admin.req(`/api/chat/messages?customerId=${custThread.customerId}`);
    const payMsg = conv.data.messages.find((m) => m.attachment_id === attId);
    check(
      'admin conversation shows screenshot metadata',
      payMsg && payMsg.payment_status === 'pending' && payMsg.listing_public_id === listingPublicId && payMsg.attachment_size === shot1.length,
      JSON.stringify(payMsg)
    );

    // rejection requires a reason
    const noReason = await admin.req(`/api/chat/attachments/${attId}/verify`, { method: 'POST', body: { status: 'rejected' } });
    check('rejection without reason rejected (400)', noReason.status === 400);

    // admin rejects with reason
    const reject = await admin.req(`/api/chat/attachments/${attId}/verify`, {
      method: 'POST',
      body: { status: 'rejected', reason: 'Receipt does not show the transaction amount' }
    });
    check('admin rejects payment with reason', reject.status === 200 && reject.data.paymentStatus === 'rejected', JSON.stringify(reject.data));

    // duplicate decision prevented
    const dupDecide = await admin.req(`/api/chat/attachments/${attId}/verify`, { method: 'POST', body: { status: 'verified' } });
    check('duplicate verification prevented (409)', dupDecide.status === 409);

    // customer sees rejection status + reason
    const custConv = await customer.req('/api/chat/messages?after=0');
    const custPayMsg = custConv.data.messages.find((m) => m.attachment_id === attId);
    check(
      'customer sees rejection status and reason',
      custPayMsg?.payment_status === 'rejected' && /transaction amount/.test(custPayMsg?.payment_reason ?? ''),
      JSON.stringify(custPayMsg?.payment_status)
    );

    // verified flow for the second customer
    const payForm2 = new FormData();
    payForm2.append('image', new File([shot1], 'easypaisa-proof.png', { type: 'image/png' }));
    payForm2.append('body', 'Easypaisa receipt for the listed account');
    const pay2 = await seller.req('/api/chat/messages', { method: 'POST', form: payForm2 });
    check('second customer upload succeeds', pay2.status === 200 && pay2.data.attachmentId > 0, JSON.stringify(pay2.data));
    const attId2 = pay2.data.attachmentId;

    const verify = await admin.req(`/api/chat/attachments/${attId2}/verify`, { method: 'POST', body: { status: 'verified' } });
    check('admin verifies payment', verify.status === 200 && verify.data.paymentStatus === 'verified', JSON.stringify(verify.data));

    const dupVerify2 = await admin.req(`/api/chat/attachments/${attId2}/verify`, {
      method: 'POST',
      body: { status: 'rejected', reason: 'x' }
    });
    check('verified payment cannot be re-decided (409)', dupVerify2.status === 409);

    const sellerConv = await seller.req('/api/chat/messages?after=0');
    const sellerPayMsg = sellerConv.data.messages.find((m) => m.attachment_id === attId2);
    check('customer sees verified status', sellerPayMsg?.payment_status === 'verified', JSON.stringify(sellerPayMsg?.payment_status));

    // audit counters reflect both outcomes
    const stats = await admin.req('/api/admin/stats');
    const pv = stats.data.paymentVerifications;
    check('verification counters track outcomes', pv && pv.total >= 2 && pv.rejected >= 1 && pv.verified >= 1, JSON.stringify(pv));
  }

  console.log('\n== 13. Automated buy/sell chat notifications ==');
  {
    // resolve the seller's thread id (the second customer's chat thread)
    const threadsPre = await admin.req('/api/chat/threads');
    const sellerThreadRowPre = threadsPre.data.threads.find((t) => t.username === CUSTOMER2.username);
    const sellerThreadId = sellerThreadRowPre?.customerId;
    check('seller thread exists for notification tests', Boolean(sellerThreadId));
    if (!sellerThreadId) throw new Error('seller thread missing — cannot run section 13');

    // ---- A. SELL notification (from the section-2 publish) ----
    const adminCustThread = await admin.req(`/api/chat/messages?customerId=${customerThreadId}&after=0`);
    const sellNotif = adminCustThread.data.messages.find((m) => m.kind === 'sell_request');
    check('sell notification stored in existing messages table', sellNotif !== undefined);
    check('sell notification body matches required format', Boolean(
      sellNotif &&
        sellNotif.body.startsWith('NEW ID SELL REQUEST!') &&
        sellNotif.body.includes('A customer wants to sell a Free Fire ID.') &&
        sellNotif.body.includes(`Customer Name: ${CUSTOMER.username}`) &&
        sellNotif.body.includes(`Customer ID: ${customerThreadId}`) &&
        sellNotif.body.includes(`Listing ID: ${listingPublicId}`) &&
        sellNotif.body.includes('Status: Published') &&
        sellNotif.body.includes("Please check the customer's conversation.")
    ), JSON.stringify(sellNotif?.body));
    check('sell notification is an admin-role system message, not auto-reply', Boolean(
      sellNotif && sellNotif.sender_role === 'admin' && sellNotif.is_auto_reply === false
    ));
    check('sell notification is a receipt (already read, no badge churn)', Boolean(
      sellNotif && sellNotif.read_at !== null
    ));

    const custThreadView = await customer.req('/api/chat/messages?after=0');
    check('customer sees the sell notification in own thread', custThreadView.data.messages.some((m) => m.kind === 'sell_request'));

    // ---- B. buy-request security gates ----
    const guestBuy = await guest.req(`/api/listings/${listingPublicId}/buy-request`, { method: 'POST' });
    check('buy request requires login (401)', guestBuy.status === 401);

    const adminBuy = await admin.req(`/api/listings/${listingPublicId}/buy-request`, { method: 'POST' });
    check('admin cannot initiate buy request (403)', adminBuy.status === 403);

    const ownerBuy = await customer.req(`/api/listings/${listingPublicId}/buy-request`, { method: 'POST' });
    check('owner cannot buy own listing (400)', ownerBuy.status === 400);

    const ghostBuy = await customer.req('/api/listings/FF-ZZZZZZ/buy-request', { method: 'POST' });
    check('buy request on nonexistent listing (404)', ghostBuy.status === 404);

    // ---- C. wanted (type=buy) listings never trigger notifications ----
    const wantedForm = new FormData();
    wantedForm.set('listing_type', 'buy');
    wantedForm.set('title', 'Wanted: Level 40+ bulk diamonds account');
    wantedForm.set('price', '5000');
    wantedForm.set('account_level', '40');
    wantedForm.set('rank', 'Gold');
    wantedForm.set('description', 'Looking for a cheap account with at least one bundle, budget is flexible.');
    wantedForm.append('images', new File([fs.readFileSync('/tmp/test-shots/shot1.png')], 'w.png', { type: 'image/png' }));
    const wanted = await seller.req('/api/listings', { method: 'POST', form: wantedForm });
    check('seller publishes a wanted (buy-type) listing', wanted.status === 201);
    const wantedId = wanted.data.listing.public_id;

    const sellerThreadAfterWanted = await admin.req(`/api/chat/messages?customerId=${sellerThreadId}&after=0`);
    check('wanted listing publish sends NO sell notification', !sellerThreadAfterWanted.data.messages.some((m) => m.kind === 'sell_request'));

    const buyWanted = await customer.req(`/api/listings/${wantedId}/buy-request`, { method: 'POST' });
    check('buy request rejected on wanted (buy-type) listing (400)', buyWanted.status === 400);
    await seller.req(`/api/listings/${wantedId}`, { method: 'DELETE' });

    // ---- D. sold listings cannot be bought ----
    await admin.req(`/api/listings/${listingPublicId}`, { method: 'PATCH', body: { status: 'sold' } });
    const buySold = await seller.req(`/api/listings/${listingPublicId}/buy-request`, { method: 'POST' });
    check('buy request rejected on sold listing (400)', buySold.status === 400);
    await admin.req(`/api/listings/${listingPublicId}`, { method: 'PATCH', body: { status: 'published' } });

    // ---- E. happy path: seller initiates the Buy ID process ----
    const buy = await seller.req(`/api/listings/${listingPublicId}/buy-request`, { method: 'POST' });
    check('customer buy request succeeds', buy.status === 200 && buy.data.ok === true && buy.data.duplicate === false, JSON.stringify(buy.data));

    const sellerThread = await admin.req(`/api/chat/messages?customerId=${sellerThreadId}&after=0`);
    const buyNotif = sellerThread.data.messages.find((m) => m.kind === 'buy_request');
    check('buy notification delivered to the correct admin conversation', buyNotif !== undefined);
    check('buy notification body matches required format', Boolean(
      buyNotif &&
        buyNotif.body.startsWith('NEW ID BUY REQUEST!') &&
        buyNotif.body.includes('A customer wants to purchase a Free Fire ID.') &&
        buyNotif.body.includes(`Customer Name: ${CUSTOMER2.username}`) &&
        buyNotif.body.includes(`Customer ID: ${sellerThreadId}`) &&
        buyNotif.body.includes(`Listing ID: ${listingPublicId}`) &&
        buyNotif.body.includes('Listing Details: Mythic Level 62 Full Access Account') &&
        buyNotif.body.includes('Please contact this customer.')
    ), JSON.stringify(buyNotif?.body));

    // ---- F. duplicate prevention ----
    const buyAgain = await seller.req(`/api/listings/${listingPublicId}/buy-request`, { method: 'POST' });
    check('repeated buy click is idempotent (duplicate flag)', buyAgain.status === 200 && buyAgain.data.ok === true && buyAgain.data.duplicate === true);
    const sellerThreadAfterDup = await admin.req(`/api/chat/messages?customerId=${sellerThreadId}&after=0`);
    check('duplicate buy notification NOT inserted', sellerThreadAfterDup.data.messages.filter((m) => m.kind === 'buy_request').length === 1);

    // ---- G. admin inbox preview + customer badge semantics ----
    const threads13 = await admin.req('/api/chat/threads');
    const sellerThreadRow = threads13.data.threads.find((t) => t.username === CUSTOMER2.username);
    check('admin inbox preview labels the buy notification', Boolean(
      sellerThreadRow && sellerThreadRow.lastMessage.body.startsWith('[Buy Request] NEW ID BUY REQUEST!')
    ), JSON.stringify(sellerThreadRow?.lastMessage));
    check('notifications do not inflate admin unread counters', sellerThreadRow?.unreadCount === 0, `got ${sellerThreadRow?.unreadCount}`);

    const sellerMe = await seller.req('/api/auth/me');
    check('receipt notification does not inflate customer badge', sellerMe.data.unreadCount === 0, `got ${sellerMe.data.unreadCount}`);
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
