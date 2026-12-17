// a plain box that opens from a button, and the bits both boxes are made of
export const cssURL = new URL("./styles.css", import.meta.url)
if (!document.querySelector(`link[href="${cssURL.href}"]`)) {
	const link = document.createElement("link")
	link.rel = "stylesheet"
	link.href = cssURL.href
	document.head.append(link)
}

const GAP = 6
const MARGIN = 8

export function el(tag, props = {}, ...children) {
	const node = document.createElement(tag)
	Object.assign(node, props)
	node.append(...children.filter(child => child != null))
	return node
}

export function icon(svg) {
	const span = el("span", {className: "phonebook-icon"})
	span.innerHTML = svg
	return span
}

// a little rolodex, cards fanned round the drum, the front one smiling
const CARD = `<rect x="7.5" y="4" width="9" height="11" rx="1.2" fill="var(--phonebook-sheet, transparent)"`
export const ROLODEX = `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${CARD} transform="rotate(-38 12 15.5)"/>${CARD} transform="rotate(38 12 15.5)"/>${CARD} transform="rotate(-19 12 15.5)"/>${CARD} transform="rotate(19 12 15.5)"/>${CARD}/><path d="M10.3 8.3v.8M13.7 8.3v.8M10.6 11q1.4 1.2 2.8 0"/><rect x="3.5" y="14" width="17" height="4" rx="2" fill="var(--phonebook-sheet, transparent)"/><path d="M7 18v3.2M17 18v3.2M5 21.2h14"/></svg>`

export const BEE = `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="6.8" cy="9.6" rx="3.4" ry="2.1" transform="rotate(-28 6.8 9.6)"/><ellipse cx="17.2" cy="9.6" rx="3.4" ry="2.1" transform="rotate(28 17.2 9.6)"/><path d="M10.9 4.3 9.6 2.2M13.1 4.3l1.3-2.1"/><circle cx="12" cy="6.2" r="2"/><ellipse cx="12" cy="14.6" rx="4" ry="5.6" fill="var(--phonebook-sheet, transparent)"/><path d="M8.3 12.6h7.4M8.2 16.2h7.6M12 20.2v1.8"/></svg>`

const LINE = `viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"`
const PAPER = `fill="var(--phonebook-sheet, transparent)"`

// the three cats share a head and whiskers
const HEAD = `<path d="M5 10 5.4 3.6l4.2 2.8q2.4-.7 4.8 0l4.2-2.8.4 6.4c0 4.5-3 6.8-7 6.8S5 14.5 5 10Z" ${PAPER}/><path d="M11.4 12.9h1.2l-.6.6z"/>`
const WHISKERS = `<path d="M2.4 12.2l3 .4M2.7 14.5l2.8-.5M21.6 12.2l-3 .4M21.3 14.5l-2.8-.5"/>`

/** can't see: a cat with its paws over its eyes */
export const HIDER = `<svg ${LINE}>${HEAD}${WHISKERS}<path d="M10.8 14.6q.6.5 1.2 0 .6.5 1.2 0"/><path d="M6.2 11.8 4.4 16.8a1.45 1.45 0 0 0 2.6 1L8.8 13ZM17.8 11.8l1.8 5a1.45 1.45 0 0 1-2.6 1L15.2 13Z" ${PAPER}/><ellipse cx="9.3" cy="10.4" rx="2.9" ry="2.3" ${PAPER}/><ellipse cx="14.7" cy="10.4" rx="2.9" ry="2.3" ${PAPER}/><path d="M8.3 8.3v1.1M10.3 8.3v1.1M13.7 8.3v1.1M15.7 8.3v1.1"/></svg>`

/** can see: a cat reading a little book */
export const READER = `<svg ${LINE}>${HEAD}${WHISKERS}<path d="M9.4 9.8v.9M14.6 9.8v.9"/><path d="M12 16.2q-3-1.4-6.5-.6v5q3.5-.8 6.5.6 3-1.4 6.5-.6v-5q-3.5-.8-6.5.6Z" ${PAPER}/><path d="M12 16.2v5"/></svg>`

