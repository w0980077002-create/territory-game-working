import {test} from 'node:test';
import assert from 'node:assert/strict';
import {handleWebhook, webhookSecret} from '../supabase/functions/_shared/stars';

test('signed Stars webhook verifies XTR and routes checkout and confirmed ship refunds', async t => {
  const secret = 'isolated-test-session';
  const calls: {name: string; value: unknown}[] = [];
  const rpc = async (name: string, value: unknown) => {
    calls.push({name, value});
    return {ok: true, data: true};
  };
  t.mock.method(globalThis, 'fetch', async () => Response.json({ok: true}));
  const order = '00000000-0000-4000-8000-000000000007';
  const request = async (body: unknown, authenticated = true) => handleWebhook(
    new Request('https://example.test/stars-webhook', {method: 'POST',
      headers: {'x-telegram-bot-api-secret-token': authenticated ? await webhookSecret(secret) : 'invalid'},
      body: JSON.stringify(body)}), secret, 'no-live-token', rpc);
  const pre_checkout_query = {id: 'provider-query', from: {id: 51002}, currency: 'XTR', total_amount: 250, invoice_payload: order};
  assert.equal((await request({pre_checkout_query}, false)).status, 401);
  assert.equal(calls.length, 0);
  await request({pre_checkout_query: {...pre_checkout_query, currency: 'USD'}});
  assert.equal(calls.length, 0);
  await request({pre_checkout_query});
  assert.deepEqual(calls.pop(), {name: 'vvr_shipyard_precheck',
    value: {p_order: order, p_telegram: '51002', p_stars: 250, p_query: 'provider-query'}});
  const payment = {invoice_payload: order, currency: 'XTR', total_amount: 250, telegram_payment_charge_id: 'test-charge'};
  await request({message: {from: {id: 51002}, successful_payment: {...payment, currency: 'USD'}}});
  assert.equal(calls.length, 0);
  await request({message: {from: {id: 51002}, successful_payment: payment}});
  assert.equal(calls.pop()?.name, 'vvr_stars_paid');
  await request({message: {from: {id: 9000}, chat: {id: 51002, type: 'private'}, refunded_payment: payment}});
  assert.deepEqual(calls.pop(), {name: 'vvr_shipyard_refunded',
    value: {p_order: order, p_telegram: '51002', p_stars: 250, p_charge: 'test-charge'}});
});

test('a refund receipt for a gem order closes the refund left pending by a lost Telegram answer', async t => {
  const secret = 'isolated-test-session';
  const calls: string[] = [];
  const rpc = async (name: string) => {calls.push(name); return {ok: true, data: name === 'vvr_stars_refunded'};};
  t.mock.method(globalThis, 'fetch', async () => Response.json({ok: true}));
  const refunded_payment = {invoice_payload: '00000000-0000-4000-8000-000000000008', currency: 'XTR', total_amount: 50,
    telegram_payment_charge_id: 'gem-charge'};
  const response = await handleWebhook(new Request('https://example.test/stars-webhook', {method: 'POST',
    headers: {'x-telegram-bot-api-secret-token': await webhookSecret(secret)},
    body: JSON.stringify({message: {from: {id: 9000}, chat: {id: 51004, type: 'private'}, refunded_payment}})}),
    secret, 'no-live-token', rpc);
  assert.equal(response.status, 200);
  assert.deepEqual(calls, ['vvr_shipyard_refunded', 'vvr_stars_refunded']);
});

test('owner refund: a lost Telegram answer keeps the order refunding; a retry settles it', async t => {
  const {handleStarsAction} = await import('../supabase/functions/_shared/stars');
  const order = '00000000-0000-4000-8000-000000000009';
  const run = async (answer: () => Promise<Response>, state: {status: string; current?: string}) => {
    const calls: {name: string; value: Record<string, unknown>}[] = [];
    const rpc = async (name: string, value: unknown) => {
      calls.push({name, value: value as Record<string, unknown>});
      if (name === 'vvr_shipyard_refund_begin') return {ok: true, data: {...state, telegram: '51004', charge: 'gem-charge', ship: false}};
      if (name === 'vvr_admin_status') return {ok: true, data: {role: 'owner'}};
      if (name === 'vvr_stars_refund_retry') return {ok: true, data: {status: 'ok', telegram: '51004', charge: 'gem-charge', ship: false}};
      return {ok: true, data: {status: 'done'}};
    };
    t.mock.method(globalThis, 'fetch', answer);
    const response = await handleStarsAction('admin_stars_refund', {order}, 'owner', 'no-live-token', 'session', 'project', rpc,
      (status, body) => Response.json(body, {status}), () => 500);
    t.mock.restoreAll();
    return {body: await response.json(), calls};
  };
  const lost = await run(async () => {throw new Error('timeout');}, {status: 'ok'});
  assert.deepEqual(lost.body, {status: 'refund_pending'});
  assert.ok(!lost.calls.some(c => c.name === 'vvr_stars_refund_finish'), 'a lost answer never restores the gems');
  const retried = await run(async () => Response.json({ok: false, description: 'Bad Request: CHARGE_ALREADY_REFUNDED'}),
    {status: 'not_paid', current: 'refunding'});
  assert.deepEqual(retried.calls.map(c => c.name), ['vvr_admin_status', 'vvr_shipyard_refund_begin', 'vvr_stars_refund_retry', 'vvr_stars_refund_finish']);
  assert.equal(retried.calls.at(-1)!.value.p_ok, true);
  const busy = await run(async () => Response.json({ok: false, error_code: 429, description: 'Too Many Requests: retry after 5'}),
    {status: 'not_paid', current: 'refunding'});
  assert.deepEqual(busy.body, {status: 'refund_pending'});
  assert.ok(!busy.calls.some(c => c.name === 'vvr_stars_refund_finish'),
    'a busy Telegram is no refusal: a parallel retry may already have returned the Stars');
  const down = await run(async () => new Response('<html>Bad Gateway</html>', {status: 502}), {status: 'ok'});
  assert.deepEqual(down.body, {status: 'refund_pending'});
  const refused = await run(async () => Response.json({ok: false, error_code: 400, description: 'Bad Request: CHARGE_NOT_FOUND'}), {status: 'ok'});
  assert.equal(refused.calls.at(-1)!.value.p_ok, false, 'only Telegram’s own refusal restores the purchase');
});
