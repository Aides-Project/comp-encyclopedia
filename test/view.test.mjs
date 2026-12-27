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
  const connector = load('connectors/' + id + '.json')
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

  test(id + ' bookmarks exactly one current citation and never saves article text or claims', () => {
    assert.deepEqual(page.dataSources.map(item => item.operation), ['saved'])
    const [saved] = page.dataSources
    assert.equal(saved.id, 'saved')
    for (const offset of [0, 20, 40]) {
      assert.deepEqual(bind(saved.input, { state: { ...state, offset } }),
        { limit: 20, offset, sort: 'fetched', descending: true })
    }
    assert.equal(state.offset, 0)
    const context = {
      state, data: { saved: { revision: 9 } }, result: fixture.output,
      new: { id: '9c79a670-65be-4f67-aa59-be2cd0feb323' }
    }
    const { input, operation } = actions.save
    assert.equal(operation, 'save')
    const [item] = fixture.output.items
    assert.deepEqual(bind(input, context), {
      revision: 9, records: [{
        id: context.new.id, source: id, language: fixture.output.language,
        title: item.title, objectID: item[key], revision: item.revision,
        permalink: item.permalink, citation: item.citation, fetched: fixture.output.fetched
      }]
    })
    for (const result of [undefined, { status: 'empty' }, { status: 'disambiguation' },
      { ...fixture.output, favoriteCitation: undefined }]) {
      assert.throws(() => bind(input, { ...context, result }), /Missing/)
    }
    assert.throws(() => bind(input, { ...context, data: {} }), /Missing/)
    assert.deepEqual(bind(input, { ...context, result: { ...fixture.output, favoriteTitle: '$state.query' } })
      .records[0].title, '$state.query')
  })

  test(id + ' rechecks the saved edition and passes both observed versions to removal', () => {
    const table = nodes.find(node => node.type === 'table' && node.source === 'saved')
    for (const field of ['objectID', 'source', 'revision', 'language', 'fetched', 'permalink', 'citation']) {
      assert.ok(table.fields.includes(field))
    }
    const context = {
      row: { id: '9c79a670-65be-4f67-aa59-be2cd0feb323', version: 6, objectID: fixture.input[key], language: 'zh' },
      data: { saved: { revision: 23 } }, state
    }
    assert.deepEqual(walk(table.children).filter(node => node.type === 'button').map(node => node.action),
      ['recheck', 'remove'])
    assert.equal(actions.recheck.operation, detail)
    assert.deepEqual(bind(actions.recheck.input, context), { language: 'zh', [key]: fixture.input[key] })
    assert.equal(actions.remove.operation, 'remove')
    assert.deepEqual(bind(actions.remove.input, context), { id: context.row.id, version: 6, revision: 23 })
    assert.throws(() => bind(actions.remove.input, { ...context, row: { id: context.row.id } }), /Missing/)
    assert.throws(() => bind(actions.remove.input, { ...context, data: {} }), /Missing/)
    for (const action of ['save', 'remove']) {
      assert.deepEqual(result(action, undefined)[0].fields, ['changed', 'revision'])
      assert.deepEqual(nodes.filter(node => node.action === action && node.type !== 'result')
        .map(node => node.type), ['button'])
    }
  })
}
