import { useRef, useState } from 'react';
import type {
  AiDiscoveryResponse,
  Client,
  HardwareProfile,
  LocalAiChoice,
  ModelRecommendation,
} from '@anansi/contracts';
import { formatBytes } from './LocalModels';

// Guided local-AI setup: explain, inspect on an explicit click,
// choose an installed model, verify the connection, save.
// Nothing here downloads, installs, or generates anything.
// The inspection only reads hardware counters and asks local
// runtime addresses which models they already have; it never
// reads personal files, documents, or browsing history.

export function choiceKey(choice: LocalAiChoice): string {
  return `${choice.endpoint}\n${choice.model}`;
}

/** Generation guard for probes and checks. Every probe/check
 *  takes a generation number; a response whose generation is
 *  no longer current is superseded and must be ignored, so a
 *  slow reply can never overwrite newer results. */
export function createProbeGuard() {
  let current = 0;
  return {
    next(): number {
      current += 1;
      return current;
    },
    isCurrent(generation: number): boolean {
      return generation === current;
    },
  };
}

/** Free-disk warning threshold. A UI-only judgment, not a
 *  measured model requirement: below this, a model download
 *  may not fit. It warns; it never blocks. */
export const LOW_DISK_BYTES = 5 * 1024 * 1024 * 1024;

export function isLowDisk(hardware: HardwareProfile): boolean {
  return hardware.freeStorageBytes > 0 && hardware.freeStorageBytes < LOW_DISK_BYTES;
}

export function ramSummary(hardware: HardwareProfile): string {
  if (hardware.totalRamBytes <= 0) return 'Could not be read on this computer.';
  if (hardware.availableRamBytes <= 0) {
    return `${formatBytes(hardware.totalRamBytes)} total (free memory could not be read).`;
  }
  return `${formatBytes(hardware.totalRamBytes)} total (${formatBytes(hardware.availableRamBytes)} free).`;
}

export function diskSummary(hardware: HardwareProfile): string {
  if (hardware.freeStorageBytes <= 0) return 'Could not be read on this computer.';
  return `${formatBytes(hardware.freeStorageBytes)} free.`;
}

export function gpuSummary(hardware: HardwareProfile): string {
  if (!hardware.gpuName) {
    return 'Not detected — ANANSI could not read graphics card information on this computer. Models will use the processor.';
  }
  if (hardware.vramBytes) {
    return `${hardware.gpuName} (${formatBytes(hardware.vramBytes)} video memory).`;
  }
  return `${hardware.gpuName} (video memory unknown).`;
}

export function installedChoices(scan: AiDiscoveryResponse): LocalAiChoice[] {
  const choices: LocalAiChoice[] = [];
  for (const runtime of scan.runtimes) {
    if (runtime.status !== 'available') continue;
    for (const model of runtime.models) {
      choices.push({ endpoint: runtime.endpoint, model });
    }
  }
  return choices;
}

const FIT_RANK: Record<string, number> = {
  recommended: 0,
  comfortable: 1,
  tight: 2,
  insufficient: 3,
};

/** Suggest the best already-installed model: recommended first,
 *  then comfortable, then tight; largest minimum memory first
 *  within a fit. Models the backend does not rate
 *  (user-installed tags) rank as comfortable. A model the
 *  backend rates insufficient is never suggested, even when it
 *  is the only installed model: the caller shows the
 *  no-suggestion state instead, and the user may still pick the
 *  model manually, with its warning visible. Returns null when
 *  nothing suggestible is installed. */
export function suggestInstalledChoice(scan: AiDiscoveryResponse): LocalAiChoice | null {
  const installed = installedChoices(scan);
  if (installed.length === 0) return null;
  const byTag = new Map(scan.recommendations.map((rec) => [rec.modelTag, rec]));
  const scored = installed
    .filter((choice) => byTag.get(choice.model)?.fitLevel !== 'insufficient')
    .map((choice) => {
      const rec = byTag.get(choice.model);
      return {
        choice,
        rank: rec ? FIT_RANK[rec.fitLevel] : FIT_RANK.comfortable,
        minimum: rec ? rec.minimumRamBytes : 0,
      };
    });
  if (scored.length === 0) return null;
  scored.sort((a, b) => a.rank - b.rank || b.minimum - a.minimum);
  return scored[0].choice;
}

/** Suggest the largest model the backend rates recommended,
 *  else the largest comfortable one, as the model to install
 *  manually. Never suggests a tight or insufficient model. */
