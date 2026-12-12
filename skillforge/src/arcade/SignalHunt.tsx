import { useEffect, useRef, useState } from 'react'
import Phaser from 'phaser'
import './signal-hunt.css'

type HuntState = {
  found: number
  mistakes: number
  time: number
  status: 'playing' | 'won' | 'lost'
}

const EMPTY: HuntState = { found: 0, mistakes: 0, time: 45, status: 'playing' }
const VALUES = [42, 48, 91, 52, 55, 88, 58, 95]
const ANOMALIES = new Set([2, 5, 7])

class SignalScene extends Phaser.Scene {
  private found = 0
  private mistakes = 0
  private secondsLeft = 45
  private over = false
  private timer?: Phaser.Time.TimerEvent
  private statusText?: Phaser.GameObjects.Text
  private readonly report: (state: HuntState) => void

  constructor(report: (state: HuntState) => void) {
    super('signal-hunt')
    this.report = report
  }

  create() {
    this.cameras.main.setBackgroundColor('#0b1820')
    const g = this.add.graphics()
    g.lineStyle(1, 0xf8f5ee, 0.06)
    for (let x = 0; x < 960; x += 48) g.lineBetween(x, 0, x, 600)
    for (let y = 0; y < 600; y += 48) g.lineBetween(0, y, 960, y)

    this.add.text(48, 36, 'SIGNAL HUNT', {
      fontFamily: 'Georgia, serif',
      fontSize: '30px',
      color: '#f8f5ee',
    })
    this.add.text(48, 80, 'Find three anomalies. Click the points.', {
      fontFamily: 'monospace',
      fontSize: '13px',
      color: '#9fb0ad',
    })

    const points = VALUES.map((value, index) => ({
      x: 80 + index * 108,
      y: 420 - value * 3.2,
      value,
      index,
    }))

    g.lineStyle(3, 0x8fd0c2, 0.9)
    points.forEach((point, index) => {
      if (index === 0) g.moveTo(point.x, point.y)
      else g.lineTo(point.x, point.y)
    })
    g.strokePath()

    points.forEach((point) => {
      const anomaly = ANOMALIES.has(point.index)
      const dot = this.add.circle(point.x, point.y, 10, anomaly ? 0xe88a6d : 0x8fd0c2)
      dot.setStrokeStyle(2, 0x0b1820)
      dot.setInteractive({ useHandCursor: true })
      dot.on('pointerdown', () => this.probe(dot, anomaly))
      this.add.text(point.x - 8, 438, String(point.value), {
        fontFamily: 'monospace',
        fontSize: '11px',
        color: anomaly ? '#e88a6d' : '#5e665f',
      })
    })

    this.statusText = this.add.text(48, 520, 'Time: 45 · Evidence: 0/3 · Mistakes: 0', {
      fontFamily: 'monospace',
      fontSize: '13px',
      color: '#9fb0ad',
    })

    this.timer = this.time.addEvent({
      delay: 1000,
      loop: true,
      callback: () => {
        if (this.over) return
        this.secondsLeft -= 1
        this.syncStatus()
        if (this.secondsLeft <= 0) this.finish(false)
      },
    })
  }

  private probe(dot: Phaser.GameObjects.Arc, anomaly: boolean) {
    if (this.over) return
    if (anomaly && dot.fillColor !== 0x3d6b4f) {
      dot.setFillStyle(0x3d6b4f)
      this.found += 1
      this.tweens.add({ targets: dot, scale: 1.5, duration: 120, yoyo: true })
      if (this.found >= 3) this.finish(true)
    } else if (!anomaly) {
      this.mistakes += 1
      this.cameras.main.shake(120, 0.004)
      dot.setFillStyle(0xa33d2a)
      this.secondsLeft = Math.max(1, this.secondsLeft - 2)
    }
    this.syncStatus()
  }

  private syncStatus() {
    this.statusText?.setText(
      `Time: ${this.secondsLeft} · Evidence: ${this.found}/3 · Mistakes: ${this.mistakes}`,
    )
    this.report({
      found: this.found,
      mistakes: this.mistakes,
      time: this.secondsLeft,
      status: this.over ? 'won' : 'playing',
    })
  }

  private finish(won: boolean) {
    if (this.over) return
    this.over = true
    this.timer?.remove()
    this.statusText?.setText(won ? 'Case closed. All anomalies found.' : 'Time is out.')
    this.report({
      found: this.found,
      mistakes: this.mistakes,
      time: this.secondsLeft,
      status: won ? 'won' : 'lost',
    })
  }
}

export default function SignalHunt() {
  const host = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<HuntState>(EMPTY)
  const [round, setRound] = useState(0)

  useEffect(() => {
    if (!host.current) return
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: host.current,
      width: 960,
      height: 600,
      scene: new SignalScene(setState),
      scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
      render: { antialias: true },
    })
    return () => {
      game.destroy(true)
      setState(EMPTY)
    }
  }, [round])

  return (
    <main className="hunt-shell">
      <header className="hunt-head">
        <a href="#/" className="hunt-back">← Signal / Noise</a>
        <span>Phaser prototype</span>
      </header>
      <section className="hunt-stage" ref={host} aria-label="Signal Hunt" />
      <footer className="hunt-foot">
        <div>
          <strong>{state.found}/3</strong> evidence · <strong>{state.mistakes}</strong> mistakes ·{' '}
          <strong>{state.time}</strong> sec
        </div>
        <button type="button" onClick={() => setRound((value) => value + 1)}>
          {state.status === 'playing' ? 'Restart' : 'Play again'}
        </button>
      </footer>
    </main>
  )
}
