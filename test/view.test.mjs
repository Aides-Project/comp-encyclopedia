import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const load = path => JSON.parse(readFileSync(new URL('../component/' + path, import.meta.url)))
const fixtures = load('../test/fixtures/contracts.json')
const walk = nodes => nodes.flatMap(node => [node, ...walk(node.children ?? [])])

// Resolve a single pass of the native input references against synthetic
// operator choices and service answers. Never evaluate the returned strings.
function bind(template, context) {
  if (Array.isArray(template)) return template.map(item => bind(item, context))
  if (template && typeof template === 'object') {
    return Object.fromEntries(Object.entries(template).map(([key, value]) => [key, bind(value, context)]))
  }
  if (typeof template !== 'string' || !template.startsWith('$')) return template
  const result = template.slice(1).split('.').reduce((item, name) => item?.[name], context)
  if (result == null) throw Error('Missing ' + template)
  return result
}

for (const [id, search, detail, key] of [
  ['wikipedia', 'search', 'article', 'pageid'],
  ['wikidata', 'searchentities', 'getentity', 'qid']
]) {
  const page = load('views/' + id + '.json')
  const connector = load('connector/' + id + '.json')
  const ops = Object.fromEntries(connector.operations.map(op => [op.id, op]))
  const actions = Object.fromEntries(page.actions.map(action => [action.id, action]))
  const nodes = walk(page.layout)
  const result = (action, itemsKey) => nodes.filter(node =>
    node.type === 'result' && node.action === action && node.itemsKey === itemsKey)
  const fixture = fixtures.find(row => row.connector === id && row.caller === 'view' &&
    row.operation === detail && row.expect === 'accept' && row.output)
  const state = { ...page.state, language: 'fr', query: 'Les Misérables' }

  test(id + ' keeps reads explicit, in one source and independent of model access', () => {
    assert.equal(page.presentationVersion, 4)
    for (const ref of [...page.dataSources, ...page.actions]) {
      const op = ops[ref.operation]
      assert.ok(op.availability.includes('view'))
      if (page.dataSources.includes(ref)) assert.deepEqual(op.effects, ['read'])
      if (op.execution.adapter === 'host') {
        assert.equal(op.execution.profile.id, id)
        assert.deepEqual(op.availability, ['view'])
        assert.deepEqual(op.effects, ['read', 'outbound'])
        assert.ok(nodes.some(node => node.type === 'button' && node.action === ref.id))
      }
    }
    const picker = nodes.find(node => node.id === 'language')
    assert.deepEqual(picker.options, ops[search].input.properties.language.enum)
    assert.equal(picker.optionLabels.length, picker.options.length)
    assert.equal(picker.required, true)
    for (const [field, action] of [['query', 'search'], [key, detail]]) {
      assert.ok(nodes.some(node => node.id === field && node.required && node.action === action))
    }
    assert.ok(!nodes.some(node => node.reference || node.documents || node.type === 'navigation'))
  })

  test(id + ' consumes the previous cursor without making it an editable parameter', () => {
    const input = { query: state.query, language: state.language }
    const first = { next: 'opaque.2' }
    for (const action of ['search', 'next']) {
      assert.equal(actions[action].operation, search)
      assert.equal(result(action, 'items')[0].columns[key].format, 'lines')
    }
    assert.deepEqual(bind(actions.search.input, { state, result: first }), input)
    assert.deepEqual(bind(actions.next.input, { state, result: first }), { ...input, cursor: first.next })
    // A changed form has no current result in presentation 4.
    for (const edit of [{ language: 'en' }, { query: 'Les Misérables (musical)' }]) {
      const changed = { state: { ...state, ...edit } }
      assert.throws(() => bind(actions.next.input, changed), /Missing \$result.next/)
      assert.ok(!('cursor' in bind(actions.search.input, changed)))
    }
    assert.ok(!nodes.some(node => ['cursor', 'next'].includes(node.id)))
    assert.throws(() => bind(actions.next.input, { state, result: fixture.output }), /Missing/)
  })

  test(id + ' shows recovery, retrieval and exact revision data even with no candidates', () => {
    for (const action of ['search', 'next', detail]) {
      const [summary] = result(action, 'summary')
      assert.deepEqual(summary.fields, ['status', 'source', 'language', 'fetched', 'retryAfter'])
      assert.equal(summary.columns.fetched.timeZone, 'local')
    }
    const failures = fixtures.filter(row => row.connector === id && row.operation === search &&
      row.caller === 'view' && row.expect === 'accept' && row.output?.items.length === 0)
    for (const status of ['empty', 'rateLimited', 'offline', 'timeout', 'unavailable']) {
      const { output } = failures.find(row => row.output.status === status)
      assert.equal(output.summary[0].status, status)
      if (status === 'rateLimited') assert.ok(output.summary[0].retryAfter >= 5)
      assert.throws(() => bind(actions.next.input, { state, result: output }), /Missing/)
    }
    assert.equal(actions[detail].operation, detail)
    assert.deepEqual(bind(actions[detail].input, { state: fixture.input }), fixture.input)
    const columns = Object.assign({}, ...result(detail, 'items').map(node => node.columns))
    assert.deepEqual(Object.keys(columns).sort(), Object.keys(fixture.output.items[0]).sort())
    assert.equal(columns.citation.format, 'lines')
    assert.equal(columns.timestamp.format, 'dateTime')
    assert.ok(fixture.output.items[0].citation.includes(fixture.output.items[0].permalink))
    if (id === 'wikidata') {
      assert.ok(nodes.some(node => node.type === 'row' && node.children.map(child =>
        child.fields?.[0]).join() === 'english,chinese'))
      for (const array of ['claims', 'labels']) {
        assert.deepEqual(result(detail, array)[0].fields.toSorted(), Object.keys(fixture.output[array][0]).sort())
      }
    } else {
      for (const field of ['redirectedFrom', 'disambiguation', 'history', 'attribution', 'qid']) {
        assert.ok(columns[field])
      }
    }
  })
}
