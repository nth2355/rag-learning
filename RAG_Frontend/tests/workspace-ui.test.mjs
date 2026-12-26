import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

// Render actual components with a supplied context; no browser data or network.
const built = await build({
  stdin: {
    contents: `
      import React from 'react';
      import { renderToStaticMarkup } from 'react-dom/server';
      import { AppContext } from './src/app/context/AppContext';
      import { DocumentScope } from './src/app/components/WorkspaceShell';
      import { CitationLink } from './src/app/components/CitationLink';
      import { Quiz } from './src/app/components/Quiz';
      import { Flashcards } from './src/app/components/Flashcards';
      const context = { workspaceId: 7, workspaceName: 'Biology', documentsList: [
        { document_id: '3', filename: '<script>unsafe</script>.pdf', status: 'ready' },
        { document_id: '9', filename: 'Second.pdf', status: 'ready' }
      ], selectedDocumentIds: [3,9], selectedDoc: 'All', setSelectedDocumentIds() {}, refreshStats() {} };
      export function render(kind, props = {}, override = {}) {
        const Component = { scope: DocumentScope, citation: CitationLink, quiz: Quiz, cards: Flashcards }[kind];
        return renderToStaticMarkup(React.createElement(AppContext.Provider, { value: { ...context, ...override } }, React.createElement(Component, props)));
      }
    `,
    resolveDir: fileURLToPath(new URL("..", import.meta.url)),
    sourcefile: "workspace-ui-fixture.tsx", loader: "tsx",
  },
  bundle: true, write: false, format: "cjs", platform: "node", packages: "external", jsx: "automatic",
  define: { "import.meta.env.VITE_API_URL": '"http://api.test"' },
});
const module = { exports: {} };
new Function("require", "module", "exports", built.outputFiles[0].text)(createRequire(import.meta.url), module, module.exports);
const { render } = module.exports;

test("document scope renders multiple selections and escapes document names", () => {
  const html = render("scope");
  assert.equal((html.match(/checked=""/g) || []).length, 2);
  assert.match(html, /Biology/);
  assert.match(html, /&lt;script&gt;unsafe/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(render("scope", {}, { documentsList: [], selectedDocumentIds: [] }), /Chưa có tài liệu sẵn sàng/);
});

test("deleted citation keeps its snapshot and disables opening", () => {
  const html = render("citation", { citation: { document_id: null, filename: "Old.pdf", page: 2, source_marker: "S1", deleted: true } });
  assert.match(html, /disabled=""/);
  assert.match(html, /Old.pdf/);
  assert.match(html, /Nguồn đã xóa/);
});

test("saved quiz and flashcards restore their learning screens", () => {
  const quiz = render("quiz", { savedSet: { id: 4, scope: "filter", citations: [], items: [{ question: "Stored question", options: ["Alpha", "Beta", "Gamma", "Delta"], correct_index: 0, explanation: "Stored explanation", source_markers: [] }] } });
  assert.match(quiz, /Stored question/);
  assert.match(quiz, /Alpha/);
  const cards = render("cards", { savedSet: { id: 5, scope: "filter", citations: [], cards: [{ front: "Stored front", back: "Stored back", source_markers: [] }] } });
  assert.match(cards, /Stored front/);
  assert.match(cards, /Stored back/);
});