export function suggestModelToInstall(scan: AiDiscoveryResponse): ModelRecommendation | null {
  const fitting = scan.recommendations.filter(
    (rec) => rec.fitLevel === 'recommended' || rec.fitLevel === 'comfortable',
  );
  fitting.sort((a, b) =>
    a.fitLevel === b.fitLevel
      ? b.minimumRamBytes - a.minimumRamBytes
      : a.fitLevel === 'recommended'
        ? -1
        : 1,
  );
  return fitting[0] ?? null;
}

export function suggestionExplanation(
  scan: AiDiscoveryResponse,
  choice: LocalAiChoice,
): string {
  const rec = scan.recommendations.find((item) => item.modelTag === choice.model);
  const total = scan.hardware.totalRamBytes;
  if (!rec) {
    return 'It is already installed on this computer, so there is nothing to download.';
  }
  const minimum = formatBytes(rec.minimumRamBytes);
  // Insufficient by backend rating, or by the numbers when the
  // rating and the memory disagree: never claim headroom.
  if (rec.fitLevel === 'insufficient' || (total > 0 && rec.minimumRamBytes > total)) {
    if (total <= 0) {
      return `It needs at least ${minimum} of memory and is rated insufficient for this computer. This computer's memory could not be read, so treat this as a rough guide, not a guarantee.`;
    }
    return (
      `It needs at least ${minimum} of memory but this computer has ` +
      `${formatBytes(total)} in total, so it may fail to load or run very slowly. ` +
      `It is not recommended for this computer.`
    );
  }
  if (total <= 0) {
    return `It needs at least ${minimum} of memory. This computer's memory could not be read, so treat this as a rough guide, not a guarantee.`;
  }
  // Tight by rating, or no room left by the numbers: no headroom claim.
  if (rec.fitLevel === 'tight' || rec.minimumRamBytes >= total) {
    return (
      `It needs at least ${minimum} of memory and this computer has ` +
      `${formatBytes(total)} in total, leaving little memory for other programs. ` +
      `This is a rough guide based on memory size only — it is not a speed guarantee.`
    );
  }
  return (
    `It needs at least ${minimum} of memory and this computer has ` +
    `${formatBytes(total)} in total, leaving headroom for other programs. ` +
    `This is a rough guide based on memory size only — it is not a speed guarantee.`
  );
}

