// The saved rank lists as a set: when each was saved, and which order they
// are offered in. The rows inside a list are rankList.js's concern.

/**
 * Saved lists newest first, by `saved_at` - set on every save, so a list that
 * was just updated moves to the top. Lists saved before the date was recorded
 * have none; they go last, in the order they came in (Array sort is stable).
 */
export function sortByMostRecent(lists) {
    return [...lists].sort((a, b) => (b.saved_at ?? -Infinity) - (a.saved_at ?? -Infinity));
}

/**
 * The date a list was saved, short: `Sep 28`, with the year only when it is
 * not this one (`Dec 30, 2025`). `null` for a list saved before dates were
 * recorded - it has nothing to show rather than a made-up date.
 */
export function savedDateLabel(savedAt, now = new Date()) {
    if (savedAt == null) {
        return null;
    }
    const date = new Date(savedAt);
    const options = { month: 'short', day: 'numeric' };
    if (date.getFullYear() !== now.getFullYear()) {
        options.year = 'numeric';
    }
    return date.toLocaleDateString('en-US', options);
}

/**
 * The key a list is saved under: its name with everything but letters and
 * digits turned into `_`, lowercased. Two names that slug the same land on
 * the same key, which is why uniqueListName compares these and not the names.
 */
export function routeNameFor(prettyName) {
    return prettyName.replace(/([^A-Za-z0-9])/g, '_').toLowerCase();
}

/**
 * `name`, or `name v2`, `name v3`… - the first one no saved list already
 * holds. Saving under a taken name used to overwrite that list without a
 * word. A version suffix rather than a date: the date each list was saved is
 * already shown beside it, so a second date in the name would say it twice.
 */
export function uniqueListName(name, savedLists) {
    const taken = new Set(Object.keys(savedLists ?? {}));
    if (!taken.has(routeNameFor(name))) {
        return name;
    }
    let version = 2;
    while (taken.has(routeNameFor(`${name} v${version}`))) {
        version += 1;
    }
    return `${name} v${version}`;
}

/** A file's name without its extension: `Rookie Ranks.csv` → `Rookie Ranks`. */
export function listNameFromFile(fileName) {
    return fileName.replace(/\.[^.]+$/, '').trim();
}
