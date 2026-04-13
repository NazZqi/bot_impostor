export type DiscordEvent = {
  name: string;
  once?: boolean;
  execute: (...args: unknown[]) => Promise<void>;
};
