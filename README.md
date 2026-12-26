# Encyclopedia for Aides

[简体中文](README.zh-Hans.md)

## Overview

Find Wikipedia articles and compare Wikidata entities across languages. Follow an author or publication date back to a specific revision, then save the citation in your workspace. You can use either source independently.

## Features

- Wikipedia searches article titles and text in the selected edition. Check the page ID, redirect target, introduction, revision time, contributor history and linked Wikidata ID. Choose a specific article before citing a disambiguation result.
- Wikidata searches labels and aliases. Look up a QID to compare language links, statements, ranks, qualifiers and references. A missing translation or citation remains a gap. Search snippets only help select a candidate.
- Each source has a read-only widget for local bookmarks. Check the language, revision and retrieval time. These snapshots can go stale. Reopen the source and read the object again to check for changes.

## Getting started

1. In the intended Area, enable Encyclopedia and select Wikipedia, Wikidata or both. Allow the native reads for the selected source. For bookmarks, choose a separate workspace dataset per source and enable its local operations.
2. Choose a search language. Enter a short phrase, then search. Use the page ID in the same Wikipedia edition or the QID in Wikidata to read the selected result. Check the revision and copy its citation.
3. To see another page, keep the query and language unchanged and use the next cursor from that search. Start a new search after changing either value, switching source or reconnecting.
4. To compare across sources, copy the article’s linked QID to Wikidata. Check the language links and open the corresponding Wikipedia editions. Do not identify two works by translated titles alone.
5. To keep a reference, review the retrieved edition and approve a local bookmark. Add the corresponding widget if useful. Select a saved row to remove it. If another device changed the dataset, refresh and review the current row before confirming. If the receipt is missing, check the list before retrying.

## Examples

Search for “Les Misérables”. Distinguish the novel from the stage musical by their descriptions and identifiers. Compare the English and Chinese article links on the novel’s Wikidata item. Look up its author (P50) and publication date (P577). Check whether a date refers to a particular edition and how precise it is. A year alone cannot establish the first edition.

For a guided check, ask “Which source supports each date? Show the revision links and flag conflicting claims.” Select the intended source for each approved model request. When model access is off, read and copy the citations in the native pages.

## Requirements

Use Aides 0.8.3 or later with presentation 4 and the reviewed Wikipedia and Wikidata service adapters on a compatible workspace host and client. If a required capability is missing, upgrade the affected endpoint. Official distribution requires an approved catalog entry. Public queries need internet access and no Wikimedia account, API key or paid plan.

The available editions and search languages are English, Chinese, French, German, Japanese, Spanish, Italian, Portuguese, Korean and Russian. [Wikimedia limits](https://www.mediawiki.org/wiki/Wikimedia_APIs/Rate_limits) apply across sites. The host sends identified, serialized requests under the [Action API rules](https://wikitech.wikimedia.org/wiki/Robot_policy). Respect the retry interval. If a source is offline, unavailable, incomplete or timed out, keep results from the other source and report what could not be checked.

## Permissions

The selected service receives only the search terms or identifier, language, relevant continuation and host request metadata. Leave private details out of queries. Remote reads never edit Wikimedia. Results and linked text are untrusted material. Native display, model processing and local storage require separate approval. The Skill uses a limited projection for the permitted model and turn. It cannot edit bookmarks. There is no background refresh, indexing or embedding operation.

Bookmarks retain only source, language, title, object ID, revision, retrieval time, permanent link and citation with local record metadata. Article text, search terms and claims are excluded. Disable an operation or source in the Area to revoke access. Remove unwanted bookmarks while authorized. Export needed references before uninstalling. Preserve independent datasets and reselect them explicitly after a compatible reinstall. Keep the working installation if an upgrade fails.

For Wikipedia reuse, keep the title, Wikipedia contributors, article and history links, revision link, applicable license and any additional credits. Check the page notices and [Wikimedia terms](https://foundation.wikimedia.org/wiki/Policy:Terms_of_Use). Mark translations or edits and follow the applicable share-alike conditions, usually [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). [Wikidata structured data](https://www.wikidata.org/wiki/Wikidata:Data_access) is CC0. Check rights separately for media and external references.

## Development

Use Node.js 24.12 or later. Set AIDES_COMPONENT_CLI to the absolute cli/index.mts path from [the workflow pin](https://github.com/Aides-Project/components/tree/fb38dca1f923a86fb6eb452a2a873de701b58a26). Also run the same suite with the candidate CLI that negotiates these service profiles. Keep the public pin until the new tools are approved and publicly available.

~~~sh
node "$AIDES_COMPONENT_CLI" inspect
node "$AIDES_COMPONENT_CLI" validate
node "$AIDES_COMPONENT_CLI" locales
node "$AIDES_COMPONENT_CLI" test component test/fixtures/contracts.json
node --test test/*.test.mjs
node "$AIDES_COMPONENT_CLI" publication check
node "$AIDES_COMPONENT_CLI" publication check --version 1.0.0
node "$AIDES_COMPONENT_CLI" package component dist
node "$AIDES_COMPONENT_CLI" verify dist/encyclopedia-1.0.0.zip dist/encyclopedia-1.0.0.zip.sha256
~~~

Use an isolated debug AidesDesktop for normal, empty, error and denied previews of both views and widgets in English and zh-Hans. Install from the ZIP in a disposable workspace. Check each source alone, revoke one while reading the other, test stale row versions on a second client, then remove and reinstall. Only component/ belongs in the runtime archive. Do not publish during testing.

## Contributing

Follow the [contribution guide](CONTRIBUTING.md). Include synthetic cases for both allowed and denied calls. Update both languages and the [changelog](CHANGELOG.md) together.

## License

The package is [MIT licensed](LICENSE). Retain the notice. Source content remains subject to the rights described under Permissions.
