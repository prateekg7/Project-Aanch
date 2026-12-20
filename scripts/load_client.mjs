// Called by load_check.py after verifying the disposable stack in CloudFormation.
import {request} from '../frontend/src/services/request.ts'

const [api, cityCount] = process.argv.slice(2)
if (!/^https:\/\/[a-z0-9]+\.execute-api\.ap-south-1\.amazonaws\.com$/.test(api)) {
  throw new Error('Run through scripts.load_check with a disposable stack')
}

const fetchOriginal = globalThis.fetch
let attempts
globalThis.fetch = async (...args) => {
  const response = await fetchOriginal(...args)
  attempts[response.status] = (attempts[response.status] ?? 0) + 1
  return response
}

async function wave(users, pin = false) {
  attempts = {}
  const values = await Promise.all(Array.from({length: users}, async (_, i) => {
    const start = performance.now()
    const path = pin ? '/citizen/pin' : (i % 4 ? '/areas' : '/areas?view=surge')
    const headers = pin ? {'x-area-id': 'delhi', 'Content-Type': 'application/json'} : {}
    const body = pin ? {lat: 28.55 + i * 0.006, lng: 77.15, est_people: 1} : undefined
    let ok = false
    try {
      const response = await request(api, path, headers, body)
      const data = await response.json()
      ok = response.ok && (pin ? !!data.ticket : (data.areas ?? data.cities)?.length === Number(cityCount))
    } catch (error) {
      console.warn('Request failed', error.name)
    }
    return {ok, ms: Math.round(performance.now() - start)}
  }))
  const times = values.map(v => v.ms).sort((a, b) => a - b)
  const passed = values.filter(v => v.ok).length
  console.log(pin ? 'reports' : 'reads', users, 'ok', passed, 'attempts', attempts,
    'p50/p95/max ms', times[users / 2 - 1], times[users * .95 - 1], times.at(-1))
  if (passed !== users) process.exitCode = 1
}

await wave(20)
await new Promise(resolve => setTimeout(resolve, 3500))
await wave(100)
await new Promise(resolve => setTimeout(resolve, 3500))
await wave(20, true)
