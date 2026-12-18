export const plugins = [
	{
		type: "patchwork:datatype",
		id: "phonebook",
		name: "Phonebook",
		icon: "Phone",
		unlisted: true,
		async load() {
			const {PhonebookDatatype} = await import("./phonebook.js")
			return PhonebookDatatype
		},
	},
	{
		type: "patchwork:datatype",
		id: "phonebook-line",
		name: "Line",
		icon: "Inbox",
		unlisted: true,
		async load() {
			const {LineDatatype} = await import("./phonebook.js")
			return LineDatatype
		},
	},
	{
		type: "patchwork:datatype",
		id: "phonebook-mailbox",
		name: "Mailbox",
		icon: "Mailbox",
		unlisted: true,
		async load() {
			const {MailboxDatatype} = await import("./phonebook.js")
			return MailboxDatatype
		},
	},
	{
		type: "patchwork:tool",
		id: "phonebook-line",
		name: "Line",
		icon: "Inbox",
		supportedDatatypes: ["phonebook-line"],
		async load() {
			const {LineView} = await import("./line.js")
			return LineView
		},
	},
	{
		type: "patchwork:component",
		id: "phonebook-tray",
		name: "Phonebook",
		icon: "Phone",
		tags: ["system-tray"],
		async load() {
			const {PhonebookTray} = await import("./tray.js")
			return PhonebookTray
		},
	},
	{
		type: "patchwork:tool",
		id: "phonebook-share",
		name: "Share",
		icon: "Users",
		tags: ["titlebar-tool"],
		supportedDatatypes: "*",
		forTitleBar: true,
		unlisted: true,
		async load() {
			const {ShareButton} = await import("./share.js")
			return ShareButton
		},
	},
]
