// A fake window.matchMedia() that a test can control.
//
//   const media = mockMatchMedia();
//   media.setMatches("(max-width: 600px)", true);   // the screen becomes small
export function mockMatchMedia() {
  const matchesByQuery = {};
  const listenersByQuery = {};

  function getListeners(query) {
    listenersByQuery[query] = listenersByQuery[query] || new Set();
    return listenersByQuery[query];
  }

  window.matchMedia = (query) => ({
    media: query,
    matches: Boolean(matchesByQuery[query]),
    addEventListener: (type, listener) => getListeners(query).add(listener),
    removeEventListener: (type, listener) => getListeners(query).delete(listener),
  });

  return {
    setMatches(query, matches) {
      matchesByQuery[query] = matches;
      for (const listener of getListeners(query)) {
        listener({ matches });
      }
    },
    countListeners(query) {
      return getListeners(query).size;
    },
  };
}
