// Let the longest music fade (420 ms), start lights and short engine tails
// finish before stopping the audio clock. Offline renderers own their clock.
export class AudioActivity {
  constructor(ctx) {
    this.ctx = ctx.startRendering ? null : ctx
    this.active = true
    this.unlock()
  }

  unlock() {
    if (this.active && this.ctx?.state === 'suspended') this.ctx.resume().catch(()=>{})
  }

  setActive(active) {
    if (!this.ctx || this.active === active) return
    this.active = active
    clearTimeout(this.timer)
    if (active) return this.unlock()
    this.timer = setTimeout(()=>{
      if (!this.ctx || this.ctx.state === 'closed') return
      // A quick restart may arrive while the suspend request is in flight.
      this.ctx.suspend().then(()=>this.unlock()).catch(()=>{})
    }, 500)
  }

  close() {
    clearTimeout(this.timer)
    if (this.ctx && this.ctx.state !== 'closed') this.ctx.close().catch(()=>{})
    this.ctx = null
  }
}
