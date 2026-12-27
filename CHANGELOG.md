# Changelog

## Unreleased

### Added

- Preview Wikipedia and Wikidata bookmarks offline in three widget sizes. Each preview uses examples and leaves your local bookmarks private.

### Upgrade

- This update requires Aides 0.8.6 or later on the client and workspace host. Existing bookmark datasets and permissions stay in place.

## 1.0.0

### Added

- Search Wikipedia and Wikidata independently, compare language links and inspect versioned references.
- Bookmark a citation locally, review the retrieval time in a read-only widget and remove an individual bookmark.
- Use English and Simplified Chinese pages and ask the Skill to check claim sources.

### Security

- Choose the source, model access and bookmark permissions separately. External queries are read-only.
- Bookmarks keep citation metadata without article text. Removal checks the saved row version and dataset revision.
