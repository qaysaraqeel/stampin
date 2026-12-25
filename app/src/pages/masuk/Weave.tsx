import { useEffect, useRef } from 'react'
import { still } from '../../components/intro'

/** The landing page's footer pattern: stamp dots that swell along two slow waves, about 30 times a second. */
export default function Weave({ colours }: { colours: string[] }) {
  const ref = useRef<HTMLCanvasElement>(null), clock = useRef(8)
  useEffect(() => {
    const canvas = ref.current!, g = canvas.getContext('2d')
    if (!g) return
    let last = 0, frame = 0
    function draw() {
      const time = clock.current
      const w = canvas.clientWidth, h = canvas.clientHeight, d = Math.min(devicePixelRatio || 1, 2)
      if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) { canvas.width = Math.round(w * d); canvas.height = Math.round(h * d) }
      g!.setTransform(d, 0, 0, d, 0, 0)
      g!.clearRect(0, 0, w, h)
      const step = w < 760 ? 12 : 16, ink = g!.createLinearGradient(0, 0, w, 0)
      ink.addColorStop(0, colours[1]); ink.addColorStop(.55, colours[2]); ink.addColorStop(1, colours[3])
      g!.fillStyle = ink
      g!.globalAlpha = .34
      g!.beginPath()
      for (let row = 0, y = step / 2; y < h + step; row++, y += step * .866) for (let x = row % 2 ? 0 : step / 2; x < w + step; x += step) {
        const u = x / 900
        const near = (mid: number, direction: number) => 1 - Math.min(1, Math.abs(y / h - mid - .17 * Math.sin(u * direction * 2.1 + time * .16)) / (.1 + .2 * Math.abs(Math.cos(u * 3.4 - time * .12 * direction))))
        const r = step * (.05 + .36 * Math.max(near(.36, 1), near(.72, -1) * .75))
        g!.moveTo(x + r, y)
        g!.arc(x, y, r, 0, 2 * Math.PI)
      }
      g!.fill()
    }
    function run(now: number) {
      frame = requestAnimationFrame(run)
      if (now - last < 32) return
      clock.current += Math.min(now - last, 100) / 1000
      last = now
      draw()
    }
    const resized = new ResizeObserver(draw)
    resized.observe(canvas)
    if (!still()) frame = requestAnimationFrame(run)
    return () => { cancelAnimationFrame(frame); resized.disconnect() }
  }, [colours])
  return <canvas ref={ref} className="masuk-weave" aria-hidden="true" />
}