export function LocalAiSetup({
  client,
  workspaceId,
  reducedMotion,
  savedChoice,
  onBack,
  onDone,
}: {
  client: Client;
  workspaceId: string;
  reducedMotion: boolean;
  savedChoice: LocalAiChoice | null;
  onBack: () => void;
  onDone: (choice: LocalAiChoice | null) => void;
}) {
  const [scan, setScan] = useState<AiDiscoveryResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [customEndpoint, setCustomEndpoint] = useState('');
  const [customList, setCustomList] = useState<string[]>([]);
  const [selection, setSelection] = useState<LocalAiChoice | null>(null);
  const [check, setCheck] = useState<{ key: string; ok: boolean; message: string } | null>(null);
  const [checkBusy, setCheckBusy] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [clearBusy, setClearBusy] = useState(false);
  const probeGuard = useRef(createProbeGuard());

  // Every probe/check carries a generation number. A response
  // from an older generation is ignored, so a slow reply can
  // never overwrite newer results (stale/superseded safety).
  async function probe(endpoints: string[]) {
    const generation = probeGuard.current.next();
    setBusy(true);
    setError('');
    setCheck(null);
    try {
      const res = await client.aiDiscovery(endpoints.length ? endpoints : undefined);
      if (!probeGuard.current.isCurrent(generation)) return;
      setScan(res);
      const installed = installedChoices(res);
      setSelection((prev) => {
        if (prev && installed.some((choice) => choiceKey(choice) === choiceKey(prev))) {
          return prev;
        }
        return suggestInstalledChoice(res);
      });
    } catch (e) {
      if (probeGuard.current.isCurrent(generation)) {
        setError(e instanceof Error ? e.message : 'Unable to inspect this computer.');
      }
    } finally {
      if (probeGuard.current.isCurrent(generation)) setBusy(false);
    }
  }

  function choose(choice: LocalAiChoice) {
    setSelection(choice);
    // A connection check only ever speaks for the exact
    // selection it verified.
    setCheck(null);
  }

  async function checkConnection() {
    if (!selection) return;
    const generation = probeGuard.current.next();
    const key = choiceKey(selection);
    setCheckBusy(true);
    try {
      const res = await client.aiDiscovery([selection.endpoint]);
      if (!probeGuard.current.isCurrent(generation)) return;
      const runtime = res.runtimes.find((item) => item.endpoint === selection.endpoint);
      if (runtime?.status === 'available' && runtime.models.includes(selection.model)) {
        setCheck({
          key,
          ok: true,
          message: `Connected to ${selection.endpoint}. The runtime answered and lists ${selection.model}. No question was sent and nothing was generated.`,
        });
      } else if (runtime?.status === 'available') {
        setCheck({
          key,
          ok: false,
          message: `Connected to ${selection.endpoint}, but ${selection.model} is not listed there. Choose an installed model, or install it first.`,
        });
      } else {
        setCheck({
          key,
          ok: false,
          message: `${selection.endpoint} did not answer. Start the runtime and try again.`,
        });
      }
    } catch (e) {
      if (probeGuard.current.isCurrent(generation)) {
        setCheck({
          key,
          ok: false,
          message: e instanceof Error ? e.message : 'The connection check failed.',
        });
      }
    } finally {
      if (probeGuard.current.isCurrent(generation)) setCheckBusy(false);
    }
  }

  async function save() {
    if (!selection || !check?.ok || check.key !== choiceKey(selection)) return;
    setSaveBusy(true);
    setSaveError('');
    try {
      await client.updateSettings(workspaceId, reducedMotion, { localAi: selection });
      onDone(selection);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Saving the local AI setup failed.');
    } finally {
      setSaveBusy(false);
    }
  }

  async function clearSaved() {
    setClearBusy(true);
    setSaveError('');
    try {
      await client.updateSettings(workspaceId, reducedMotion, { localAi: null });
      onDone(null);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Removing the saved setup failed.');
    } finally {
      setClearBusy(false);
    }
  }

  function addCustomEndpoint() {
    const endpoint = customEndpoint.trim();
    if (!endpoint || customList.includes(endpoint)) return;
    const next = [...customList, endpoint];
    setCustomList(next);
    setCustomEndpoint('');
    void probe(next);
  }

  const installed = scan ? installedChoices(scan) : [];
  const suggested = scan ? suggestInstalledChoice(scan) : null;
  const toInstall = scan ? suggestModelToInstall(scan) : null;
  const checkValid = !!selection && !!check && check.ok && check.key === choiceKey(selection);

  if (!scan) {
    return (
      <div>
        <h3>Use AI on this computer</h3>
        <p>
          ANANSI can use a model running on this computer, so your questions never leave it.
          First it inspects this computer: processor, memory, graphics card, free disk space,
          and which local runtimes and models are already installed.
        </p>
        <p>
          The inspection reads only those hardware and runtime details. It never reads your
          files, documents, or browsing history, and it downloads and installs nothing.
        </p>
        {savedChoice && (
          <p>
            Currently saved: <strong>{savedChoice.model}</strong> on{' '}
            <code>{savedChoice.endpoint}</code>.
          </p>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {saveError && (
          <p role="alert" className="error">
            {saveError}
          </p>
        )}
        <div className="actions">
          <button type="button" onClick={onBack}>
            Back to choices
          </button>
          <button type="button" onClick={() => void probe(customList)} disabled={busy}>
            {busy ? 'Inspecting…' : 'Inspect this computer'}
          </button>
          {savedChoice && (
            <button type="button" onClick={() => void clearSaved()} disabled={clearBusy}>
              {clearBusy ? 'Removing…' : 'Remove saved local AI setup'}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div>
      <h3>Use AI on this computer</h3>

      <dl>
        <div>
          <dt>Processor</dt>
          <dd>
            {scan.hardware.architecture}, {scan.hardware.logicalCpuCores} cores.
          </dd>
        </div>
        <div>
          <dt>Memory</dt>
          <dd>{ramSummary(scan.hardware)}</dd>
        </div>
        <div>
          <dt>Graphics card</dt>
          <dd>{gpuSummary(scan.hardware)}</dd>
        </div>
        <div>
          <dt>Free disk space</dt>
          <dd>
            {diskSummary(scan.hardware)}
            {isLowDisk(scan.hardware) && (
              <>
                {' '}
                Less than 5 GB free — a model download may not fit. This is a warning only;
                you can still continue.
              </>
            )}
          </dd>
        </div>
      </dl>

      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}

      <h4>Installed models</h4>
      {scan.runtimes.length === 0 && <p>No local runtimes were found.</p>}
      {scan.runtimes.map((runtime) => (
        <div key={runtime.endpoint}>
          <p>
            <strong>{runtime.kind === 'ollama' ? 'Ollama' : runtime.kind === 'lmStudio' ? 'LM Studio' : 'Custom runtime'}</strong>{' '}
            <code>{runtime.endpoint}</code>
            {runtime.version ? ` (version ${runtime.version})` : ''} —{' '}
            {runtime.status === 'available'
              ? 'running'
              : runtime.status === 'offline'
                ? 'not running'
                : 'this address is not a local runtime address'}
            .
          </p>
          {runtime.status === 'available' &&
            (runtime.models.length === 0 ? (
              <p>Running, but no models are installed.</p>
            ) : (
              <div role="radiogroup" aria-label={`Models on ${runtime.endpoint}`}>
                {runtime.models.map((model) => {
                  const choice = { endpoint: runtime.endpoint, model };
                  const key = choiceKey(choice);
                  const rec = scan.recommendations.find((item) => item.modelTag === model);
                  const fitWarning =
                    rec?.fitLevel === 'insufficient'
                      ? ` — not recommended for this computer (needs at least ${formatBytes(rec.minimumRamBytes)} of memory)`
                      : rec?.fitLevel === 'tight'
                        ? ' — tight fit for this computer'
                        : '';
                  return (
                    <label key={key}>
                      <input
                        type="radio"
                        name="local-ai-model"
                        value={key}
                        checked={!!selection && choiceKey(selection) === key}
                        onChange={() => choose(choice)}
                      />{' '}
                      {model}
                      {suggested && choiceKey(suggested) === key ? ' (suggested)' : ''}
                      {fitWarning}
                    </label>
                  );
                })}
              </div>
            ))}
        </div>
      ))}

      {suggested && selection && (
        <p>
          Suggested: <strong>{suggested.model}</strong> on <code>{suggested.endpoint}</code>.{' '}
          {suggestionExplanation(scan, suggested)}
        </p>
      )}

      <h4>Recommendations for this computer</h4>
      {scan.recommendations.length === 0 ? (
        <p>No recommendations are available for this computer.</p>
      ) : (
        <ul>
          {scan.recommendations.map((rec) => {
            const isInstalled = installed.some((choice) => choice.model === rec.modelTag);
            return (
              <li key={rec.modelTag}>
                <strong>{rec.modelTag}</strong> ({rec.parameterSize}, {rec.quantization},
                needs at least {formatBytes(rec.minimumRamBytes)} of memory) — {rec.fitLevel}
                {isInstalled ? ' — installed' : ''}. {rec.description}
              </li>
            );
          })}
        </ul>
      )}
      <p className="help">
        Recommendations compare model size with this computer's memory only. They are a rough
        guide, not a speed or quality guarantee.
      </p>

      {installed.length === 0 && (
        <div>
          <h4>Set up a local runtime manually</h4>
          <p>
            No runtime with installed models was found. ANANSI does not download or install
            runtimes or models for you. To set one up yourself:
          </p>
          <ol>
            <li>
              Install a runtime from its official site:{' '}
              <a href="https://ollama.com/download">Ollama download</a> or{' '}
              <a href="https://lmstudio.ai/">LM Studio</a>.
            </li>
            {toInstall && (
              <li>
                Download a model. For Ollama, run this in a terminal:{' '}
                <code>ollama run {toInstall.modelTag}</code>
              </li>
            )}
            <li>Come back here and inspect again.</li>
          </ol>
          <p className="help">
            Only install software from official sources. The command above is text for you to
            run yourself — ANANSI never runs it.
          </p>
        </div>
      )}

      <div>
        <label htmlFor="local-ai-custom-endpoint">
          Check another local runtime address (optional)
        </label>
        <input
          id="local-ai-custom-endpoint"
          type="text"
          value={customEndpoint}
          onChange={(e) => setCustomEndpoint(e.target.value)}
          placeholder="http://127.0.0.1:11434"
        />
        <button type="button" onClick={addCustomEndpoint} disabled={busy || !customEndpoint.trim()}>
          Add and inspect again
        </button>
        {customList.length > 0 && (
          <p className="help">Also checking: {customList.join(', ')}</p>
        )}
      </div>

      {check && (
        <p role={check.ok ? 'status' : 'alert'} className={check.ok ? undefined : 'error'}>
          {check.message}
        </p>
      )}
      {saveError && (
        <p role="alert" className="error">
          {saveError}
        </p>
      )}

      <div className="actions">
        <button type="button" onClick={onBack}>
          Back to choices
        </button>
        <button type="button" onClick={() => void probe(customList)} disabled={busy}>
          {busy ? 'Inspecting…' : 'Inspect again'}
        </button>
        <button type="button" onClick={() => void checkConnection()} disabled={!selection || checkBusy}>
          {checkBusy ? 'Checking…' : 'Check connection'}
        </button>
        <button type="button" onClick={() => void save()} disabled={!checkValid || saveBusy}>
          {saveBusy ? 'Saving…' : 'Save local AI setup'}
        </button>
      </div>
      <p className="help">
        The connection check only confirms the runtime answers and lists the model you chose.
        It sends no question and generates nothing. Saving never triggers inference.
      </p>
    </div>
  );
}
