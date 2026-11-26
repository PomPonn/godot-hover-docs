import { window } from 'vscode';
import { extSettings } from './settings';

// Create output channel if in debug mode.
const output = extSettings.isDebugMode() ? window.createOutputChannel("Godot hover docs") : undefined;

export function writeToOutput(text: string | Object) {
    if (output === undefined) {
        return;
    }

    if (typeof text === "object") {
        output.appendLine(JSON.stringify(text));
    }
    else {
        output.appendLine(text);
    }
    // output.show();
}

export function clearOutput() {
    output?.clear();
}