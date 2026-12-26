/**
 * Razorpay's refund routes, in this process. `install()` puts it in place of
 * `fetch`, so nothing here can reach the real one: any other host is refused.
 *
 * On purpose it does **not** honour the idempotency key or the receipt, which
 * the real one does: money that went twice then shows as two refunds, and our
 * own checks have to hold alone.
 */
const HOST = 'https://api.razorpay.com/v1';
const reply = (status, body) => new Response(JSON.stringify(body), { status });
const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });

export function fakeRazorpay() {
  const refunds = [];
  const posts = [];
  const asked = [];
  /** Payment id -> what its next requests do; afterwards they go well. */
  const plans = new Map();
  /** Payment id -> how many of the next lookups break. */
  const blind = new Map();
  let slow = 0;
  let made = 0;

  /**
   * `ok`, `pending`, `lost` (made, but the answer never came), `dead` (never
   * arrived), `502`, or a text: refused with it.
   */
  function answer(paymentId, body, headers) {
    posts.push({ paymentId, body, key: headers['X-Refund-Idempotency'] });
    const plan = plans.get(paymentId)?.shift() ?? 'ok';
    if (plan === 'dead') throw new TypeError('fetch failed');
    if (plan === '502') return new Response('<html>Bad gateway</html>', { status: 502 });
    if (!['ok', 'pending', 'lost'].includes(plan)) {
      return reply(400, { error: { code: 'BAD_REQUEST_ERROR', description: plan } });
    }
    made += 1;
    const refund = {
      id: `rfnd_fake_${Date.now()}_${made}`, entity: 'refund', payment_id: paymentId,
      amount: body.amount, notes: body.notes, receipt: body.receipt,
      status: plan === 'pending' ? 'pending' : 'processed',
    };
    refunds.push(refund);
    if (plan === 'lost') throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    return reply(200, refund);
  }

  function list(paymentId) {
    asked.push(paymentId);
    const broken = blind.get(paymentId) ?? 0;
    if (broken > 0) {
      blind.set(paymentId, broken - 1);
      throw new TypeError('fetch failed');
    }
    const items = refunds.filter((r) => r.payment_id === paymentId);
    return reply(200, { entity: 'collection', count: items.length, items });
  }

  function install() {
    const real = globalThis.fetch;
    globalThis.fetch = async (url, init = {}) => {
      const text = url instanceof Request ? url.url : `${url}`;
      if (/^http:\/\/(localhost|127\.0\.0\.1):/.test(text)) return real(url, init);
      if (!text.startsWith(HOST)) throw new Error(`The smoke must not call ${text}`);
      if (slow) await pause(slow);
      const path = text.slice(HOST.length);
      const post = /^\/payments\/([^/]+)\/refund$/.exec(path);
      if (post && init.method === 'POST') return answer(post[1], JSON.parse(init.body), init.headers);
      const get = /^\/payments\/([^/]+)\/refunds\?count=100&skip=0$/.exec(path);
      if (get && init.method === 'GET') return list(get[1]);
      return reply(404, { message: 'no Route matched with those values' });
    };
    return () => { globalThis.fetch = real; };
  }

  /** What becomes of a payment's `pending` refunds: `processed` or `failed`. */
  function finish(paymentId, status) {
    for (const refund of refunds.filter((r) => r.payment_id === paymentId && r.status === 'pending')) refund.status = status;
  }

  return {
    install, finish,
    plan: (paymentId, ...next) => plans.set(paymentId, next),
    blind: (paymentId, times) => blind.set(paymentId, times),
    slow: (ms) => { slow = ms; },
    /** Paise given back for a payment. */
    given: (paymentId) => refunds.filter((r) => r.payment_id === paymentId).map((r) => r.amount),
    posts: (paymentId) => posts.filter((p) => p.paymentId === paymentId),
    lookups: (paymentId) => asked.filter((id) => id === paymentId).length,
  };
}
