import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Client } from '@anansi/contracts';
import { OpenRouterSetup } from '../src/OpenRouterSetup';

const client = {} as unknown as Client;

test('OpenRouter setup: explain step copy and safe initial state', () => {
  const html = renderToStaticMarkup(
    <OpenRouterSetup client={client} workspaceId="ws" onClose={() => {}} onCloudChat={() => {}} />,
  );
  assert.match(html, /Set up OpenRouter/);
  assert.match(html, /Setup makes no inference calls/);
  assert.match(html, /Provider API billing is separate from any ChatGPT subscription/);
  assert.match(html, /never asks for a ChatGPT login/);
  // No key field anywhere in the flow's first render: keys enter
  // only through the native prompt, never a browser input. The
  // explain step has no inputs at all.
  assert.doesNotMatch(html, /type="password"/);
  assert.doesNotMatch(html, /<input/);
  // Continue is disabled until the catalog supplies the endpoint.
  assert.match(html, /<button[^>]*disabled[^>]*>Continue<\/button>/);
  assert.match(html, />Cancel<\/button>/);
});
