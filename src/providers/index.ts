import { adsense, type AdsenseOptions } from "./adsense.js";
import { gpt, type GptOptions } from "./gpt.js";
import { house, type HouseOptions } from "./house.js";
import { nitropay, type NitroPayOptions } from "./nitropay.js";
import { server, type ServerOptions } from "./server.js";
import { tag, type TagOptions } from "./tag.js";
import type { ProviderFactory } from "./types.js";

// Every built in provider by the type a JSON config names it with. Only pulled into a bundle by code that imports it, such as the drop in script.
export const builtInProviders: Record<string, ProviderFactory> = {
  adsense: (options) => adsense(options as unknown as AdsenseOptions),
  gpt: (options) => gpt(options as unknown as GptOptions),
  house: (options) => house(options as unknown as HouseOptions),
  nitropay: (options) => nitropay(options as unknown as NitroPayOptions),
  server: (options) => server(options as unknown as ServerOptions),
  tag: (options) => tag(options as unknown as TagOptions)
};
