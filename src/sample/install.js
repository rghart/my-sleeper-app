// Sample-data preview only: answers every request the app makes from the JSON
// in public/sample, so the new screens can be tried before the backend that
// serves them is deployed. This branch is not for merging.
const realFetch = window.fetch.bind(window);

const ROUTES = [
    [/\/state\/nfl/, 'state'],
    [/\/user\/[^/]+\/leagues\//, 'leagues'],
    [/\/league\/sample\/rosters/, 'rosters'],
    [/\/league\/sample\/users/, 'users'],
    [/\/league\/sample\/drafts/, 'drafts'],
    [/\/league\/sample\/?$/, 'league'],
    [/\/draft\/d\/(traded_picks|picks)/, 'empty'],
    [/\/draft\/d\/?$/, 'draft'],
    [/\/api\/legacy\/players/, 'players'],
    [/\/api\/v1\/dynasty-values/, 'dynasty-values'],
    [/\/api\/v1\/status/, 'status'],
    [/\/signals/, 'signals'],
    [/\/matchups/, 'matchups'],
    [/\/dynasty-scores/, 'dynasty-scores'],
    [/\/trades/, 'trades'],
];

window.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input.url;
    const route = ROUTES.find(([pattern]) => pattern.test(url.split('?')[0]));
    if (route) return realFetch(`/sample/${route[1]}.json`);
    if (/sleeper\.app|sleeper\.com|fantasyteamassistant|\/api\/v1\//.test(url)) {
        return Promise.resolve(new Response('null', { status: 503 }));
    }
    return realFetch(input, init);
};

window.localStorage.setItem('sleeper.account', JSON.stringify({ userId: '1010', username: 'Sample manager' }));
