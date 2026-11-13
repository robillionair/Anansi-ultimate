import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import type { AiDiscoveryResponse, ModelRecommendation } from '@anansi/contracts';
import {
  LocalAiSetup,
  choiceKey,
  createProbeGuard,
  diskSummary,
  gpuSummary,
  installedChoices,
  isLowDisk,
  ramSummary,
  suggestInstalledChoice,
  suggestModelToInstall,
  suggestionExplanation,
} from '../src/LocalAiSetup';
import { ChooseAi } from '../src/ChooseAi';
import { ConnectAiFlow } from '../src/ConnectAiFlow';
import { Settings } from '../src/Settings';

const GB = 1024 * 1024 * 1024;

function rec(
  modelTag: string,
  fitLevel: ModelRecommendation['fitLevel'],
  minimumRamBytes: number,
): ModelRecommendation {
  return {
    description: `Synthetic ${modelTag}.`,
    fitLevel,
    minimumRamBytes,
    modelTag,
    parameterSize: '7B',
    quantization: 'Q4_K_M',
  };
}

function scan(overrides: Partial<AiDiscoveryResponse> = {}): AiDiscoveryResponse {
  return {
    contractVersion: 1,
    downloadConsentRequired: true,
    hardware: {
      architecture: 'x64',
      availableRamBytes: 24 * GB,
      freeStorageBytes: 200 * GB,
      gpuName: 'Synthetic GPU',
      logicalCpuCores: 8,
      totalRamBytes: 32 * GB,
      vramBytes: 12 * GB,
    },
    recommendations: [
      rec('qwen2.5:7b', 'recommended', 8 * GB),
      rec('qwen2.5:3b', 'recommended', 4 * GB),
      rec('qwen2.5:14b', 'comfortable', 14 * GB),
      rec('qwen2.5:32b', 'tight', 24 * GB),
    ],
    runtimes: [
      {
        endpoint: 'http://127.0.0.1:11434',
        kind: 'ollama',
        models: ['qwen2.5:7b', 'qwen2.5:0.5b'],
        status: 'available',
        version: '0.1.0',
      },
      {
        endpoint: 'http://127.0.0.1:1234/v1',
        kind: 'lmStudio',
        models: [],
        status: 'offline',
        version: null,
      },
    ],
    ...overrides,
  };
}

test('capable hardware suggests the largest recommended installed model first', () => {
  const s = scan();
  assert.deepEqual(suggestInstalledChoice(s), {
    endpoint: 'http://127.0.0.1:11434',
    model: 'qwen2.5:7b',
  });
  assert.equal(suggestModelToInstall(s)?.modelTag, 'qwen2.5:7b');
  assert.equal(
    suggestionExplanation(s, { endpoint: 'http://127.0.0.1:11434', model: 'qwen2.5:7b' }),
    'It needs at least 8.0 GB of memory and this computer has 32.0 GB in total, leaving headroom for other programs. This is a rough guide based on memory size only — it is not a speed guarantee.',
  );
  assert.deepEqual(
    installedChoices(s).map((c) => c.model),
    ['qwen2.5:7b', 'qwen2.5:0.5b'],
  );
});

test('low RAM suggests the smallest fitting model to install and never a tight one', () => {
  const s = scan({
    hardware: {
      architecture: 'x64',
      availableRamBytes: 1 * GB,
      freeStorageBytes: 200 * GB,
      gpuName: null,
      logicalCpuCores: 4,
      totalRamBytes: 4 * GB,
      vramBytes: null,
    },
    recommendations: [rec('qwen2.5:0.5b', 'recommended', 2 * GB), rec('qwen2.5:7b', 'insufficient', 8 * GB)],
    runtimes: [],
  });
  assert.equal(suggestInstalledChoice(s), null);
  assert.equal(suggestModelToInstall(s)?.modelTag, 'qwen2.5:0.5b');
  assert.equal(installedChoices(s).length, 0);
});

