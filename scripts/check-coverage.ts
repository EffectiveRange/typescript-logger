let summaryJson;

try {
  summaryJson = await import('../coverage/coverage-summary.json', { with: { type: 'json' } });
} catch (error: any) {
  console.error(
    ' ❌ Failed to load coverage summary. Make sure to run tests with coverage enabled before executing this script.',
    error.message
  );
  process.exit(1);
}

const summary = summaryJson.default.total;

const thresholds = {
  lines: 95,
  functions: 95,
  branches: 85,
  statements: 95
};

let failed = false;

if (summary.lines.pct < thresholds.lines) {
  console.error(` ❌ Line coverage is below threshold: ${summary.lines.pct}% < ${thresholds.lines}%`);
  failed = true;
} else {
  console.log(` ✅ Line coverage: ${summary.lines.pct}% (Threshold: ${thresholds.lines}%)`);
}

if (summary.functions.pct < thresholds.functions) {
  console.error(` ❌ Function coverage is below threshold: ${summary.functions.pct}% < ${thresholds.functions}%`);
  failed = true;
} else {
  console.log(` ✅ Function coverage: ${summary.functions.pct}% (Threshold: ${thresholds.functions}%)`);
}

if (summary.branches.pct < thresholds.branches) {
  console.error(` ❌ Branch coverage is below threshold: ${summary.branches.pct}% < ${thresholds.branches}%`);
  failed = true;
} else {
  console.log(` ✅ Branch coverage: ${summary.branches.pct}% (Threshold: ${thresholds.branches}%)`);
}

if (summary.statements.pct < thresholds.statements) {
  console.error(` ❌ Statement coverage is below threshold: ${summary.statements.pct}% < ${thresholds.statements}%`);
  failed = true;
} else {
  console.log(` ✅ Statement coverage: ${summary.statements.pct}% (Threshold: ${thresholds.statements}%)`);
}

if (failed) {
  console.log(' ❌ Coverage thresholds not met. Please improve your tests to meet the required coverage levels.');
  process.exit(1);
} else {
  console.log(' ✅ All coverage thresholds met!');
}

export {};
