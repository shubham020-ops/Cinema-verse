// Coverflow Drag — Originkit

// Delivered by Originkit · stack: nextjs

// Delivered by Originkit · stack: framer
// Paste into a Framer code component. Property controls included.
import { useEffect, useRef, useState } from "react"
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "framer-motion"

/**
 * Coverflow Drag: a looping fan of portraits. Swipe and the stack slides,
 * cards scaling, dropping and dimming as they leave the centre, then snaps to
 * the nearest one on a spring. Click a side card or use the arrow keys to
 * bring it forward. The centre card wears a thin ring.
 *
 * Based on Coverflow Drag from useLayouts (uselayouts.com), MIT licensed.
 *
 * @framerSupportedLayoutWidth fixed
 * @framerSupportedLayoutHeight fixed
 * @framerIntrinsicWidth 480
 * @framerIntrinsicHeight 320
 */



// Card proportions and motion, all relative to the card so any frame size holds.
const ASPECT = 280 / 380
// Card height (% of frame) the width and spacing are measured against.
const BASE_HEIGHT = 65
const X_STEP = 0.46 // of card width, between neighbours
const Y_STEP = 0.053 // of card height, drop per step
const DRAG_PER_CARD = 1.54 // of X_STEP, pointer travel to move one card
const SCALE_STEP = 0.15
const SPRING = { type: "spring", bounce: 0.3, duration: 0.5 }
// The cards ease toward the pointer over this time constant (s): short enough to stay under the
// finger, long enough to even out uneven pointer samples, which Drag Sensitivity would magnify.
const FOLLOW = 0.04

function __OriginkitBase_CoverflowDrag(props) {
    const { items, cardHeight = 65, cardWidth = 107, spread, gap = 0, radius, dim, ringColor, background, scale = 100, sensitivity = 5.9, style, onActiveChange } = props
    const list = items || []
    const n = list.length
    const reduce = useReducedMotion()

    const rootRef = useRef(null)
    const [frameH, setFrameH] = useState(320)
    useEffect(() => {
        const el = rootRef.current
        if (!el) return
        const update = () => { if (el.clientHeight) setFrameH(el.clientHeight) }
        update()
        if (!window.ResizeObserver) {
            window.addEventListener("resize", update)
            return () => window.removeEventListener("resize", update)
        }
        const ro = new window.ResizeObserver(update)
        ro.observe(el)
        return () => ro.disconnect()
    }, [])

    // Scale sizes everything (cards, spacing, drop, corners) about the centre, so the fan keeps its shape.
    const s = Math.max(0.1, scale / 100)
    // Width, spacing and drop come from a fixed base height, so Card height only stretches the cards
    // up and down instead of resizing the whole fan (that is Scale's job).
    const base = frameH * (BASE_HEIGHT / 100) * s
    const h = Math.round(frameH * (cardHeight / 100) * s)
    // Card Width 100 is the portrait shape the stack was drawn with (280 x 380) at the base height.
    const w = Math.round(base * ASPECT * (cardWidth / 100))
    // Gap adds fixed px between neighbours (scaled with the fan); negative pulls them closer.
    // Kept above 1 px so the drag maths never divides by zero.
    const xStep = Math.max(1, w * X_STEP * spread + gap * s)
    const yStep = base * Y_STEP
    // Sensitivity 5 is the original feel; each 2.5 either way halves or doubles the pointer travel per card.
    const sens = Math.pow(2, (Math.max(0, Math.min(10, sensitivity)) - 5) / 2.5)
    const step = (xStep * DRAG_PER_CARD) / sens

    // Position in cards, not pixels (the original kept pixels): changing Sensitivity, Scale or a card
    // size then keeps the same card in front instead of leaving the stack stopped between two.
    const cx = useMotionValue(0)
    const dragged = useRef(false)
    const pan = useRef({ target: 0, k: 1, raf: 0, last: 0 })

    const stopFollow = () => {
        cancelAnimationFrame(pan.current.raf)
        pan.current.raf = 0
    }
    useEffect(() => () => {
        cancelAnimationFrame(pan.current.raf)
        cx.stop()
    }, [cx])

    const settle = (to) => {
        if (!n) return
        to = Math.round(to)
        onActiveChange?.(((-to % n) + n) % n)
        stopFollow()
        // The spring starts from the speed the cards already have, so letting go carries on without a hitch.
        animate(cx, to, reduce ? { duration: 0 } : SPRING)
    }

    const follow = (now) => {
        const P = pan.current
        // A frame already queued when the drag ended must not pull the cards off their snap.
        if (!P.raf) return
        const dt = P.last ? Math.min((now - P.last) / 1000, 0.05) : 1 / 60
        P.last = now
        const v = cx.get()
        const gap = P.target - v
        if (Math.abs(gap) < 1e-4) {
            cx.set(P.target)
            P.raf = 0
            return
        }
        cx.set(v + gap * (1 - Math.exp(-dt / FOLLOW)))
        P.raf = requestAnimationFrame(follow)
    }

    const onPanStart = () => {
        dragged.current = true
        cx.stop()
        const el = rootRef.current
        // Screen px per layout px, so a drag covers the same cards at any canvas zoom.
        pan.current.k = el && el.offsetWidth ? el.getBoundingClientRect().width / el.offsetWidth || 1 : 1
        pan.current.target = cx.get()
    }

    const onPan = (_, info) => {
        const P = pan.current
        P.target += info.delta.x / P.k / step
        if (reduce) cx.set(P.target)
        else if (!P.raf) {
            P.last = 0
            P.raf = requestAnimationFrame(follow)
        }
    }

    const onPanEnd = (_, info) => {
        const P = pan.current
        settle(Math.round(P.target + (info.velocity.x / P.k / step) * 0.2))
    }

    const distance = (i, x) => {
        let d = i + x
        d = ((d % n) + n) % n
        return d > n / 2 ? d - n : d
    }

    const focus = (i) => {
        if (dragged.current) return
        settle(cx.get() - distance(i, cx.get()))
    }

    const onKeyDown = (e) => {
        const dir = e.key === "ArrowRight" ? -1 : e.key === "ArrowLeft" ? 1 : 0
        if (!dir) return
        e.preventDefault()
        settle(Math.round(cx.get()) + dir)
    }

    return (
        <div
            ref={rootRef}
            tabIndex={0}
            role="region"
            aria-roledescription="carousel"
            aria-label="Movie coverflow"
            onKeyDown={onKeyDown}
            style={{
                position: "relative",
                width: "100%",
                height: "100%",
                ...style,
                overflow: "hidden",
                background,
                userSelect: "none",
            }}
        >
            <motion.div
                onPanStart={onPanStart}
                onPan={onPan}
                onPanEnd={onPanEnd}
                onPointerDown={() => (dragged.current = false)}
                style={{ position: "absolute", inset: 0, cursor: "grab", touchAction: "pan-y" }}
                whileTap={{ cursor: "grabbing" }}
            >
                {list.map((item, i) => (
                    <Card
                        key={i}
                        i={i}
                        item={item}
                        cx={cx}
                        distance={distance}
                        w={w}
                        h={h}
                        xStep={xStep}
                        yStep={yStep}
                        radius={radius * s}
                        dim={dim}
                        ringColor={ringColor}
                        onSelect={() => focus(i)}
                    />
                ))}
            </motion.div>
        </div>
    )
}


