// Explicit developer check against a fresh loopback debug host. No model or user account.
// --public adds bounded anonymous Wikimedia reads and ephemeral workspace-only changes.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { isAbsolute, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const [zip, mode] = process.argv.slice(2)
const { AIDES_COMPONENT_CLI: cli, AIDES_DEBUG_SERVER: server } = process.env
assert(zip && isAbsolute(server) && isAbsolute(cli))
assert(mode === undefined || mode === '--public')
const { manageRequest, planWidgetPlacement, checkWidgetPlacement } = await import(new URL('./lib/isolated.mts', pathToFileURL(cli)))
const check = (...args) => JSON.parse(execFileSync(process.execPath, [cli, ...args]))
assert.equal(check('verify', zip, zip + '.sha256').ok, true)
const { manifest, hostRequirements } = check('inspect', zip)
assert.equal(manifest.id, 'encyclopedia')
assert.deepEqual(hostRequirements, { service: 1, ecosystemServices: 2, serviceGroups: 1, widgetPresentation: 1 })
const listener = createServer().listen(0, '127.0.0.1')
await once(listener, 'listening')
const port = listener.address().port
listener.close()
await once(listener, 'close')
const home = realpathSync(mkdtempSync(join(tmpdir(), 'encyclopedia-local-')))
const data = join(home, 'workspace')
const env = {
  PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: home, TMPDIR: home,
  AIDES_DATA_DIR: data, AIDES_TEST_COMPONENT_ROOT: data, AIDES_MODEL_CACHE_DIR: join(home, 'models'),
  AIDES_HOST: '127.0.0.1', AIDES_PORT: String(port)
}
const child = spawn(server, ['serve'], { cwd: home, env, stdio: 'ignore' })
const stopped = once(child, 'exit').catch(() => {})
let token
const id = () => randomUUID().toUpperCase()
const call = async (route, body, expectedDenial) => {
  const reply = await fetch('http://127.0.0.1:' + port + '/api/v1/' + route, {
    redirect: 'error', signal: AbortSignal.timeout(45000), method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined
  })
  if (expectedDenial === 403) {
    await reply.body?.cancel()
    assert.equal(reply.status, 403, 'A hidden widget must deny ' + body.action)
    return
  }
  assert.ok(reply.ok, [route, body?.action, body?.operation, reply.status].join(' '))
  return reply.json()
}