/** can edit: a cat with a little pencil */
export const CAT = `<svg ${LINE}>${HEAD}${WHISKERS}<path d="M9.4 9.8v.9M14.6 9.8v.9M10.8 14.6q.6.5 1.2 0 .6.5 1.2 0"/><g transform="rotate(-35 16 19.5)"><path d="M13.8 18.3h6.4v2.4h-6.4l-2-1.2Z" ${PAPER}/><path d="M13.8 18.3v2.4M18.8 18.3v2.4"/></g></svg>`

const SVG = "http://www.w3.org/2000/svg"
const svg = (tag, attrs = {}) => {
	const node = document.createElementNS(SVG, tag)
	for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value)
	return node
}

let outlines = 0
const TAPE = "FRAGILE\u2003\u2003".repeat(12)

/**
 * The sheet behind a box: a wobbly wire bent round it, overshooting where it
 * starts and frayed at the end, with packing tape stuck across. Redrawn when
 * the box changes size; returns a disconnect.
 */
function outline(box) {
	const id = `phonebook-outline-${++outlines}`
	const seed = Math.random() * 1000
	const sheet = svg("path", {class: "phonebook-sheet"})
	const wire = svg("path", {class: "phonebook-line"})
	const clip = svg("path")
	const tape = svg("g", {"clip-path": `url(#${id}-clip)`})
	const strip = svg("g", {filter: `url(#${id}-crinkle)`})
	const band = svg("rect", {class: "phonebook-tape", height: 24})
	const shine = svg("rect", {fill: `url(#${id}-shine)`, height: 24})
	const words = svg("text", {class: "phonebook-tape-words", "text-anchor": "middle", "dominant-baseline": "central"})
	words.textContent = TAPE
	strip.append(band, shine, words)
	tape.append(strip)

	const defs = svg("defs")
	defs.innerHTML = `
		<clipPath id="${id}-clip"></clipPath>
		<filter id="${id}-crinkle" x="-5%" y="-50%" width="110%" height="200%">
			<feTurbulence type="fractalNoise" baseFrequency="0.05 0.3" numOctaves="2" seed="${Math.round(seed)}"/>
			<feDisplacementMap in="SourceGraphic" scale="1.5"/>
		</filter>
		<linearGradient id="${id}-shine" x1="0" y1="0" x2="0" y2="1">
			<stop offset="0" stop-color="#fff" stop-opacity="0.35"/>
			<stop offset="0.18" stop-color="#fff" stop-opacity="0"/>
			<stop offset="0.7" stop-color="#fff" stop-opacity="0.08"/>
			<stop offset="0.85" stop-color="#000" stop-opacity="0.06"/>
			<stop offset="1" stop-color="#000" stop-opacity="0.12"/>
		</linearGradient>`
	defs.firstElementChild.append(clip)

	const root = svg("svg", {class: "phonebook-outline", "aria-hidden": "true"})
	root.append(defs, sheet, tape, wire)
	box.prepend(root)

	const draw = () => {
		const w = box.offsetWidth
		const h = box.offsetHeight
		if (!w || !h) return
		const inset = 3
		const r = 8
		const top = w - 2 * inset - 2 * r
		const side = h - 2 * inset - 2 * r
		const arc = (Math.PI * r) / 2
		const length = 2 * (top + side) + 4 * arc
		// clockwise from the top left, after its corner
		const at = t => {
			t = ((t % length) + length) % length
			const corner = (cx, cy, from) => {
				const a = from + (t / arc) * (Math.PI / 2)
				return {x: cx + r * Math.cos(a), y: cy + r * Math.sin(a), nx: Math.cos(a), ny: Math.sin(a)}
			}
			const l = inset + r
			const ri = w - inset - r
			const b = h - inset - r
			if (t < top) return {x: l + t, y: inset, nx: 0, ny: -1}
			if ((t -= top) < arc) return corner(ri, l, -Math.PI / 2)
			if ((t -= arc) < side) return {x: w - inset, y: l + t, nx: 1, ny: 0}
			if ((t -= side) < arc) return corner(ri, b, 0)
			if ((t -= arc) < top) return {x: ri - t, y: h - inset, nx: 0, ny: 1}
			if ((t -= top) < arc) return corner(l, b, Math.PI / 2)
			if ((t -= arc) < side) return {x: inset, y: b - t, nx: -1, ny: 0}
			t -= side
			return corner(l, l, Math.PI)
		}
		// waves that fit the loop a whole number of times, so it closes clean
		const waves = [
			[Math.max(1, Math.round(length / 160)), 1.4],
			[Math.max(1, Math.round(length / 70)), 0.7],
		]
		const wobble = t =>
			waves.reduce((sum, [k, amp], i) => sum + amp * Math.sin((2 * Math.PI * k * t) / length + seed * (i + 1)), 0)
		const point = (t, drift = 0) => {
			const p = at(t)
			const o = wobble(t) + drift
			return [p.x + p.nx * o, p.y + p.ny * o]
		}
		const step = 4
		const loop = []
		for (let t = 0; t < length; t += step) loop.push(point(t))
		const closed = `M${loop.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L")}Z`
		sheet.setAttribute("d", closed)
		clip.setAttribute("d", closed)

		// the wire starts on the bottom edge, goes all the way round and a bit
		// past itself, wandering off the line before it frays
		const start = top + arc + side + arc + Math.min(top, 36)
		const over = 22
		const line = []
		for (let t = 0; t <= length + over; t += step) {
			const past = Math.max(0, t - length)
			line.push(point(start + t, (past / over) ** 2 * 5))
		}
		const [ex, ey] = line.at(-1)
		const [px, py] = line.at(-2)
		const angle = Math.atan2(ey - py, ex - px)
		const fray = [-0.6, 0.1, 0.7]
			.map((spread, i) => {
				const a = angle + spread
				const n = 3 + i
				return `M${ex.toFixed(1)} ${ey.toFixed(1)}l${(Math.cos(a) * n).toFixed(1)} ${(Math.sin(a) * n).toFixed(1)}`
			})
			.join("")
		wire.setAttribute("d", `M${line.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L")}${fray}`)

		// tape across the middle, wider than the box so it runs off both sides
		const span = Math.hypot(w, h) + 40
		for (const node of [band, shine]) {
			node.setAttribute("x", w / 2 - span / 2)
			node.setAttribute("y", h / 2 - 12)
			node.setAttribute("width", span)
		}
		words.setAttribute("x", w / 2)
		words.setAttribute("y", h / 2 + 0.5)
		strip.setAttribute("transform", `rotate(-14 ${w / 2} ${h / 2})`)
	}

	const observer = new ResizeObserver(draw)
	observer.observe(box)
	draw()
	return () => observer.disconnect()
}