test('a known-insufficient installed model is never suggested, but stays manually visible with a warning', () => {
  const s = scan({
    recommendations: [rec('qwen2.5:7b', 'insufficient', 8 * GB)],
    runtimes: [
      { endpoint: 'http://127.0.0.1:11434', kind: 'ollama', models: ['qwen2.5:7b'], status: 'available', version: null },
    ],
  });
  assert.equal(suggestInstalledChoice(s), null);
  assert.deepEqual(
    installedChoices(s).map((c) => c.model),
    ['qwen2.5:7b'],
  );
  const explanation = suggestionExplanation(s, { endpoint: 'http://127.0.0.1:11434', model: 'qwen2.5:7b' });
  assert.match(explanation, /at least 8\.0 GB/);
  assert.match(explanation, /not recommended/);
  assert.doesNotMatch(explanation, /headroom/i);
});

test('a comfortable installed model is suggested over an insufficient one', () => {
  const s = scan({
    recommendations: [rec('qwen2.5:14b', 'insufficient', 14 * GB), rec('qwen2.5:3b', 'comfortable', 4 * GB)],
    runtimes: [
      {
        endpoint: 'http://127.0.0.1:11434',
        kind: 'ollama',
        models: ['qwen2.5:14b', 'qwen2.5:3b'],
        status: 'available',
        version: null,
      },
    ],
  });
  assert.equal(suggestInstalledChoice(s)?.model, 'qwen2.5:3b');
});

test('a tight installed model may be suggested, but its explanation claims no headroom', () => {
  const s = scan({
    recommendations: [rec('qwen2.5:32b', 'tight', 24 * GB)],
    runtimes: [
      { endpoint: 'http://127.0.0.1:11434', kind: 'ollama', models: ['qwen2.5:32b'], status: 'available', version: null },
    ],
  });
  assert.equal(suggestInstalledChoice(s)?.model, 'qwen2.5:32b');
  const explanation = suggestionExplanation(s, { endpoint: 'http://127.0.0.1:11434', model: 'qwen2.5:32b' });
  assert.match(explanation, /at least 24\.0 GB/);
  assert.match(explanation, /little memory/);
  assert.doesNotMatch(explanation, /headroom/i);
});

test('unknown memory never yields a headroom claim', () => {
  const s = scan({
    hardware: {
      architecture: 'x64',
      availableRamBytes: 0,
      freeStorageBytes: 200 * GB,
      gpuName: null,
      logicalCpuCores: 4,
      totalRamBytes: 0,
      vramBytes: null,
    },
    recommendations: [rec('qwen2.5:7b', 'recommended', 8 * GB)],
  });
  const explanation = suggestionExplanation(s, { endpoint: 'http://127.0.0.1:11434', model: 'qwen2.5:7b' });
  assert.match(explanation, /could not be read/);
  assert.doesNotMatch(explanation, /headroom/i);
});

test('a rating that disagrees with the numbers still warns instead of claiming headroom', () => {
  const s = scan({
    hardware: {
      architecture: 'x64',
      availableRamBytes: 2 * GB,
      freeStorageBytes: 200 * GB,
      gpuName: null,
      logicalCpuCores: 4,
      totalRamBytes: 8 * GB,
      vramBytes: null,
    },
    recommendations: [rec('qwen2.5:14b', 'comfortable', 14 * GB)],
  });
  const explanation = suggestionExplanation(s, { endpoint: 'http://127.0.0.1:11434', model: 'qwen2.5:14b' });
  assert.match(explanation, /not recommended/);
  assert.doesNotMatch(explanation, /headroom/i);
});

test('unrated installed models rank as comfortable and never outrank a recommended model', () => {
  const s = scan({
    recommendations: [rec('qwen2.5:7b', 'recommended', 8 * GB)],
    runtimes: [
      {
        endpoint: 'http://127.0.0.1:11434',
        kind: 'ollama',
        models: ['custom:latest', 'qwen2.5:7b'],
        status: 'available',
        version: null,
      },
    ],
  });
  assert.equal(suggestInstalledChoice(s)?.model, 'qwen2.5:7b');
  const unratedOnly = scan({
    recommendations: [rec('qwen2.5:7b', 'recommended', 8 * GB)],
    runtimes: [
      {
        endpoint: 'http://127.0.0.1:11434',
        kind: 'ollama',
        models: ['custom:latest'],
        status: 'available',
        version: null,
      },
    ],
  });
  assert.equal(suggestInstalledChoice(unratedOnly)?.model, 'custom:latest');
  assert.equal(
    suggestionExplanation(unratedOnly, { endpoint: 'http://127.0.0.1:11434', model: 'custom:latest' }),
    'It is already installed on this computer, so there is nothing to download.',
  );
});

