// Accumulate real elapsed time across skipped draws so the physics clock
// advances at the same rate on 60, 90, 120 and 144 Hz displays.
export class FrameBudget {
  quality = 1
  private pending = 0
  private phase = 0
  private frames = 0
  private elapsed = 0

  frame(dt: number, moving: boolean, battery: boolean, adaptive: boolean) {
    if (!moving || !battery) this.phase = 0
    if (moving && battery) {
      this.phase += dt
      if (this.phase < 1 / 30 - 0.0005) {
        this.pending += dt
        return 0
      }
      this.phase = Math.max(0, this.phase - 1 / 30) % (1 / 30)
    }
    const delta = dt + this.pending
    this.pending = 0
    if (!adaptive || !moving) {
      this.frames = this.elapsed = 0
      if (!adaptive) this.quality = 1
    } else {
      this.frames++
      this.elapsed += Math.min(delta, 0.15)
      if (this.elapsed >= 2) {
        const fps = this.frames / this.elapsed
        // Separate thresholds prevent oscillation near the target.
        if (fps < (battery ? 24 : 36)) this.quality = Math.max(0.6, this.quality - 0.125)
        else if (fps > (battery ? 29 : 53)) this.quality = Math.min(1, this.quality + 0.0625)
        this.frames = this.elapsed = 0
      }
    }
    return delta
  }
}
