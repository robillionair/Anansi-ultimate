/// Key-shaped text detection for the Normal Chat composer
/// (operator Checkpoint 2, AC-C2-13).
///
/// A draft that looks like an API key is refused BEFORE any
/// inference — never sent, stored, logged, or echoed — and the
/// person is guided to the secure credential field in the setup
/// flow. Detection is a documented prefix set plus a length
/// floor: a known provider prefix followed by at least 16 key
/// characters. Ordinary prose, UUIDs, and bare hashes carry no
/// provider prefix and never trigger.
///
/// The prefix set (reviewed with Checkpoint 2; see the C design
/// open question 1): OpenRouter `sk-or-v1-`, Anthropic
/// `sk-ant-`, OpenAI-family `sk-`, Google `AIza`, xAI `xai-`,
/// Hugging Face `hf_`. The Advanced Ask composer is explicitly
/// out of scope for this checkpoint.

const KEY_PREFIXES = ['sk-or-v1-', 'sk-ant-', 'AIza', 'xai-', 'hf_', 'sk-'];
const MIN_KEY_TAIL = 16;

function isKeyChar(char: string): boolean {
  return /[A-Za-z0-9_\-.]/.test(char);
}

function isWordChar(char: string): boolean {
  return /[A-Za-z0-9_\-]/.test(char);
}

export function containsKeyShapedText(draft: string): boolean {
  for (let i = 0; i < draft.length; i++) {
    // A prefix counts only at a word boundary: "ask-ant-…" is
    // prose, not an Anthropic key.
    if (i > 0 && isWordChar(draft[i - 1])) continue;
    for (const prefix of KEY_PREFIXES) {
      if (!draft.startsWith(prefix, i)) continue;
      let tail = 0;
      let j = i + prefix.length;
      while (j < draft.length && isKeyChar(draft[j])) {
        tail++;
        j++;
      }
      if (tail >= MIN_KEY_TAIL) return true;
      break;
    }
  }
  return false;
}
