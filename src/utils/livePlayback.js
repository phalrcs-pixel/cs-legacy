// The live page plays a moment behind the game. Everything on it follows this one clock:
// a kill, a score or a death waits until the map has reached the time it happened, so nothing gives it away.
import { addSteps, feedShows, feedSteps, playbackDelay, playOn } from "./gameState.js";

// When the game's feed stalls, results wait no longer than this.
const LONGEST_WAIT = 6000;

export class LivePlayback {
  constructor() {
    Object.assign(this, { steps: [], waits: [], shift: Infinity, heard: -Infinity, time: 0, before: 0, feeds: [], updates: [], feed: null, feedAt: -Infinity, update: null });
  }

  // What the log says: kills, rounds and the score.
  hearUpdate(update, now) {
    const next = { update, heard: now }, last = this.updates.at(-1)?.update || this.update;
    if (!this.steps.length || !last || last.key !== update.key) { this.updates = []; this.update = update; } else this.updates.push(next);
  }

  // What the game reports: clocks, health and places.
  hearFeed(feed) {
    const steps = feedSteps(feed), now = feed.receivedAt;
    if (!steps.length || now === this.heard) return;
    const quiet = now - this.heard > 5000;
    if (!quiet) this.waits = [...this.waits, now - this.heard].slice(-40);
    this.heard = now;
    this.steps = addSteps(quiet ? [] : this.steps, steps);
    // The quickest message shows how the sender's clock compares with this one.
    this.shift = Math.min(quiet ? Infinity : this.shift, now - steps.at(-1).at);
    this.feeds.push({ feed, at: steps.at(-1).at });
  }

  // Without the feed there is no map to wait for.
  stop() {
    this.update = this.updates.at(-1)?.update || this.update;
    Object.assign(this, { steps: [], waits: [], shift: Infinity, heard: -Infinity, time: 0, feeds: [], updates: [], feed: null, feedAt: -Infinity });
  }

  // Moves on to this moment. True when there is something new to show.
  tick(now) {
    const passed = now - this.before;
    this.before = now;
    if (!this.steps.length) return false;
    this.time = playOn(this.time, now - this.shift - playbackDelay(this.waits), passed, this.steps.at(-1).at);
    let news = false;
    while (this.feeds.length && this.feeds[0].at <= this.time) { const { feed, at } = this.feeds.shift(); this.feed = { ...feed, receivedAt: now }; this.feedAt = at; news = true; }
    // A result shows together with the report that has it: the same player down, the same round over. When that cannot be told,
    // it waits for the first report after it.
    while (this.updates.length && (feedShows(this.feed, this.updates[0].update) || this.updates[0].heard - this.shift <= this.feedAt || now - this.updates[0].heard >= LONGEST_WAIT)) { this.update = this.updates.shift().update; news = true; }
    return news;
  }
}
