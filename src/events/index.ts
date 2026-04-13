import messageCreate from './messageCreate.js';
import interactionCreate from './interactionCreate.js';
import ready from './ready.js';

import type { DiscordEvent } from '../types.js';

export const events: DiscordEvent[] = [ready, interactionCreate, messageCreate];
