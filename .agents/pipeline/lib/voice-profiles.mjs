// Which engine and delivery profile voice a post (presets/tts.json).
import { config, readPreset } from '../config.mjs';
import { kindConfig, kindOf } from './kinds.mjs';

export const ttsPreset = () => readPreset(config.tts.presetFile);

const pick = (table, name, what) => {
  const found = table[name];
  if (!found || typeof found !== 'object') throw new Error(`unknown TTS ${what} "${name}" (presets/tts.json)`);
  return found;
};

export const profileName = (post, override) => override ?? kindConfig(kindOf(post.dir)).voiceProfile;

/** Engine precedence: argument (--engine) > TTS_ENGINE > profile.engine > defaultEngine. */
export function voiceSetup(post, { engine, profile } = {}) {
  const preset = ttsPreset();
  const pName = profileName(post, profile);
  const p = pick(preset.profiles, pName, 'profile');
  const eName = engine ?? config.tts.engine ?? p.engine ?? preset.defaultEngine;
  const e = pick(preset.engines, eName, 'engine');
  return { engineName: eName, engine: e, profileName: pName, profile: p, params: p.params?.[eName] ?? {} };
}
