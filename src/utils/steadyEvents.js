// A live connection that always comes back. Browsers retry a dropped one by themselves, but give up for good
// when the site answers with an error, which it does for a moment while it restarts.
const RETRY_MS = 3000;

export function openSteadyEvents(url, { onSource, onError, ...options }) {
  let source = null, timer = 0, closed = false;
  const connect = () => {
    source = new EventSource(url, options);
    onSource(source);
    source.onerror = () => {
      onError?.();
      if (closed || source.readyState !== 2) return;
      clearTimeout(timer);
      timer = setTimeout(connect, RETRY_MS);
    };
  };
  connect();
  return { close() { closed = true; clearTimeout(timer); source.close(); } };
}
