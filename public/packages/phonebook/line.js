// a line, opened from .inbox: what you and one friend have sent each other
import {cssURL, el} from "./box.js"
import {findPhonebook, hiveFor, markSeen, myId, putOnLine} from "./lib.js"

const WHEN = new Intl.DateTimeFormat(undefined, {
	day: "numeric",
	month: "short",
	hour: "numeric",
	minute: "2-digit",
})

const docHref = url => `#doc=${url.replace(/^automerge:/, "")}`

function item(entry, mine, theirName) {
	const what = entry.url
		? el("a", {className: "phonebook-line-doc", href: docHref(entry.url)}, entry.title || "a doc")
		: el("p", {className: "phonebook-line-text"}, entry.text ?? "")
	if (entry.url) {
		what.addEventListener("click", event => {
			if (!window.patchwork?.open) return
			event.preventDefault()
			window.patchwork.open(entry.url)
		})
	}
	const who = mine ? "you" : theirName
	const when = el("time", {dateTime: new Date(entry.at).toISOString()}, `${who}, ${WHEN.format(entry.at)}`)
	const li = el("li", {}, what, when)
	if (mine) li.dataset.mine = ""
	return li
}

export function LineView(handle, element) {
	const hive = hiveFor(element)
	const root = el("div", {className: "phonebook-line"})
	const heading = el("h1", {}, "line")
	const list = el("ol", {className: "phonebook-line-items"})
	const note = el("textarea", {placeholder: "write a note", rows: 2})
	note.setAttribute("aria-label", "a note")
	const send = el("button", {type: "submit", className: "phonebook-primary", disabled: true}, "send")
	const problem = el("p", {className: "phonebook-problem", role: "alert"})
	const form = el("form", {className: "phonebook-line-note"}, note, el("div", {className: "phonebook-row"}, problem, send))
	root.append(heading, form, list)
	element.append(root)
	// box.js puts the styles in the page; a view in a shadow root needs its own
	if (element.getRootNode() !== document) {
		root.before(el("link", {rel: "stylesheet", href: cssURL.href}))
	}

	if (!hive) {
		problem.textContent = "this site has no keyhive"
		note.disabled = true
		return () => element.replaceChildren()
	}

	const me = myId(hive)
	let phonebook
	const them = () => handle.doc()?.people?.find(id => id !== me)
	const contact = () => phonebook?.doc()?.contacts?.[them()]

	const render = () => {
		const doc = handle.doc()
		const name = contact()?.name ?? "someone"
		heading.textContent = name
		const items = [...(doc?.items ?? [])].reverse()
		list.replaceChildren(
			...(items.length
				? items.map(entry => item(entry, entry.from === me, name))
				: [el("li", {className: "phonebook-empty"}, `nothing yet. send ${name} a doc with the bee, or a note here`)]),
		)
		if (phonebook && them() && document.visibilityState === "visible") markSeen(phonebook, them(), doc, me)
	}

	note.addEventListener("input", () => (send.disabled = !note.value.trim()))
	note.addEventListener("keydown", event => {
		if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) form.requestSubmit()
	})
	form.addEventListener("submit", async event => {
		event.preventDefault()
		const text = note.value.trim()
		if (!text) return
		send.disabled = true
		problem.textContent = ""
		try {
			await putOnLine(element, hive, handle.url, {text})
			note.value = ""
		} catch (error) {
			problem.textContent = error?.message ?? String(error)
			send.disabled = false
		}
	})

	let gone = false
	handle.on("change", render)
	document.addEventListener("visibilitychange", render)
	findPhonebook(element).then(found => {
		if (gone) return
		phonebook = found
		phonebook.on("change", render)
		render()
	})
	render()

	return () => {
		gone = true
		handle.off("change", render)
		phonebook?.off("change", render)
		document.removeEventListener("visibilitychange", render)
		element.replaceChildren()
	}
}