/**
 * A button that opens a box. `fill(box)` builds the box's contents each time
 * it opens and may return a cleanup.
 */
export function boxButton({label, svg, className, fill}) {
	const button = el("button", {
		className: `phonebook-button ${className ?? ""}`,
		type: "button",
		title: label,
	})
	button.setAttribute("aria-label", label)
	button.setAttribute("aria-haspopup", "dialog")
	button.append(icon(svg))

	let box
	let cleanup
	let unoutline

	const place = () => {
		if (!box) return
		const anchor = button.getBoundingClientRect()
		const size = box.getBoundingClientRect()
		const below = anchor.bottom + GAP
		const above = below + size.height + MARGIN > window.innerHeight
		// pinned by the edge nearest the button, so growing (a pasted card)
		// pushes away from it rather than off the screen
		if (above) {
			box.style.top = "auto"
			box.style.bottom = `${Math.max(MARGIN, window.innerHeight - anchor.top + GAP)}px`
		} else {
			box.style.bottom = "auto"
			box.style.top = `${below}px`
		}
		// line up with whichever edge of the button has room
		const fromLeft = anchor.left
		const fromRight = anchor.right - size.width
		const preferred = fromLeft + size.width + MARGIN > window.innerWidth ? fromRight : fromLeft
		const left = Math.max(MARGIN, Math.min(preferred, window.innerWidth - size.width - MARGIN))
		box.style.left = `${left}px`
		// grow out of the button
		const originX = anchor.left + anchor.width / 2 - left
		box.style.transformOrigin = `${originX}px ${above ? "100%" : "0"}`
		box.dataset.placed = ""
	}

	const onPointer = event => {
		if (box?.contains(event.target) || button.contains(event.target)) return
		close()
	}
	const onKey = event => {
		if (event.key === "Escape") close()
	}

	function open() {
		box = el("div", {className: "phonebook-box"})
		box.setAttribute("role", "dialog")
		box.setAttribute("aria-label", label)
		document.body.append(box)
		unoutline = outline(box)
		cleanup = fill(box, {place, close})
		place()
		button.setAttribute("aria-expanded", "true")
		document.addEventListener("pointerdown", onPointer, true)
		document.addEventListener("keydown", onKey)
		window.addEventListener("resize", place)
	}

	function close() {
		if (!box) return
		cleanup?.()
		unoutline?.()
		box.remove()
		box = undefined
		button.setAttribute("aria-expanded", "false")
		document.removeEventListener("pointerdown", onPointer, true)
		document.removeEventListener("keydown", onKey)
		window.removeEventListener("resize", place)
		button.focus()
	}

	button.addEventListener("click", () => (box ? close() : open()))
	return {button, close}
}