test('offline, unsupported, and absent runtimes yield no installed choice', () => {
  const offline = scan({
    runtimes: [
      { endpoint: 'http://127.0.0.1:11434', kind: 'ollama', models: [], status: 'offline', version: null },
      { endpoint: 'http://127.0.0.1:1234/v1', kind: 'lmStudio', models: [], status: 'unsupported', version: null },
    ],
  });
  assert.equal(suggestInstalledChoice(offline), null);
  assert.deepEqual(installedChoices(offline), []);
  assert.equal(suggestInstalledChoice(scan({ runtimes: [] })), null);
  const noModels = scan({
    runtimes: [
      { endpoint: 'http://127.0.0.1:11434', kind: 'ollama', models: [], status: 'available', version: null },
    ],
  });
  assert.equal(suggestInstalledChoice(noModels), null);
});

test('hardware summaries distinguish detected, unavailable, and unknown values', () => {
  const capable = scan().hardware;
  assert.equal(ramSummary(capable), '32.0 GB total (24.0 GB free).');
  assert.equal(diskSummary(capable), '200.0 GB free.');
  assert.equal(gpuSummary(capable), 'Synthetic GPU (12.0 GB video memory).');

  assert.equal(ramSummary({ ...capable, totalRamBytes: 0, availableRamBytes: 0 }), 'Could not be read on this computer.');
  assert.equal(
    ramSummary({ ...capable, availableRamBytes: 0 }),
    '32.0 GB total (free memory could not be read).',
  );
  assert.equal(diskSummary({ ...capable, freeStorageBytes: 0 }), 'Could not be read on this computer.');
  assert.match(gpuSummary({ ...capable, gpuName: null, vramBytes: null }), /^Not detected/);
  assert.equal(
    gpuSummary({ ...capable, vramBytes: null }),
    'Synthetic GPU (video memory unknown).',
  );
});

test('low-disk warning fires below 5 GB free and never for unreadable storage', () => {
  const capable = scan().hardware;
  assert.equal(isLowDisk(capable), false);
  assert.equal(isLowDisk({ ...capable, freeStorageBytes: 2 * GB }), true);
  assert.equal(isLowDisk({ ...capable, freeStorageBytes: 0 }), false);
  assert.equal(isLowDisk({ ...capable, freeStorageBytes: 5 * GB }), false);
});

test('probe guard supersedes older generations', () => {
  const guard = createProbeGuard();
  const first = guard.next();
  assert.equal(guard.isCurrent(first), true);
  const second = guard.next();
  assert.equal(guard.isCurrent(first), false);
  assert.equal(guard.isCurrent(second), true);
});

test('choice keys distinguish endpoint and model', () => {
  assert.equal(choiceKey({ endpoint: 'http://127.0.0.1:11434', model: 'a' }), 'http://127.0.0.1:11434\na');
  assert.notEqual(
    choiceKey({ endpoint: 'http://127.0.0.1:11434', model: 'a' }),
    choiceKey({ endpoint: 'http://127.0.0.1:1234/v1', model: 'a' }),
  );
});

test('local setup explains the inspection and never probes on render', () => {
  let probes = 0;
  const fakeClient: any = {
    aiDiscovery: async () => {
      probes += 1;
      return scan();
    },
  };
  const html = renderToStaticMarkup(
    <LocalAiSetup
      client={fakeClient}
      workspaceId={'b'.repeat(32)}
      reducedMotion={false}
      savedChoice={null}
      onBack={() => {}}
      onDone={() => {}}
    />,
  );
  assert.equal(probes, 0);
  assert.match(html, /Inspect this computer/);
  assert.match(html, /never reads your/);
  assert.match(html, /downloads and installs nothing/);
  assert.doesNotMatch(html, /Remove saved local AI setup/);
});

