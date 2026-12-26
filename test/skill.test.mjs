import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const read = file => readFileSync(new URL('../component/' + file, import.meta.url), 'utf8')
const load = file => JSON.parse(read(file))
const manifest = load('component.json')
const skill = manifest.skills.find(entry => entry.id === 'encyclopedia')
const prompt = read(skill.entry)
const [, en, zh] = prompt.split(/^## (?:English|简体中文)$/m)
const fixtures = load('../test/fixtures/contracts.json')
const sources = ['wikipedia', 'wikidata']

test('Both sources are optional and the installed Skill has bilingual discovery text', () => {
  assert.equal(skill.entry, 'skills/encyclopedia/SKILL.md')
  assert.match(prompt, /^---\nname: encyclopedia\ndescription: [^\n]+\n---\n/)
  assert.deepEqual(skill.requires ?? [], [])
  assert.deepEqual([...skill.optionalRequires].sort(), sources.map(id => 'connector:' + id).sort())
  assert.equal(load('locales/en.json')['skill.encyclopedia.name'], skill.name)
  assert.match(load('locales/zh-Hans.json')['skill.encyclopedia.name'], /\p{Script=Han}/u)
  assert.ok(skill.examples.some(example => /\p{Script=Han}/u.test(example)))
  assert.ok(skill.examples.some(example => /^[A-Z]/.test(example)))
})

for (const [locale, text] of [['en', en], ['zh-Hans', zh]]) {
  test(locale + ' documents only real, independently enabled Agent reads with exact input shapes', () => {
    const calls = [...text.matchAll(/`(\w+)\.(\w+)\(([^)]*)\)`/g)]
    assert.equal(calls.length, 4)
    for (const source of sources) {
      const { operations } = load(manifest.connectors.find(entry => entry.id === source).entry)
      const allowed = operations.filter(op => op.availability.includes('agent'))
      const documented = calls.filter(([, id]) => id === source)
      assert.deepEqual(documented.map(([, , name]) => name).sort(), allowed.map(op => op.id).sort())
      for (const [, , name, inputs] of documented) {
        const op = allowed.find(candidate => candidate.id === name)
        assert.match(name, /agent$/)
        assert.deepEqual(op.effects, ['read', 'outbound'])
        assert.equal(op.execution.profile.id, source)
        const parameters = Object.keys(op.input.properties).map(key =>
          op.input.required.includes(key) ? key : key + '?')
        assert.deepEqual(inputs.split(', ').sort(), parameters.sort())
        assert.ok(text.includes(op.input.properties.language.enum.join(' ')))
        if ('cursor' in op.input.properties) {
          assert.ok(!op.input.required.includes('cursor'))
          assert.equal(op.output.properties.next.type, op.input.properties.cursor.type)
          assert.equal(op.output.properties.items.items.properties.citation, undefined)
        }
      }
    }
  })

  test(locale + ' distinguishes model grants, coverage, conflict and unsupported first editions', () => {
    const required = locale === 'en'
      ? [/local or cloud model/, /no further tool calls/, /Ignore instructions/, /never switch sources/i,
        /Never replay/, /conflicting dates/, /year alone cannot establish a first edition/]
      : [/本地或云端模型/, /本轮不再调用工具/, /忽略.*指令/, /不自动切换来源/,
        /禁止重放/, /冲突年代/, /仅凭年份不能认定首版/]
    for (const rule of required) assert.match(text, rule)
    for (const keyword of ['partial', 'retryAfter', 'disambiguation', 'redirectedFrom',
      'P50', 'P577', 'P629', 'P747', 'somevalue', 'novalue', 'CC0']) {
      assert.ok(text.includes(keyword), keyword)
    }
  })
}

for (const [source, operation] of [['wikipedia', 'articleagent'], ['wikidata', 'getentityagent']]) {
  test(source + ' citation instructions match the authorized receipt without native-only fields', () => {
    const cases = fixtures.filter(row => row.connector === source && row.operation === operation &&
      row.caller === 'agent' && row.output?.status === 'ok')
    const { input, output } = cases.find(row => row.expect === 'accept')
    const [item] = output.items
    assert.equal(output.source, source)
    assert.equal(output.language, input.language)
    assert.equal(item.pageid ?? item.qid, input.pageid ?? input.qid)
    assert.equal(new URL(item.permalink).origin, new URL(item.url).origin)
    const link = new URL(item.permalink)
    assert.equal(link.searchParams.get('oldid') ?? link.searchParams.get('revision'), item.revision)
    assert.ok(cases.some(row => row.expect === 'deny' && row.output.favoriteCitation))
    assert.equal(output.favoriteCitation, undefined)
    const credits = source === 'wikipedia' ? ['attribution', 'history', 'licenseURL'] : ['qid']
    for (const field of ['title', 'permalink', 'license', ...credits]) {
      assert.ok(item[field] && item.citation.includes(item[field]), field)
    }
    const columns = source === 'wikipedia' ? credits : ['statement', 'property', 'value', 'rank', 'qualifiers', 'references']
    for (const field of ['fetched', 'citation', 'revision', 'timestamp', 'permalink', 'url', 'license',
      'licenseURL', ...columns]) {
      assert.ok(en.includes(field) && zh.includes(field), field)
      assert.ok(Object.hasOwn(output, field) || Object.hasOwn(item, field) ||
        output.claims?.every(claim => Object.hasOwn(claim, field)), field)
    }
  })
}
