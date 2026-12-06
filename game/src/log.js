// The discovery log and the discovery banner: the written record of the survey.
// Every chart, pickup, warning and upgrade lands here with the mission time it
// happened at, newest first, and the log panel on screen shows the latest six.

/** Append an entry; `kind` colours it (chart, pickup, warn, upgrade, info). */
export function addLog(state, text, kind) {
  state.log.unshift({ time: state.time, text, kind: kind || 'info' });
  if (state.log.length > 24) state.log.length = 24;
}

/** Raise the big centre banner for a few seconds (a discovery, a warning). */
export function setBanner(state, title, sub, seconds) {
  state.banner = { title, sub: sub || '', until: state.time + (seconds || 12) };
}
