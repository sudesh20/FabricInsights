const rules = [
  [/machine\s*12|machine12|metro-b1/i, 'machine12'],
  [/idle/i, 'idle'],
  [/downtime|maintenance|stopped/i, 'downtime'],
  [/bottleneck|capacity|constraint/i, 'bottlenecks'],
  [/utilization|utilisation|busy/i, 'utilization'],
  [/production line|production-line|compare lines|line performance/i, 'lines'],
  [/longest|job duration|queue time|production job/i, 'jobs'],
];
export function routeQuestion(text) { return rules.find(([pattern]) => pattern.test(text))?.[1] || null; }