test('local setup shows the saved choice and its removal action when one exists', () => {
  const html = renderToStaticMarkup(
    <LocalAiSetup
      client={{} as any}
      workspaceId={'b'.repeat(32)}
      reducedMotion={false}
      savedChoice={{ endpoint: 'http://127.0.0.1:11434', model: 'qwen2.5:7b' }}
      onBack={() => {}}
      onDone={() => {}}
    />,
  );
  assert.match(html, /Currently saved/);
  assert.match(html, /qwen2\.5:7b/);
  assert.match(html, /Remove saved local AI setup/);
});

test('choose-ai choices screen preserves the exact skip label and billing sentence', () => {
  const html = renderToStaticMarkup(
    <ChooseAi
      client={{} as any}
      workspaceId={'b'.repeat(32)}
      reducedMotion={false}
      savedLocalAi={null}
      variant="onboarding"
      onDone={() => {}}
      onBackToPrivacy={() => {}}
    />,
  );
  assert.match(html, /Use AI on this computer/);
  assert.match(html, /Connect an online AI provider/);
  assert.match(html, /Decide later/);
  assert.match(html, /Skip AI setup and enter ANANSI/);
  assert.match(html, /Provider API billing is separate from any ChatGPT subscription/);
  assert.match(html, /Back to privacy/);
  assert.match(html, /No AI setup is required/);
});

test('choose-ai settings variant closes instead of skipping and keeps saved state visible', () => {
  const html = renderToStaticMarkup(
    <ChooseAi
      client={{} as any}
      workspaceId={'b'.repeat(32)}
      reducedMotion={false}
      savedLocalAi={{ endpoint: 'http://127.0.0.1:11434', model: 'qwen2.5:7b' }}
      variant="settings"
      onDone={() => {}}
    />,
  );
  assert.match(html, /Close AI setup/);
  assert.doesNotMatch(html, /Skip AI setup and enter ANANSI/);
  assert.doesNotMatch(html, /Back to privacy/);
  assert.match(html, /Local AI saved/);
  assert.match(html, /qwen2\.5:7b/);
});

test('extracted flow keeps both entry states: providers prompt and wizard picker', () => {
  const providersHtml = renderToStaticMarkup(
    <ConnectAiFlow
      client={{} as any}
      workspaceId={'b'.repeat(32)}
      mode="providers"
      start={null}
      onExit={() => {}}
      onSaved={() => {}}
    />,
  );
  assert.match(providersHtml, /Pick a provider above to start/);
  assert.doesNotMatch(providersHtml, /Choose a provider to connect/);

  const wizardHtml = renderToStaticMarkup(
    <ConnectAiFlow
      client={{} as any}
      workspaceId={'b'.repeat(32)}
      mode="wizard"
      start={null}
      onExit={() => {}}
      onSaved={() => {}}
    />,
  );
  assert.match(wizardHtml, /Step 1 — Choose a provider/);
  assert.match(wizardHtml, /Provider API billing is separate from any ChatGPT subscription/);
  assert.match(wizardHtml, /Back to choices/);
});

test('settings exposes the AI setup entry and its saved-state summary', () => {
  const workspace: any = {
    contractVersion: 1,
    schemaVersion: 12,
    workspace: { id: 'b'.repeat(32), name: 'Synthetic' },
    settings: {
      intent: 'explore',
      reducedMotion: false,
      onboardingComplete: true,
      localAiEndpoint: 'http://127.0.0.1:11434',
      localAiModel: 'qwen2.5:7b',
    },
  };
  const html = renderToStaticMarkup(<Settings client={{} as any} workspace={workspace} busy={false} mode="normal" onNavigate={() => {}} onModeChange={() => {}} onSave={() => {}} />);
  assert.match(html, /AI setup/);
  assert.match(html, /Change AI setup/);
  assert.match(html, /Local AI saved/);
  assert.match(html, /qwen2\.5:7b/);

  const unsaved: any = {
    ...workspace,
    settings: { intent: 'explore', reducedMotion: false, onboardingComplete: true, localAiEndpoint: null, localAiModel: null },
  };
  const unsavedHtml = renderToStaticMarkup(<Settings client={{} as any} workspace={unsaved} busy={false} mode="normal" onNavigate={() => {}} onModeChange={() => {}} onSave={() => {}} />);
  assert.match(unsavedHtml, /No local AI setup saved/);
});
