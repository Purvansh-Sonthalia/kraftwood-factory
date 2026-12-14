import { registerPlugin } from "@capacitor/core";

export interface OpenExternalUrlPlugin {
  open(options: { url: string }): Promise<void>;
}

/** Android: opens URL in the default external handler (not Custom Tabs). */
export const OpenExternalUrl = registerPlugin<OpenExternalUrlPlugin>(
  "OpenExternalUrl",
);

