import { commands, ExtensionContext, languages, workspace } from 'vscode';
import { GodotXMLHoverProvider } from './hover_provider';
import { GodotXMLCache } from './xml_cache';
import { GodotXMLWatcher } from './xml_watcher';
import { DocsParser } from './docs_parser';
import followLink from './follow_link';

export function activate(context: ExtensionContext) {

	const xmlCache = new GodotXMLCache();
	const docsParser = new DocsParser(() => xmlCache.getClassnames());
	const xmlWatcher = new GodotXMLWatcher((file, exists) => xmlCache.updateXML(file, exists));

	context.subscriptions.push(xmlWatcher);

	commands.registerCommand(
		'godot-hover-docs.followLink',
		async ({ classname, symbol, kind }) => followLink(classname, symbol, kind)
	);

	languages.registerHoverProvider(
		[{ language: "cpp" }],
		new GodotXMLHoverProvider(docsParser, classname => xmlCache.findXML(classname)),
	);

	workspace.onDidChangeWorkspaceFolders(() => xmlWatcher.recreateWatcher());
}

export function deactivate() { }
