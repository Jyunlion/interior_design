function StageTape({ percent, reading }: { percent: number; reading?: string }) {
  const track = (
    <>
      <span className="tape__fill" style={{ width: `${percent}%` }} />
      <span className="tape__ticks" />
    </>
  )
  if (!reading) {
    return (
      <div className="stage-tape" aria-hidden="true">
        <span className="tape__track">{track}</span>
      </div>
    )
  }
  return (
    <div className="stage-tape">
      <span className="tape__track" role="progressbar" aria-label="完成比例" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        {track}
      </span>
      <span className="stage-tape__reading">{reading}</span>
    </div>
  )
}

export default StageTape
