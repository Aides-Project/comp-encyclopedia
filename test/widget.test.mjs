import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const load = path => JSON.parse(readFileSync(new URL('../component/' + path, import.meta.url)))
const manifest = load('component.json')
const english = load('locales/en.json')
const chinese = load('locales/zh-Hans.json')
const fixtures = load('../test/fixtures/contracts.json')

for (const id of ['wikipedia', 'wikidata']) {
  const entry = manifest.widgets.find(item => item.id === id)
  const widget = load(entry.entry)
  const connector = load(manifest.connectors.find(item => item.id === id).entry)
  const [source] = widget.dataSources

  test(id + ' reads only the local bookmark slot and opens only its own view', () => {
    assert.deepEqual(entry.requires, ['connector:' + id])
    assert.equal(entry.optionalRequires, undefined)
    assert.equal(widget.target, id)
    const target = manifest.views.find(view => view.id === widget.target)
    assert.deepEqual(target.requires, entry.requires)
    assert.equal(widget.presentationVersion, 4)
    assert.deepEqual(widget.actions, [])
    assert.deepEqual(widget.state, {})
    for (const key of ['refresh', 'chat', 'navigation']) assert.equal(widget[key], undefined)
    assert.equal(widget.dataSources.length, 1)
    assert.equal(source.operation, 'saved')
    assert.deepEqual(source.input, { limit: 3, offset: 0, sort: 'fetched', descending: true })
    const allowed = connector.operations.filter(op => op.availability.includes('widget'))
    assert.deepEqual(allowed.map(op => op.id), [source.operation])
    assert.deepEqual(allowed[0].effects, ['read'])
    assert.deepEqual(allowed[0].execution,
      { adapter: 'storage', action: 'list', slot: id, collection: 'bookmarks' })
    const row = allowed[0].output.properties.items.items
    assert.equal(row.additionalProperties, false)
    assert.deepEqual(row.properties.source.enum, [id])
    assert.ok(row.required.includes('source'))
    const empty = fixtures.find(item => item.connector === id && item.caller === 'widget' &&
      item.operation === source.operation && item.expect === 'accept' && item.output?.total === 0)
    assert.deepEqual(empty.input, source.input)
    assert.deepEqual(empty.output.items, [])
  })

  test(id + ' keeps retrieval time and source revision distinct from storage metadata', () => {
    assert.deepEqual(widget.layout.map(item => item.type), ['text', 'list'])
    const [notice, list] = widget.layout
    assert.deepEqual(notice, { type: 'text', text: '@l10n:tile.snapshot' })
    assert.equal(list.source, source.id)
    assert.equal(list.reference, undefined)
    assert.equal(list.children, undefined)
    assert.deepEqual(list.fields, ['title', 'language', 'fetched', 'revision', 'source', 'objectID'])
    assert.equal(list.columns.fetched.format, 'dateTime')
    assert.equal(list.columns.fetched.timeZone, 'local')
    assert.deepEqual(list.fields.filter(key => !list.columns[key].detail),
      ['title', 'language', 'fetched', 'revision'])
    const page = fixtures.find(item => item.connector === id && item.operation === source.operation &&
      item.expect === 'accept' && item.output?.items?.length).output
    const [row] = page.items
    assert.equal(row.source, id)
    assert.notEqual(String(page.revision), row.revision)
    for (const key of list.fields) assert.ok(row[key].trim(), key)
  })

  test(id + ' previews distinct localized bookmarks within the local read limit', () => {
    const { version, variants, sample } = widget.widgetPresentation
    assert.equal(widget.size, 'medium')
    assert.equal(version, 1)
    assert.deepEqual(variants, {
      small: { maxRows: 1 }, medium: { maxRows: 2 }, large: { maxRows: source.input.limit }
    })
    assert.equal(sample.rows.length, source.input.limit)
    for (const locale of [english, chinese]) {
      const titles = new Set()
      for (const row of sample.rows) {
        assert.deepEqual(Object.keys(row).sort(), ['detail', 'title', 'value'])
        for (const key of Object.values(row)) {
          assert.ok(key.startsWith('@l10n:widget.' + id + '.sample.'))
          const text = locale[key.slice(6)]
          assert.ok(text.trim())
          assert.doesNotMatch(text, /:\/\/|[$\x00-\x1f\x7f{}<>]/)
        }
        titles.add(locale[row.title.slice(6)])
        const value = locale[row.value.slice(6)]
        assert.match(value, id === 'wikipedia' ? /^\d{2}:\d{2}$/ : /^Q[1-9]\d*$/)
      }
      assert.equal(titles.size, sample.rows.length)
    }
  })

  test(id + ' labels snapshots and recovery in both languages', () => {
    assert.equal(widget.title, '@l10n:widget.' + id + '.name')
    assert.equal(entry.name, english[widget.title.slice(6)])
    const [notice, list] = widget.layout
    for (const ref of [widget.title, widget.accessibility, widget.emptyState, widget.errorState,
      source.name, notice.text, ...list.fields.map(key => list.columns[key].label)]) {
      assert.match(ref, /^@l10n:/)
      const key = ref.slice(6)
      assert.ok(english[key].trim(), key)
      assert.match(chinese[key], /\p{Script=Han}/u, key)
    }
    assert.match(english['tile.snapshot'], /out of date/i)
    assert.match(chinese['tile.snapshot'], /过期/)
    assert.notEqual(widget.emptyState, widget.errorState)
  })
}
