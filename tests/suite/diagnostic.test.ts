import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { DCollection, applyDCollection } from '../../src/diagnostic';

suite('Diagnostics Test Suite', () => {
    let tempDir: string;
    let diagnostics: vscode.DiagnosticCollection;

    setup(() => {
        tempDir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tlaplus-diag-')));
        diagnostics = vscode.languages.createDiagnosticCollection('diagnostic-test');
    });

    teardown(() => {
        diagnostics.dispose();
        fs.rmSync(tempDir, { recursive: true, force: true });
    });

    test('Attaches diagnostics to a document opened through a symlinked directory', async function() {
        const realDir = path.join(tempDir, 'real');
        const linkDir = path.join(tempDir, 'link');
        fs.mkdirSync(realDir);
        try {
            fs.symlinkSync(realDir, linkDir, 'dir');
        } catch (error) {
            const code = (error as NodeJS.ErrnoException).code;
            if (code === 'EPERM' || code === 'EACCES') {
                this.skip();
            }
            throw error;
        }
        const realFile = path.join(realDir, 'Spec.tla');
        const linkFile = path.join(linkDir, 'Spec.tla');
        fs.writeFileSync(realFile, '---- MODULE Spec ----\nFoo == x\n====\n');
        await vscode.workspace.openTextDocument(vscode.Uri.file(linkFile));

        const dCol = new DCollection();
        dCol.addMessage(realFile, new vscode.Range(1, 7, 1, 8), 'Unknown operator: `x\'.');
        applyDCollection(dCol, diagnostics);

        const linkDiags = diagnostics.get(vscode.Uri.file(linkFile));
        assert.strictEqual(linkDiags?.length, 1);
        assert.strictEqual(linkDiags[0].message, 'Unknown operator: `x\'.');
        assert.strictEqual(diagnostics.get(vscode.Uri.file(realFile))?.length ?? 0, 0);
    });
});