let pickers = 0

/**
 * Pictures to pick one of, as radios. `choices` is [value, words, svg];
 * values in `off` can't be picked. the fieldset gets a `value` you can read
 * and set.
 */
export function picker(choices, labelledBy, {off = []} = {}) {
	const name = `phonebook-pick-${++pickers}`
	const inputs = choices.map(([value, words]) => {
		const input = el("input", {type: "radio", name, value, disabled: off.includes(value)})
		input.setAttribute("aria-label", words)
		return input
	})
	const group = el(
		"fieldset",
		{className: "phonebook-picker"},
		...choices.map(([, words, svg], i) => el("label", {title: words}, inputs[i], icon(svg))),
	)
	group.setAttribute("aria-labelledby", labelledBy)
	Object.defineProperty(group, "value", {
		get: () => inputs.find(input => input.checked)?.value,
		set: value => inputs.forEach(input => (input.checked = input.value === value)),
	})
	return group
}

/** the box's top line: a title, and one small action on the right */
export function head(title, action) {
	return el("div", {className: "phonebook-head"}, el("h2", {}, title), action)
}

/**
 * a box's `fill` for once `ready` (the keyhive, say) has settled:
 * `build(box, value, ctx)` when it gave something, `missing` when it gave
 * nothing, and a word while it's still deciding
 */
export function fillWhen(ready, title, missing, build) {
	let settled = false
	let value
	ready.then(found => {
		settled = true
		value = found
	})
	return (box, ctx) => {
		if (settled && value) return build(box, value, ctx)
		const top = head(title)
		const note = el("p", {className: "phonebook-empty"}, settled ? missing : "looking for keyhive…")
		box.append(top, note)
		if (settled) return
		let gone = false
		let cleanup
		ready.then(found => {
			if (gone) return
			if (found) {
				top.remove()
				note.remove()
				cleanup = build(box, found, ctx)
			} else note.textContent = missing
			ctx.place()
		})
		return () => {
			gone = true
			cleanup?.()
		}
	}
}

/**
 * copy text, saying so on the button for a moment. `text` may be a promise
 * (a card the worker is still making): a ClipboardItem takes it, so the copy
 * keeps the click's permission while it waits
 */
export async function copy(button, text) {
	const label = button.textContent
	// so the button doesn't jump when its label changes
	button.style.minWidth = `${button.offsetWidth}px`
	try {
		if (typeof text === "string") await navigator.clipboard.writeText(text)
		else {
			const blob = Promise.resolve(text).then(text => new Blob([text], {type: "text/plain"}))
			await navigator.clipboard.write([new ClipboardItem({"text/plain": blob})])
		}
		button.textContent = "copied"
	} catch {
		button.textContent = "couldn't copy"
	}
	setTimeout(() => (button.textContent = label), 1200)
}