function Card({ i, item, cx, distance, w, h, xStep, yStep, radius, dim, ringColor, onSelect }) {
    const d = useTransform(cx, (x) => distance(i, x))
    // The track stays put; each card places itself by its distance from the front.
    const x = useTransform(cx, (v) => distance(i, v) * xStep)
    const y = useTransform(d, (v) => Math.abs(v) * yStep)
    const scale = useTransform(d, (v) => Math.max(0, 1 - Math.abs(v) * SCALE_STEP))
    const zIndex = useTransform(d, (v) => 100 - Math.round(Math.abs(v) * 10))
    // Fade out between two and three steps away, so the wrap never pops.
    const opacity = useTransform(d, (v) => Math.max(0, Math.min(1, 3 - Math.abs(v))))
    const shade = useTransform(d, (v) => Math.min(1, Math.abs(v) * 0.2) * dim)
    const ring = useTransform(d, (v) => Math.max(0, 1 - Math.abs(v) * 2))

    return (
        <motion.div
            onClick={onSelect}
            style={{
                x,
                y,
                scale,
                zIndex,
                opacity,
                position: "absolute",
                top: "50%",
                left: "50%",
                width: w,
                height: h,
                marginTop: -h / 2,
                marginLeft: -w / 2,
                borderRadius: radius,
                overflow: "hidden",
                background: "#1c1c1e",
                boxShadow: "0 24px 48px -12px rgba(0,0,0,0.45)",
            }}
        >
            {item.image && (
                <img
                    src={item.image}
                    alt={item.alt}
                    loading="lazy"
                    decoding="async"
                    draggable={false}
                    style={{
                        width: "100%",
                        height: "100%",
                        objectFit: "cover",
                        // Picks which part of the cover overflow shows, as a share of it, so every step moves the photo.
                        objectPosition: `50% ${50 - (Math.max(-250, Math.min(250, item.offsetY ?? 0)) / 250) * 50}%`,
                        display: "block",
                        pointerEvents: "none",
                    }}
                />
            )}
            <motion.div style={{ opacity: shade, position: "absolute", inset: 0, background: "rgba(0,0,0,0.55)", pointerEvents: "none" }} />
            <motion.div
                style={{
                    opacity: ring,
                    position: "absolute",
                    inset: 0,
                    borderRadius: "inherit",
                    boxShadow: `inset 0 0 0 2px ${ringColor}`,
                    pointerEvents: "none",
                }}
            />
        </motion.div>
    )
}

export default function CoverflowDrag(props) {
    return <__OriginkitBase_CoverflowDrag cardHeight={65} cardWidth={100} spread={1} gap={0} radius={16} dim={1} ringColor="#FFFFFF" background="transparent" scale={100} sensitivity={5} {...props} />
}
