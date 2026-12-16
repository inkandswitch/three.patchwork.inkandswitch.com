export const PhonebookDatatype = {
	init(doc) {
		doc.title = "Phonebook"
		doc.contacts = {}
	},
	getTitle: doc => doc.title || "Phonebook",
}

// a line: one friendship's two-way list of things sent
export const LineDatatype = {
	init(doc) {
		doc.people = []
		doc.names = {}
		doc.items = []
	},
	// what each of them calls the other, so the same both ways round
	getTitle: doc => {
		const names = Object.values(doc.names ?? {}).filter(name => typeof name === "string")
		return names.length ? names.sort().join(" & ") : "line"
	},
}
