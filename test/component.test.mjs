import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const load = path => JSON.parse(readFileSync(new URL('../component/' + path, import.meta.url)))
const manifest = load('component.json')
const routes = {
  wikipedia: ['search', 'article'],
  wikidata: ['searchentities', 'getentity']
}

test('Encyclopedia uses stable identity and compatible host v1', () => {
  assert.equal(manifest.id, 'encyclopedia')
  assert.equal(manifest.schemaVersion, 1)
  assert.equal(manifest.version, '1.0.0')
  assert.equal(manifest.minAidesVersion, '0.8.3')
  assert.deepEqual(manifest.connectors.map(x => x.id), Object.keys(routes))
})

for (const { id, entry } of manifest.connectors) {
  const connector = load(entry)
  const remote = connector.operations.filter(o => o.execution.adapter === 'host')

  test(id + ' isolates native reads and the model projection', () => {
    assert.equal(connector.connections, undefined)
    assert.equal(connector.resources, undefined)
    assert.deepEqual(new Set(remote.map(o => o.id)), new Set(
      routes[id].flatMap(name => [name, name + 'agent'])
    ))
    for (const op of remote) {
      const agent = op.id.endsWith('agent')
      assert.deepEqual(op.execution, {
        adapter: 'host', version: 1, capability: 'service', action: 'read', profile: { id }
      })
      assert.deepEqual(op.effects, ['read', 'outbound'])
      assert.deepEqual(op.availability, [agent ? 'agent' : 'view'])
      assert.equal(op.input.additionalProperties, false)
      assert.equal(op.output.additionalProperties, false)
      assert.deepEqual(Object.keys(op.input.properties).sort(), op.id.startsWith('search')
        ? ['cursor', 'language', 'query']
        : ['language', id === 'wikipedia' ? 'pageid' : 'qid'])
      assert.deepEqual(new Set(op.input.properties.language.enum),
        new Set(['en', 'zh', 'fr', 'de', 'ja', 'es', 'it', 'pt', 'ko', 'ru']))
      assert.equal('summary' in op.output.properties, !agent)
      const bookmark = !agent && op.id === routes[id][1]
      for (const field of ['Title', 'ID', 'Revision', 'URL', 'Citation']) {
        assert.equal('favorite' + field in op.output.properties, bookmark)
      }
    }
  })
}

for (const { id, entry } of manifest.connectors) {
  const { operations, datasets } = load(entry)
  test(id + ' bookmarks have a private v1 dataset and expose only citation metadata', () => {
    const { saved, save, remove } = Object.fromEntries(
      operations.filter(o => o.execution.adapter === 'storage').map(o => [o.id, o])
    )
    assert.equal(datasets.length, 1)
    assert.equal(datasets[0].version, 1)
    assert.equal(datasets[0].id, id)
    assert.equal(datasets[0].collections.length, 1)
    const [collection] = datasets[0].collections
    const row = collection.schema
    assert.equal(collection.id, 'bookmarks')
    assert.equal(row.additionalProperties, false)
    assert.deepEqual(row.properties.source.enum, [id])
    assert.deepEqual(new Set(row.required), new Set([
      'id', 'source', 'language', 'title', 'objectID', 'revision', 'fetched', 'permalink', 'citation'
    ]))
    assert.deepEqual(row.required, Object.keys(row.properties))
    assert.deepEqual(save.input.properties.records.items, row)
    for (const [op, action, effect] of [
      [saved, 'list', 'read'], [save, 'commit', 'create'], [remove, 'delete', 'delete']
    ]) {
      assert.deepEqual(op.execution, { adapter: 'storage', action, slot: id, collection: 'bookmarks' })
      assert.deepEqual(op.effects, [effect])
      assert.deepEqual(op.availability, op === saved ? ['view', 'widget'] : ['view'])
    }
    assert.equal(save.input.properties.records.maxItems, 1)
    assert.ok(save.input.required.includes('revision'))
    assert.deepEqual(new Set(remove.input.required), new Set(['id', 'version', 'revision']))
    const listed = saved.output.properties.items.items
    assert.deepEqual(listed.properties, { ...row.properties, version: remove.input.properties.version })
    assert.ok(listed.required.includes('version'))
    assert.ok(saved.output.required.includes('revision'))
    assert.equal(operations.length, 7)
  })
}

test('Fixtures exercise each allowed operation and its denial boundary', () => {
  const cases = load('../test/fixtures/contracts.json')
  for (const { id, entry } of manifest.connectors) {
    for (const { id: operation, availability } of load(entry).operations) {
      const rows = cases.filter(x => x.connector === id && x.operation === operation)
      for (const caller of availability) {
        assert.ok(rows.some(x => x.caller === caller && x.expect === 'accept'), id + '/' + operation)
      }
      assert.ok(rows.some(x => x.expect === 'deny'), id + '/' + operation)
    }
    const detail = cases.find(x =>
      x.connector === id && x.operation === routes[id][1] && x.output && x.expect === 'accept'
    ).output
    const [item] = detail.items
    assert.equal(detail.source, id)
    assert.equal(detail.favoriteTitle, item.title)
    assert.equal(detail.favoriteID, item.pageid ?? item.qid)
    assert.equal(detail.favoriteRevision, item.revision)
    assert.equal(detail.favoriteURL, item.permalink)
    assert.equal(detail.favoriteCitation, item.citation)
    assert.ok(detail.favoriteCitation.includes(item.permalink))
    assert.ok(detail.favoriteCitation.includes(item.license))
  }
})

test('Independent entry labels and generic search states remain bilingual', () => {
  const en = load('locales/en.json')
  const zh = load('locales/zh-Hans.json')
  assert.deepEqual(new Set(Object.keys(en)), new Set(Object.keys(zh)))
  for (const kind of ['skill', 'connector', 'view', 'widget']) {
    for (const entry of manifest[kind + 's']) {
      const key = kind + '.' + entry.id + '.name'
      assert.equal(en[key], entry.name)
      assert.ok(zh[key].trim())
      if (kind === 'view' || kind === 'widget') {
        assert.deepEqual(entry.requires, ['connector:' + entry.id])
      }
    }
  }
  for (const key of ['ui.no_results', 'ui.no_visible_entries']) {
    assert.doesNotMatch(en[key], /bookmark/i)
    assert.doesNotMatch(zh[key], /收藏/)
  }
  assert.match(en['page.saveNote'], /storage/)
  assert.match(zh['page.saveNote'], /存储/)
})