try {
  for (let i = 0; ; i++) {
    assert(i < 100 && child.pid && child.exitCode === null && child.signalCode === null)
    if (await call('health').then(v => v.status === 'ok', () => false)) break
    await delay(100)
  }
  const code = execFileSync(server, ['invite'], { env, cwd: home, encoding: 'utf8' }).trim()
  token = (await call('pair', { name: 'Reading test', code })).token
  assert(token)
  const area = id()
  await call('areas', { name: 'Synthetic reading area', icon: 'book', id: area })
  const api = (action, fields) => call('components/manage', manageRequest(action, fields, hostRequirements))
  const catalog = () => api('catalog', { area, localeCapability: 3 })
  const change = async (action, fields) => api(action, { revision: (await catalog()).revision, ...fields })
  const initial = await catalog()
  assert.equal(initial.installations.length, 0)
  for (const [key, value] of Object.entries(hostRequirements)) assert.equal(initial.hostCapabilities[key], value)
  const { installation, generation } = await change('install', { zip: readFileSync(zip).toString('base64') })
  const [installed] = (await catalog()).installations
  assert.equal(installed.id, installation)
  assert.equal(installed.generation, generation)
  assert.deepEqual(installed.hostRequirements, hostRequirements)
  const membership = { area, installation, generation, workspaceID: initial.workspaceID }
  await change('join', membership)

  for (const entry of ['wikipedia', 'wikidata']) {
    const wiki = entry === 'wikipedia'
    const search = wiki ? 'search' : 'searchentities'
    const detail = wiki ? 'article' : 'getentity'
    const bind = async (kind, extra) => {
      const before = await catalog()
      await api('bind', { revision: before.revision, binding: { area, installation, kind, entry, enabled: true, ...extra } })
      const snapshot = await catalog()
      const created = snapshot.bindings.filter(b => b.area === area && b.installation === installation &&
        b.kind === kind && b.entry === entry && !before.bindings.some(old => old.id === b.id))
      assert.equal(created.length, 1)
      return { row: created[0], snapshot }
    }
    const { dataset } = await change('createDataset', { area, installation, entry, name: entry })
    const { row: grant } = await bind('connector', {
      slots: { [entry]: { dataset, permissions: ['read', 'manage'] } },
      operations: mode ? ['saved', search, detail, 'save', 'remove'] : ['saved', detail],
      dataPurposes: mode ? ['display', 'storage'] : ['display']
    })
    const pages = {}
    for (const kind of ['view', 'widget']) {
      const { row: surface, snapshot } = await bind(kind, { connector: grant.id })
      assert.equal(surface.connector, grant.id)
      const scope = { area, binding: surface.id, version: surface.version, presentationVersion: 4 }
      if (kind === 'widget') {
        const request = planWidgetPlacement(snapshot, surface, id())
        if (request) {
          await call('components/manage', manageRequest('page', scope, hostRequirements), 403)
          const receipt = await api('widgetLayout', request)
          checkWidgetPlacement(await catalog(), request, receipt)
          console.log(entry, 'hidden widget denied, placement and dashboard verified')
        }
      }
      const { page } = await api('page', scope)
      const definition = new URL('../component/' + kind + 's/' + entry + '.json', import.meta.url)
      const { widgetPresentation, ...livePage } = JSON.parse(readFileSync(definition))
      assert.deepEqual(page, livePage)
      if (kind === 'widget') {
        assert.deepEqual(installed.widgetTemplates[entry], { size: livePage.size, widgetPresentation })
      }
      pages[kind] = scope
    }
    async function invoke(kind, operation, input, source = operation) {
      const requestID = id()
      const fields = { ...pages[kind], requestID, operation, input, source,
        timeZone: 'UTC', locale: 'en', readOnly: operation === 'saved' }
      let reply = await api('invoke', fields)
      if (!fields.readOnly) {
        assert(mode === '--public' && [search, detail, 'save', 'remove'].includes(operation))
        assert.equal(reply.status, 'waiting')
        reply = await api('approve', { ...fields, approval: requestID, allow: true })
      }
      assert.equal(reply.status, 'ok', operation + ' ' + reply.status)
      return reply.data
    }
    const read = kind => invoke(kind, 'saved',
      JSON.parse(readFileSync(new URL('./fixtures/isolated/' + entry + '-' + kind + '.json', import.meta.url))).input)
    const before = await read('view')
    assert.equal(before.total, 0)
    assert.deepEqual(await read('widget'), before)
    console.log(entry, 'matched verified View + Widget, empty local list', mode ? 'storage enabled' : 'display only')
    if (!mode) continue
    const query = { language: 'en', query: 'Les Misérables' }
    const first = await invoke('view', search, query, 'search')
    assert.equal(first.status, 'ok')
    assert.ok(first.next)
    const second = await invoke('view', search, { ...query, cursor: first.next }, 'next')
    assert.equal(second.status, 'ok')
    assert.ok(second.items.length)
    const candidates = [...first.items, ...second.items].map(item => wiki ? item.pageid : item.qid)
    assert.ok(candidates.includes(wiki ? '61489' : 'Q180736'))
    assert.ok(candidates.includes(wiki ? '237789' : 'Q830581'))
    console.log(entry, 'separate novel and musical IDs across two authorized pages', first.items.length, second.items.length)
    if (wiki) {
      const chinese = await invoke('view', detail, { language: 'zh', pageid: '17675' })
      assert.equal(chinese.status, 'ok')
      assert.equal(chinese.items[0].qid, 'Q180736')
      console.log(entry, 'Chinese edition', chinese.favoriteID, chinese.favoriteRevision)
    }
    const result = await invoke('view', detail, wiki ? { language: 'en', pageid: '61489' } : { language: 'zh', qid: 'Q180736' })
    assert(['ok', 'partial'].includes(result.status), entry + ' ' + result.status)
    assert.equal(result.items[0].qid, 'Q180736')
    console.log(entry, 'authorized public detail', result.status, result.favoriteID, result.favoriteRevision)
    if (!wiki) {
      assert.ok(result.items[0].english && result.items[0].chinese)
      for (const property of ['P50', 'P577']) {
        const claims = result.claims.filter(claim => claim.property === property && claim.references)
        assert.ok(claims.length)
        console.log(entry, property, 'claims with references', claims.length)
      }
    }
    const record = { id: id(), source: result.source, language: result.language, fetched: result.fetched,
      title: result.favoriteTitle, objectID: result.favoriteID, revision: result.favoriteRevision,
      permalink: result.favoriteURL, citation: result.favoriteCitation }
    const saved = await invoke('view', 'save', { records: [record], revision: before.revision })
    assert.equal(saved.changed, 1)
    const snapshot = await read('widget')
    assert.deepEqual(snapshot.items, [{ ...record, version: 1 }])
    const removed = await invoke('view', 'remove', { id: record.id, version: 1, revision: snapshot.revision })
    assert.equal(removed.changed, 1)
    assert.equal((await read('widget')).total, 0)
    console.log(entry, 'approved local save, Widget read, approved removal and empty read', removed.revision)
  }
  await change('leave', membership)
  await change('uninstall', { installation })
  const final = await catalog()
  assert.equal(final.installations.length + final.bindings.length, 0)
  console.log('Uninstalled. Remaining bindings and installations 0.')
} finally {
  if (child.exitCode === null && child.signalCode === null) {
    child.kill('SIGTERM')
    const kill = setTimeout(() => child.kill('SIGKILL'), 5000)
    await stopped
    clearTimeout(kill)
  }
  rmSync(home, { force: true, recursive: true })
}
