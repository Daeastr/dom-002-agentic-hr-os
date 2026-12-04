/**
 * Structured Telemetry Logger (template-adopted comp-telemetry-logger@1.0.0, wired to stdout JSON sink).
 */
export function createLogger({
  service = 'dom-002-agentic-hr-os',
  level = process.env.LOG_LEVEL || 'info',
  sink = (line) => process.stdout.write(line + '\n'),
} = {}) {
  const levels = { debug: 10, info: 20, warn: 30, error: 40 };
  const threshold = levels[level] ?? 20;

  function emit(lvl, event, meta = {}) {
    if ((levels[lvl] ?? 20) < threshold) return null;
    const entry = {
      timestamp: new Date().toISOString(),
      level: lvl,
      service,
      event,
      ...meta,
    };
    sink(JSON.stringify(entry));
    return entry;
  }

  return {
    debug: (event, meta) => emit('debug', event, meta),
    info: (event, meta) => emit('info', event, meta),
    warn: (event, meta) => emit('warn', event, meta),
    error: (event, meta) => emit('error', event, meta),
  };
}
