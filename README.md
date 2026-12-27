# Encyclopedia for Aides

[简体中文](README.zh-Hans.md)

## Overview

Find Wikipedia articles and compare Wikidata entities across languages. Follow an author or publication date back to a specific revision, then save the citation in your workspace. You can use either source independently.

## Features

- Wikipedia searches article titles and text in the selected edition. Check the page ID, redirect target, introduction, revision time, contributor history and linked Wikidata ID. Choose a specific article before citing a disambiguation result.
- Wikidata searches labels and aliases. Look up a QID to compare language links, statements, ranks, qualifiers and references. A missing translation or citation remains a gap. Search snippets only help select a candidate.
- In **Edit widgets**, preview Wikipedia and Wikidata separately with example bookmarks. The previews work offline without opening your saved list. On the dashboard, small (1×1), medium (2×1, default) and large (2×2) show up to one, two and three local bookmarks respectively, newest first. Reloading only checks local snapshots. Open the widget heading to see page IDs or QIDs and check the current revision.

## Getting started

1. Enable Encyclopedia in an Area. Choose Wikipedia, Wikidata or both. Allow search and detail reads on each selected source. Keep the local list operation enabled and select a separate dataset managed by Encyclopedia for each source. With display access alone you can read articles and entities. The bookmark list stays empty.
2. Choose a language and search for a short phrase. Use **Next page** while the phrase and language stay the same. Copy the chosen number into **Page ID for this edition** or **QID** and press Return. Edits clear results and the continuation. Choose a new page ID after changing editions.
3. To compare languages, copy the article’s linked QID to **Wikidata entities**. Check the language links and verify the same QID on each article. A translated title alone cannot establish a match. See **Language links, reuse and troubleshooting** for disambiguation, attribution and retry guidance.
4. Copy a citation from the revision details. To keep a bookmark, first enable storage in the source settings and allow local changes. Read the detail again, choose **Bookmark this revision** and approve on the same device within five minutes. If the offer expires, recheck the original before saving.
5. Expand a saved row and choose **Check current revision** to read the latest version in its saved language, or **Remove bookmark** to delete that local row. Skip 20, 40 or more bookmarks and refresh to see older rows. Set the count to 0 and refresh for the newest. After a conflict or missing receipt, refresh and review the list before retrying.

## Examples

Search for “Les Misérables”. Distinguish the novel from the stage musical by their descriptions and identifiers. Compare the English and Chinese article links on the novel’s Wikidata item. Look up its author (P50) and publication date (P577). Check whether a date refers to a particular edition and how precise it is. A year alone cannot establish the first edition.

For a guided check, ask “Which source supports each date? Show the revision links and flag conflicting claims.” Select **Check articles and citations** in Chat and choose the Area, source, language and permitted model. Each response ends tool use for that turn. Select a candidate ID and approve a new request to check its details. With model access off, use the native pages to read and copy citations.

## Requirements

Use Aides 0.8.6 or later with presentation 4 and the reviewed Wikipedia and Wikidata service adapters on both endpoints. The client and workspace host must support service v1, ecosystemServices v2, serviceGroups v1 and widgetPresentation v1. If a required capability is missing, upgrade the affected endpoint. Official distribution requires an approved catalog entry. Public queries need internet access and no Wikimedia account, API key or paid plan.

The available editions and search languages are English, Chinese, French, German, Japanese, Spanish, Italian, Portuguese, Korean and Russian. [Wikimedia limits](https://www.mediawiki.org/wiki/Wikimedia_APIs/Rate_limits) apply across sites. The host sends identified, serialized requests under the [Action API rules](https://wikitech.wikimedia.org/wiki/Robot_policy). Respect the retry interval. If a source is offline, unavailable, incomplete or timed out, keep results from the other source and report what could not be checked.

## Permissions

The selected service receives only the search terms or identifier, language, relevant continuation and host request metadata. Leave private details out of queries. Remote reads never edit Wikimedia. Results and linked text are untrusted material. Native display, model processing and local storage require separate approval. The Skill uses a limited projection for the permitted model and turn. It cannot edit bookmarks. There is no background refresh, indexing or embedding operation.

Bookmarks retain only source, language, title, object ID, revision, retrieval time, permanent link and citation with local record metadata. Article text, search terms and claims are excluded. While authorized, copy any citations you need. Bulk export is unavailable. Revoking storage or source access in the Area clears derived bookmarks for that source. Independent user data stays intact. On reinstall, explicitly select each source and its dataset again. Revoked records do not return. Keep the working installation if an upgrade fails.

For Wikipedia reuse, keep the title, Wikipedia contributors, article and history links, revision link, applicable license and any additional credits. Check the page notices and [Wikimedia terms](https://foundation.wikimedia.org/wiki/Policy:Terms_of_Use). Mark translations or edits and follow the applicable share-alike conditions, usually [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). [Wikidata structured data](https://www.wikidata.org/wiki/Wikidata:Data_access) is CC0. Check rights separately for media and external references.

## Development

Use Node.js 24.12 or later. The [pinned tools checkout](https://github.com/Aides-Project/components/tree/62a415fbe88026cf3556d43ffaf778fe7aac7020) predates the new connectors directory and widget previews. For local development use a matching CLI and SDK with support for both. Set AIDES_COMPONENT_CLI to the absolute path of cli/index.mts. Check that `inspect` lists service v1, ecosystemServices v2, serviceGroups v1 and widgetPresentation v1 under hostRequirements. Update the workflow pins together after the reviewed tools are published.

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

With a CLI that supports serviceGroups and ZIP inspection, set AIDES_DEBUG_SERVER to the matching absolute debug AidesServer path. Run the offline installation check from this repository. It creates a disposable workspace with an empty dataset per source, verifies the pages and widgets, and uninstalls the package.

~~~sh
node "$AIDES_COMPONENT_CLI" inspect dist/encyclopedia-1.0.0.zip
node test/isolated.mjs dist/encyclopedia-1.0.0.zip
~~~

Only when public reads are permitted, add `--public` to the last command. This performs seven serial reads. It checks two search pages per source, the English and Chinese articles and the novel’s Wikidata item. It also approves a local save for each source, verifies the exact widget row and removes it. The generic CLI’s local-only `saved` fixture should be denied without the matching detail permission.

Use an isolated debug AidesDesktop for normal, empty, error and denied previews of both views and widgets in English and zh-Hans. Repeat widget previews with `--widget-size small`, `--widget-size medium` and `--widget-size large`. Install from the ZIP in a disposable workspace. Check each source alone, revoke one while reading the other, test stale row versions on a second client, then remove and reinstall. Only component/ belongs in the runtime archive. Do not publish during testing.

## Contributing

Follow the [contribution guide](CONTRIBUTING.md). Include synthetic cases for both allowed and denied calls. Update both languages and the [changelog](CHANGELOG.md) together.

## License

The package is [MIT licensed](LICENSE). Retain the notice. Source content remains subject to the rights described under Permissions.
