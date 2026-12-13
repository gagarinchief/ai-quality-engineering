// Only complete, attributable assertion failures earn mutation credit.
class Evidence {
  rows = []
  errors = 0
  onError() {
    this.errors++
  }
  onTestEnd(test, result) {
    const observations = result.annotations
      .filter((a) => a.type === 'observed')
      .map((a) => JSON.parse(a.description))
    const mismatches = observations.filter((o) => o.actual !== o.expected)
    const pure =
      result.status === 'failed' &&
      mismatches.length > 0 &&
      mismatches.length === result.errors.length &&
      mismatches.every((m) =>
        result.errors.some((e) => e.message?.includes(`AQE assertion [${m.field}]`)),
      )
    const status = pure
      ? 'assertion'
      : result.status === 'passed' && !mismatches.length
        ? 'pass'
        : 'error'
    this.rows.push({
      id: test.title,
      variant: test.parent.project().name,
      status,
      observations,
      ms: result.duration,
      error: status === 'error' ? (result.errors[0]?.message ?? result.status).slice(0, 320) : '',
    })
  }
  onEnd(result) {
    if (this.errors || !['passed', 'failed'].includes(result.status)) process.exitCode = 2
    console.log(`AQE_RESULT ${JSON.stringify({ rows: this.rows, errors: this.errors })}`)
  }
}
module.exports = Evidence
