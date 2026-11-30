import * as fs from 'fs';
import * as vscode from 'vscode';
import { pathToModuleName, pathToUri } from './common';

/**
 * Collection of DMessages that were generated during a single check run.
 */
export class DCollection {
    private readonly modules: Map<string, string> = new Map();   // Map of checked modules names to file paths
    messages: DMessage[] = [];                  // Collection of diagnostic messages from the check run

    public getModules(): ReadonlyMap<string, string> {
        return this.modules;
    }

    public getMessages(): ReadonlyArray<DMessage> {
        return this.messages;
    }

    public addFilePath(filePath: string): void {
        this.modules.set(pathToModuleName(filePath), filePath);
    }

    public addMessage(
        filePath: string,
        range: vscode.Range,
        text: string,
        severity = vscode.DiagnosticSeverity.Error
    ): void {
        this.messages.push(new DMessage(filePath, range, text, severity));
        this.addFilePath(filePath);
    }

    public removeMessage(
        dMessage: DMessage,
    ): void {
        this.messages = this.messages.filter(v => v !== dMessage);
    }

    public addAll(src: DCollection): void {
        src.messages.forEach((msg) => this.messages.push(msg));
        src.modules.forEach((path, mod) => this.modules.set(mod, path));
    }
}

/**
 * Applies all the messages from the given collection.
 * Also removes messages from the checked files if necessary.
 */
export function applyDCollection(dCol: DCollection, dc: vscode.DiagnosticCollection): void {
    const toOpenPath = openDocumentPathResolver();
    // Clear diagnostic for all checked files
    dCol.getModules().forEach((modPath) => dc.delete(pathToUri(toOpenPath(modPath))));
    // Add messages that were found
    const uri2diag = new Map<string, vscode.Diagnostic[]>();
    dCol.getMessages().forEach((d) => {
        const filePath = toOpenPath(d.filePath);
        let list = uri2diag.get(filePath);
        if (!list) {
            list = [];
            uri2diag.set(filePath, list);
        }
        list.push(d.diagnostic);
    });
    uri2diag.forEach((diags, path) => dc.set(pathToUri(path), diags));
}

/**
 * SANY and TLC report canonical paths. When a document is open through a symlink,
 * returns a function mapping a reported path to the open document's path so that
 * diagnostics land on the document the user sees.
 */
function openDocumentPathResolver(): (filePath: string) => string {
    const openPathByRealPath = new Map<string, string>();
    for (const doc of vscode.workspace.textDocuments) {
        if (doc.uri.scheme !== 'file') {
            continue;
        }
        const realPath = tryRealPath(doc.uri.fsPath);
        if (realPath && realPath !== doc.uri.fsPath) {
            openPathByRealPath.set(realPath, doc.uri.fsPath);
        }
    }
    if (openPathByRealPath.size === 0) {
        return (filePath) => filePath;
    }
    return (filePath) => openPathByRealPath.get(tryRealPath(filePath) ?? filePath) ?? filePath;
}

function tryRealPath(filePath: string): string | undefined {
    try {
        return fs.realpathSync(filePath);
    } catch {
        return undefined;
    }
}

/**
 * Adds all diagnostics from one collection to another.
 */
export function addDiagnostics(from: DCollection, to: DCollection): void {
    from.getModules().forEach((modPath) => to.addFilePath(modPath));
    from.getMessages().forEach((msg) =>
        to.addMessage(msg.filePath, msg.diagnostic.range, msg.diagnostic.message, msg.diagnostic.severity)
    );
}

/**
 * A Diagnostic instance linked to the corresponding file.
 */
export class DMessage {
    readonly filePath: string;
    readonly diagnostic: vscode.Diagnostic;
    readonly position: vscode.Position;

    constructor(
        filePath: string,
        range: vscode.Range,
        text: string,
        severity: vscode.DiagnosticSeverity
    ) {
        this.filePath = filePath;
        this.diagnostic = new vscode.Diagnostic(range, text, severity);
        this.position = new vscode.Position(range.start.line, range.start.character);
    }
}
