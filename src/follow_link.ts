import { commands, SymbolInformation, SymbolKind, window, workspace } from "vscode";
import { extSettings } from "./settings";

async function followLink(classname: string, symbol: string, kind: SymbolKind) {

    // No follow links when working on GDExtension
    if (extSettings.isGdExtension()) {
        return;
    }

    const symbols = (await commands.executeCommand<SymbolInformation[]>('vscode.executeWorkspaceSymbolProvider', symbol)) ?? [];

    const matchesKind = (filter: SymbolKind, actual: SymbolKind) => {
        // Normalize some symbol kinds.
        switch (actual) {
            case SymbolKind.Function:
                actual = SymbolKind.Method;
                break;
            case SymbolKind.Field:
                actual = SymbolKind.Property;
                break;
            case SymbolKind.Constructor:
                actual = SymbolKind.Class;
                break;
        }

        if (filter === SymbolKind.Class) {
            // We're going to show the constructor, which is a method.
            filter = SymbolKind.Method;
        }

        return filter === actual;
    };

    // TODO: Could be cool to include the getter/setter functions when we're following a link to a property.
    const candidates = symbols.filter(sym => {
        if (sym.containerName !== classname) { return false; }
        //if (sym.name.endsWith('(declaration)')) { return false; }
        if (!matchesKind(kind, sym.kind)) { return false; }

        // TODO: Try for exact matches as much as possible!
        let nameCheck = symbol;
        if (kind === SymbolKind.Method) {
            nameCheck += '(';
        }

        return sym.name.startsWith(nameCheck);
    });

    const errorMessage = `Could not find link target: ${symbol}`;
    if (candidates.length === 1) {
        // Change current location to the target.
        const location = candidates[0].location;
        const doc = await workspace.openTextDocument(location.uri);
        commands.executeCommand('editor.action.goToLocations', doc.uri, location.range.start, [], 'goto', '');
    } else {
        // Keep current document open but show alternative location choices.
        const ed = window.activeTextEditor;
        if (ed) {
            commands.executeCommand('editor.action.goToLocations', ed.document.uri, ed.selection.active, candidates.map(c => c.location), 'peek', errorMessage);
        } else {
            return window.showErrorMessage(`Could not follow link target ${symbol} because of no active text editor.`);
        }
    }
}

export default followLink;