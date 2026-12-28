import type { Message } from "../../message"

export const options = {
  "options.documentTitle": "Katip Settings",
  "options.title": "Settings",
  "options.loadFailed": "Couldn’t load your settings. Reload this page to try again.",
  "options.saved": "Saved",
  "options.saveFailed": "Couldn’t save the change. Wait a moment, then try again.",

  "options.general.heading": "General",
  "options.language.label": "Language",
  "options.language.automatic": "Automatic ({language})",
  "options.language.footnote": "Automatic matches your browser’s language.",
  "options.about.heading": "About Katip",
  "options.version.label": "Version",
  "options.version.released": "Released on {date}",
  "options.updates.label": "Updates",
  "options.updates.check": "Check for Updates",
  "options.updates.checking": "Checking…",
  "options.updates.upToDate": "Katip is up to date.",
  "options.updates.available":
    "Version {version} is available. Download it from its release page and load it over this one.",
  "options.updates.openRelease": "Open release page",
  "options.updates.failed": "Couldn’t reach GitHub. Wait a moment, then try again.",
  "options.updates.limited":
    "GitHub is limiting requests from your network for now. Try again after {time}.",
  "options.updates.automatic.label": "Check for updates automatically",
  "options.updates.automatic.description":
    "The first time the side panel opens after the browser starts, Katip asks GitHub for its latest release and tells you if it’s newer. Nothing from Katip is sent.",
  "options.github.label": "GitHub",
  "options.welcome.label": "Getting started",
  "options.welcome.open": "Show the Tour",

  "options.tabs.heading": "Tabs",
  "options.newTabsOnTop.label": "Show new tabs at the top",
  "options.newTabsOnTop.description":
    "When off, temporary tabs follow the order of Chrome’s tab strip, and new tabs are added at the bottom.",
  "options.collapsedFolders.label": "Show all open tabs in collapsed folders",
  "options.collapsedFolders.description":
    "When off, a collapsed folder shows only its active tab and the tabs you viewed while it was collapsed.",
  "options.syncTabGroups.label": "Sync Spaces with Chrome tab groups",
  "options.syncTabGroups.description":
    "Shows each Space as a tab group in every window. Renaming or recoloring a group doesn’t change the Space and is undone at the next sync. While syncing, folders can’t contain other folders.",
  "options.backgroundTabNotices.label": "Tell of tabs opened in the background",
  "options.backgroundTabNotices.description":
    "When a link opens a tab behind the page you’re on, as with ⌘-click, a notice shows at the top right of the page. Click it to switch to the tab. Turning this on asks for access to all sites, which the notice needs to show on any page.",
  "options.backgroundTabNotices.denied": "Access to all sites wasn’t allowed, so this stays off.",
  "options.splitView.label": "Split view",
  "options.splitView.available": "Available",
  "options.splitView.unavailable": "Not available in this browser (requires Chrome 155 or later)",
  "options.liveFolderNotifications.label": "Notify about new items in live folders",
  "options.liveFolderNotifications.description":
    "Shows important mail in Gmail live folders and new items in GitHub live folders as system notifications.",
  "options.liveFolderNotifications.footnote":
    "Turning this on asks for permission to show notifications. Turning it off removes the permission.",
  "options.liveFolderNotifications.denied": "Permission to show notifications wasn’t allowed.",

  "options.sound.heading": "Sound",
  "options.sound.sites.heading": "Sites that play on another speaker",
  "options.sound.empty": "No site plays on another speaker yet.",
  "options.sound.intro":
    "To choose a speaker for a site, right-click one of its tabs in the sidebar and choose “Sound Settings…”. Speakers chosen for a single tab aren’t listed here; they last until the tab closes.",
  "options.sound.defaultOutput": "System default",
  "options.sound.remove": "Remove",
  "options.sound.removeLabel": "Remove the speaker of {site}",
  "options.autoArchive.heading": "Archive",
  "options.autoArchive.label": "Archive inactive tabs automatically",
  "options.autoArchive.idleTime.label": "Archive after",
  "options.autoArchive.footnote":
    "Temporary tabs you haven’t viewed for this long are closed and saved to the archive, where you can reopen them later. Pinned tabs, Favorites, tabs playing audio, and the tab you’re viewing are never closed.",

  "options.spotlight.heading": "Command Palette",
  "options.spotlight.size.label": "Size",
  "options.spotlight.size.Compact": "Compact",
  "options.spotlight.size.Normal": "Normal",
  "options.spotlight.size.Large": "Large",
  "options.spotlight.size.footnote":
    "Takes effect the next time the Command Palette opens. Compact shows the search field alone until you type, then opens out.",
  "options.spotlight.position.label": "Position",
  "options.spotlight.position.description":
    "Where the Command Palette opens over the browser window.",
  "options.spotlight.position.value": "{across}% across, {down}% down",
  "options.spotlight.position.set": "Set Position…",
  "options.spotlight.position.reset": "Reset Position",
  "options.spotlight.position.dialogLabel": "Command Palette Position",
  "options.spotlight.position.hint":
    "Drag the Command Palette or move it with the arrow keys. Press Esc to cancel.",
  "options.spotlight.position.done": "Done",
  "options.spotlight.history.label": "Search browsing history too",
  "options.spotlight.history.footnote":
    "Turning this on asks for permission to read your browsing history. Turning it off removes the permission.",
  "options.spotlight.history.denied": "Access to browsing history wasn’t allowed.",

  "options.spotlight.bangs.label": "Search sites with bangs",
  "options.spotlight.bangs.footnote":
    "Type ! and a site’s shortcut in the Command Palette to search that site, such as !gh katip for GitHub or !w for Wikipedia. The shortcuts are Kagi’s bangs, as Helium ships them. Commands below with a keyword are suggested first.",
  "options.commands.heading": "Commands",
  "options.commands.footnote":
    "These commands are listed among the commands in the Command Palette. Give one a keyword to run it by typing ! and the keyword. Put %s in its URL to search for what you type after the keyword.",
  "options.commands.add": "Add Command",
  "options.commands.restoreDefaults": "Restore Default Commands",
  "options.commands.edit": "Edit",
  "options.commands.remove": "Remove",
  "options.commands.editLabel": "Edit {title}",
  "options.commands.removeLabel": "Remove {title}",
  "options.commands.save": "Save",
  "options.commands.newHeading": "New Command",
  "options.commands.editHeading": "Edit Command",
  "options.commands.field.site": "Find a Site",
  "options.commands.field.sitePlaceholder": "GitHub, YouTube, MDN…",
  "options.commands.field.siteDescription": "Fills in a search of the site from the list of bangs.",
  "options.commands.noSites": "No matching sites",
  "options.commands.field.title": "Name",
  "options.commands.field.url": "URL",
  "options.commands.field.urlDescription": "Put %s where what you type after the keyword goes.",
  "options.commands.field.keyword": "Keyword",
  "options.commands.field.keywordDescription":
    "Can be left out for a command that only opens a page.",
  "options.commands.searchTitle": "Search {site}",
  "options.commands.problem.titleMissing": "Enter a name.",
  "options.commands.problem.urlInvalid": "Enter a web address, such as https://example.com/.",
  "options.commands.problem.keywordInvalid": "Use a keyword without spaces or !.",
  "options.commands.problem.keywordMissing":
    "A command that searches needs a keyword to type the search after.",
  "options.commands.problem.keywordTaken": "Another command has this keyword.",

  "options.shortcuts.heading": "Shortcuts",
  "options.shortcuts.intro": "Keys are assigned on Chrome’s extension shortcuts page.",
  "options.shortcuts.open": "Edit in Chrome",
  "options.shortcuts.openFailed": "Couldn’t open Chrome’s shortcuts page.",
  "options.shortcuts.notSet": "Not set",
  "options.shortcuts.openAndMove.heading": "Open and move",
  "options.shortcuts.currentTab.heading": "Current tab",
  "options.shortcuts.copy.footnote":
    "A copy shortcut does nothing while it’s off. To use its key for something else, remove the key on Chrome’s shortcuts page.",
  "options.commands.openSidePanel": "Open the side panel",
  "options.commands.openSpotlight": "Open the Command Palette",
  "options.commands.editCurrentUrl": "Edit the current tab’s address",
  "options.commands.openTabSwitcher": "Open the tab switcher",
  "options.commands.nextTabInSpace": "Next tab in the Space",
  "options.commands.previousTabInSpace": "Previous tab in the Space",
  "options.commands.togglePin": "Pin or unpin the tab",
  "options.commands.copyUrl": "Copy URL",
  "options.commands.copyMarkdownLink": "Copy URL as a Markdown link",

  "options.screenshots.heading": "Screenshots",
  "options.screenshots.copy.label": "Copy each screenshot to the clipboard",
  "options.screenshots.copy.description":
    "Copies a screenshot to the clipboard the moment it’s taken, ready to paste.",
  "options.screenshots.openEditor.label": "Open each screenshot to edit",
  "options.screenshots.openEditor.description":
    "Opens a screenshot on the Media page once it’s taken. When this is off, the notice on the page has a button to open it.",
  "options.screenshots.pageText.label": "Keep the page’s text",
  "options.screenshots.pageText.description":
    "Keeps the text shown on the screen, the selected text and the links with each screenshot, to search for it by later. They stay on this device.",
  "options.data.heading": "Data",
  "options.data.export.label": "Export your data",
  "options.data.export.button": "Export",
  "options.data.export.footnote":
    "Saves your Spaces, pinned tabs, open tabs, Favorites, and settings as a JSON file. Your GitHub token and archived tabs aren’t included.",
  "options.data.exported": "Exported",
  "options.data.exportFailed": "Couldn’t export your data. Wait a moment, then try again.",

  "options.data.import.heading": "Import",
  "options.data.import.arc.label": "Import from Arc",
  "options.data.import.arc.description":
    "Adds your Arc Spaces with their pinned tabs, folders, and split views, and your Favorites.",
  "options.data.import.arc.file": "Arc’s sidebar file",
  "options.data.import.katip.label": "Import a Katip file",
  "options.data.import.katip.description":
    "Adds the Spaces, pinned tabs, and Favorites from a file exported from Katip.",
  "options.data.import.katip.file": "Katip export file",
  "options.data.import.choose": "Choose File…",
  "options.data.import.footnote":
    "The file is read on this device and never leaves your browser. Imported Spaces are added after yours, and nothing you have now is changed or removed.",
  "options.data.import.arcLocation.heading": "Where to find Arc’s file",
  "options.data.import.arcLocation.mac": "macOS",
  "options.data.import.arcLocation.macTip": "In the file dialog, press ⌘⇧G and paste this path.",
  "options.data.import.arcLocation.windows": "Windows",
  "options.data.import.arcLocation.windowsTip":
    "In the folder under Packages whose name starts with TheBrowserCompany.Arc_.",
  "options.data.import.arc.spaces": "Spaces to import",
  "options.data.import.arc.untitledSpace": "Untitled Space",
  "options.data.import.arc.profile.default": "Default profile",
  "options.data.import.arc.profile.other": "Other profile",
  "options.data.import.arc.arrangement": "How to add them",
  "options.data.import.arc.separate.label": "Separate Spaces",
  "options.data.import.arc.separate.description": "Each Arc Space becomes a Space of its own.",
  "options.data.import.arc.combined.label": "Combine into one Space",
  "options.data.import.arc.combined.description":
    "Adds one Space named {name}, with a folder for each Arc Space. If you already have a Space named {name}, the new one gets a number.",
  "options.data.import.preview.arcHeading": "Ready to import from Arc",
  "options.data.import.preview.katipHeading": "Ready to import a Katip file",
  "options.data.import.preview.added": "To be added",
  "options.data.import.preview.adjusted": "Changed to fit Katip",
  "options.data.import.preview.leftOut": "Not imported",
  "options.data.import.preview.spaces": { one: "{count} Space", other: "{count} Spaces" },
  "options.data.import.preview.pins": { one: "{count} pinned tab", other: "{count} pinned tabs" },
  "options.data.import.preview.folders": { one: "{count} folder", other: "{count} folders" },
  "options.data.import.preview.splits": {
    one: "{count} split view",
    other: "{count} split views",
  },
  "options.data.import.preview.liveFolders": {
    one: "{count} live folder",
    other: "{count} live folders",
  },
  "options.data.import.preview.favorites": { one: "{count} Favorite", other: "{count} Favorites" },
  "options.data.import.preview.siteCommands": { one: "{count} command", other: "{count} commands" },
  "options.data.import.preview.flattenedFolders": {
    one: "{count} folder is nested deeper than Katip allows, so its contents go into the folder above it.",
    other:
      "{count} folders are nested deeper than Katip allows, so their contents go into the folder above them.",
  },
  "options.data.import.preview.widerSplits": {
    one: "{count} split view has more than two tabs. The first two stay split, and the rest become pinned tabs right after them.",
    other:
      "{count} split views have more than two tabs. In each, the first two stay split, and the rest become pinned tabs right after them.",
  },
  "options.data.import.preview.temporaryTabs": {
    one: "{count} unpinned tab, as unpinned tabs are temporary",
    other: "{count} unpinned tabs, as unpinned tabs are temporary",
  },
  "options.data.import.preview.siteCommandsAlreadyThere": {
    one: "{count} command that is already here, or whose keyword another command has",
    other: "{count} commands that are already here, or whose keyword another command has",
  },
  "options.data.import.preview.nonWebLinks": {
    one: "{count} tab that isn’t a web page, as only http and https addresses are imported",
    other: "{count} tabs that aren’t web pages, as only http and https addresses are imported",
  },
  "options.data.import.preview.unsupportedItems": {
    one: "{count} item Katip has nothing like, such as a note or an easel",
    other: "{count} items Katip has nothing like, such as notes and easels",
  },
  "options.data.import.preview.settings": "The file’s settings. Yours stay as they are.",
  "options.data.import.preview.nothing": "There’s nothing in this file to import.",
  "options.data.import.preview.noneChosen": "Choose at least one Space to import.",
  "options.data.import.preview.addOnly":
    "Only new Spaces are added. None of your Spaces are renamed, merged into, or removed.",
  "options.data.import.addFavorites.label": "Add to Favorites",
  "options.data.import.addFavorites.description":
    "Each Space gets its own Favorites from the file, closed until you open them. In a file from before each Space had its own, every Space gets them all.",
  "options.data.import.addFavorites.descriptionByProfile":
    "Each Space gets the Favorites of its Arc profile, closed until you open them.",
  "options.data.import.confirm": "Import",
  "options.data.import.cancel": "Cancel",
  "options.data.import.problem.notArc":
    "This isn’t Arc’s sidebar file. Choose StorableSidebar.json.",
  "options.data.import.problem.katipFileChosen":
    "This is a file exported from Katip. Use Import a Katip file instead.",
  "options.data.import.problem.notKatip": "This isn’t a file exported from Katip.",
  "options.data.import.problem.arcFileChosen":
    "This is Arc’s sidebar file. Use Import from Arc instead.",
  "options.data.import.problem.newerVersion":
    "This file was exported from a newer version of Katip. Update Katip, then try again.",
  "options.data.import.problem.malformed": "This Katip file is damaged and can’t be read.",
  "options.data.import.problem.unreadable": "Couldn’t read the file.",
  "options.data.import.problem.unavailable":
    "Couldn’t prepare the import. Wait a moment, then try again.",
  "options.data.imported": "Imported",
  "options.data.importFailed":
    "Couldn’t finish the import. Any Spaces added before it stopped are kept.",
} as const satisfies Readonly<Record<`options.${string}`, Message>>
