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
