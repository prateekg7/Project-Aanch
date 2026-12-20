import {test} from 'node:test'
import assert from 'node:assert/strict'
import {request} from '../frontend/src/services/request.ts'

function simulate(t, statuses) {
  const calls = []
  t.mock.method(globalThis, 'setTimeout', fn => queueMicrotask(fn))
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    calls.push(options)
    return new Response('{}', {status:statuses.shift() ?? 503})
  })
  return calls
}

test('temporary read failures recover within the same timeout', async t => {
  const calls = simulate(t,[503,429,200])
  assert.equal((await request('', '/areas', {})).status,200)
  assert.equal(calls.length,3)
  assert.equal(calls[0].signal,calls[2].signal)
})

test('a retried anonymous report keeps one ticket key', async t => {
  const calls = simulate(t,[503,200])
  const response = await request('', '/citizen/pin', {}, {est_people:1})
  assert.equal(response.status,200)
  assert.ok(JSON.parse(calls[0].body).request_id)
  assert.equal(calls[0].body,calls[1].body)
})

test('do not repeat other mutations or rejected requests', async t => {
  const calls = simulate(t,[503,503,503,403])
  for(const path of ['/runner/claim','/handoff','/citizen/reports']) {
    assert.equal((await request('', path, {}, {})).status,503)
  }
  assert.equal((await request('', '/areas', {})).status,403)
  assert.equal(calls.length,4)
})

test('a persistent outage stops after five attempts', async t => {
  const calls = simulate(t,[])
  assert.equal((await request('', '/areas', {})).status,503)
  assert.equal(calls.length,5)
})
